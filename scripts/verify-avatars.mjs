// End-to-end check of account avatars: every account shows a DiceBear identicon
// drawn from a ###username### seed; the profile page (from the sidebar account
// box) has no old style choices, generates a new identicon, downloads, uploads a
// custom picture (refusing non-images) and removes it to bring the identicon back; avatars show in User
// Management, the audit log, the dashboard (activity, roster) and page
// history; a player manages their own avatar too.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/avatars/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-avatars.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/avatars.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
// the server must be started with the same INITIAL_SETUP_TOKEN (the /setup code)
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = 'test-results/avatars';
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const log = (ok, msg) => {
	console.log(`${ok ? '✓' : '✗'} ${msg}`);
	if (!ok) failures++;
};
const check = async (msg, fn) => {
	try {
		const r = await fn();
		log(r !== false, msg);
	} catch (e) {
		log(false, `${msg} — ${e.message.split('\n')[0]}`);
	}
};

const browser = await chromium.launch();
const newPage = async (opts = {}) => {
	const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true, ...opts });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message} ${process.env.STACK ? e.stack : ''}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
const signIn = async (page, login, password) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', password);
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }), page.click('button.primary')]);
	await page.waitForLoadState('networkidle');
};
/** Every avatar on the page has loaded a picture (none empty or broken). */
const allLoaded = (page) =>
	page.evaluate(async () => {
		const imgs = [...document.querySelectorAll('img.user-avatar')].filter((i) => i.offsetParent !== null);
		for (const i of imgs) i.loading = 'eager';
		await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => i.addEventListener('load', r, { once: true }) || setTimeout(r, 3000)))));
		return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
	});
const sidebarAvatar = (page) => page.locator('.desktop-nav .account img.user-avatar').getAttribute('src');

const PW = 'a long admin passphrase';

// ---- Game Master setup (takes over the demo's game master profile) ----
const gm = await newPage();
await gm.goto(`${BASE}/setup?code=${SETUP_CODE}`);
await ready(gm);
await gm.fill('#username', 'ada');
await gm.fill('#email', 'ada@example.test');
await gm.fill('#password', PW);
await gm.fill('#confirm', PW);
// setup signs the Master User in and goes straight to mandatory two-factor
await Promise.all([gm.waitForURL('**/account/two-factor'), gm.click('button.primary')]);
await ready(gm);
await gm.click('text=Type a key instead');
const key = (await gm.locator('code.key').innerText()).replace(/\s/g, '');
await gm.fill('#code', new TOTP({ secret: Secret.fromBase32(key), digits: 6, period: 30, algorithm: 'SHA1' }).generate());
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
await Promise.all([gm.waitForURL((u) => u.pathname !== '/account/two-factor'), gm.click("text=I've saved them, continue")]);
await gm.waitForLoadState('networkidle');
// it lands on Your account → Security: start from the dashboard
await gm.goto(`${BASE}/login`);
await gm.waitForLoadState('networkidle');
const base = new URL(gm.url()).pathname.match(/^\/c\/[^/]+/)?.[0];

// ---- sidebar ----
await check('the sidebar account box shows a generated avatar', async () => /^\/avatars\/u\/.+\.svg\?v=/.test((await sidebarAvatar(gm)) ?? ''));
await check('every avatar on the dashboard loads', () => allLoaded(gm));
// (only where this campaign's dashboard lists recent edits)
if (await gm.locator('.activity li').count())
	await check('the dashboard activity feed shows editor avatars', async () => (await gm.locator('.activity img.user-avatar').count()) > 0);
// (only where this campaign's dashboard has a roster of player characters)
if (await gm.locator('.roster').count())
	await check('the roster shows players’ account avatars beside character portraits', async () => (await gm.locator('.roster .player img.user-avatar').count()) > 0);
await shot(gm, '1-dashboard');

// ---- profile page ----
await gm.locator('.desktop-nav .account a.profile').click();
await gm.waitForURL(`**${base}/profile`);
await ready(gm);
await check('clicking the name opens the profile page', async () => (await gm.locator('h1').innerText()).length > 0);
await check('the profile shows a large identicon and no old style choices', async () => (await gm.locator('.big img').getAttribute('width')) === '208' && (await gm.locator('.styles, .palettes, #initials').count()) === 0 && !(await gm.getByRole('button', { name: 'Randomize' }).count()));
await check('the hint names the username', async () => (await gm.locator('.preview .hint').first().innerText()).includes('ada'));
await shot(gm, '2-profile-identicon');
let original = await sidebarAvatar(gm);
await check('the identicon is a DiceBear identicon SVG', async () => {
	const r = await gm.request.get(BASE + original);
	const t = await r.text();
	return r.headers()['content-type'].startsWith('image/svg+xml') && t.includes('Generated by DiceBear') && t.includes('Identicon');
});
await gm.getByRole('button', { name: 'Generate new profile picture' }).click();
await gm.locator('.flash', { hasText: 'New profile picture generated' }).waitFor();
await gm.waitForFunction((o) => document.querySelector('.desktop-nav .account img.user-avatar')?.getAttribute('src') !== o, original);
await check('Generate new profile picture gives a different identicon everywhere', async () => {
	const now = await sidebarAvatar(gm);
	return now !== original && /^\/avatars\/u\//.test(now ?? '') && (await gm.locator('.big img').getAttribute('src')) === now;
});
await shot(gm, '3-profile-generated');
original = await sidebarAvatar(gm);

const [png] = await Promise.all([gm.waitForEvent('download'), gm.getByRole('button', { name: 'Download PNG' }).click()]);
await check('Download PNG saves a PNG file', async () => {
	const buf = fs.readFileSync(await png.path());
	return png.suggestedFilename() === 'avatar-ada.png' && buf.subarray(1, 4).toString() === 'PNG';
});
const [svg] = await Promise.all([gm.waitForEvent('download'), gm.getByRole('button', { name: 'Download SVG' }).click()]);
await check('Download SVG saves the vector file', async () => fs.readFileSync(await svg.path(), 'utf8').startsWith('<svg'));

// ---- uploads ----
fs.writeFileSync(`${OUT}/not-an-image.png`, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
await gm.setInputFiles('input[type="file"]', { name: 'evil.png', mimeType: 'image/png', buffer: fs.readFileSync(`${OUT}/not-an-image.png`) });
await check('an SVG renamed to .png is refused', async () => (await gm.locator('.upload .form-error').innerText({ timeout: 5000 })).includes('PNG, JPEG, WebP or GIF'));
const photo = await gm.screenshot({ type: 'jpeg', clip: { x: 300, y: 120, width: 600, height: 420 } });
await gm.setInputFiles('input[type="file"]', { name: 'me.jpg', mimeType: 'image/jpeg', buffer: photo });
await gm.locator('.flash', { hasText: 'Profile image uploaded' }).waitFor();
await check('an uploaded image replaces the avatar everywhere', async () => /^\/avatars\/img\/[a-f0-9]{32}\.(webp|png|jpg)$/.test((await sidebarAvatar(gm)) ?? ''));
await check('the uploaded image is cropped square', () => gm.locator('.desktop-nav .account img.user-avatar').evaluate((i) => i.naturalWidth === i.naturalHeight));
await shot(gm, '4-profile-uploaded');
await gm.getByRole('button', { name: 'Remove picture and use my generated avatar' }).click();
await gm.waitForFunction(() => document.querySelector('.desktop-nav .account img.user-avatar')?.getAttribute('src')?.startsWith('/avatars/u/'));
await check('removing the picture brings back the same identicon', async () => (await sidebarAvatar(gm)) === original);

// ---- Accounts & Roles and the audit log ----
await gm.goto(`${BASE}${base}/configuration/users/audit-log`);
await ready(gm);
await check('the audit log shows who did it with their avatar', async () => (await gm.locator('.audit li', { hasText: 'Profile image uploaded' }).locator('img.user-avatar').count()) === 1);
await gm.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(gm);
await check('every account in Accounts & Roles has an avatar', async () => (await gm.locator('table.users tbody tr:not(.manage-row) img.user-avatar').count()) === (await gm.locator('table.users tbody tr:not(.manage-row)').count()));
await check('every avatar in Accounts & Roles loads', () => allLoaded(gm));
await gm.click('text=New account');
await gm.fill('#new-username', 'pip');
await gm.fill('#new-name', 'Pip Tallow');
await gm.fill('#new-email', 'pip@example.test');
await gm.click('text=Create and get invitation link');
await gm.locator('.panel.link', { hasText: 'Created Pip Tallow' }).waitFor();
const pipLink = await gm.locator('.panel.link input.value').inputValue();
await check('a new account gets its avatar straight away', async () => (await gm.locator('tr', { hasText: 'Pip Tallow' }).locator('img.user-avatar').count()) === 1);
await shot(gm, '5-user-management', true);

// ---- page history ----
const entryHref = await gm.goto(`${BASE}${base}`).then(() => gm.locator(`a[href^="${base}/e/"]`).first().getAttribute('href'));
await gm.goto(`${BASE}${entryHref}/history`);
await ready(gm);
await check('page history shows revision authors with avatars', async () => (await gm.locator('img.user-avatar').count()) > 1 && (await allLoaded(gm)));
await shot(gm, '6-history');

// ---- a player manages their own avatar ----
const pip = await newPage();
await pip.goto(pipLink);
await ready(pip);
await pip.fill('#password', 'pips own secret words');
await pip.fill('#confirm', 'pips own secret words');
await Promise.all([pip.waitForURL('**/login?done=activated'), pip.click('button.primary')]);
await signIn(pip, 'pip', 'pips own secret words');
await pip.goto(`${BASE}${base}/profile`);
await ready(pip);
await check('a player gets an identicon of their own', async () => (await sidebarAvatar(pip)) !== original && (await pip.request.get(BASE + (await sidebarAvatar(pip)))).ok());
await pip.setInputFiles('input[type="file"]', { name: 'me.jpg', mimeType: 'image/jpeg', buffer: photo });
await pip.locator('.flash', { hasText: 'Profile image uploaded' }).waitFor();
await check('a player can upload their own picture', async () => /^\/avatars\/img\//.test((await sidebarAvatar(pip)) ?? ''));

// ---- phone ----
const phone = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await signIn(phone, 'pip', 'pips own secret words');
await phone.goto(`${BASE}${base}/profile`);
await ready(phone);
await check('the profile page fits a phone without sideways scrolling', () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await shot(phone, '7-phone-profile');
await phone.getByRole('button', { name: 'More' }).click();
await phone.locator('dialog[open] .account img.user-avatar').waitFor();
await shot(phone, '8-phone-more');

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll avatar checks passed');
process.exit(failures ? 1 : 0);
