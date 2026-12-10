// End-to-end check of the Login Page Builder (Campaign Settings → Appearance)
// and the public /login page it styles: built-in look with no saved settings,
// builder placement and access, previews that match /login (crop, overlay,
// card position) on desktop and mobile, unsaved edits kept out of /login,
// save / reload / reset, the campaign banner source following a new banner, a
// custom image, missing and failing images, keyboard use, wrong passwords,
// two-factor sign-in and the ?next= redirect.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/lp/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 UPLOAD_DIR=/tmp/lp/uploads node scripts/verify-login-page.mjs
// (UPLOAD_DIR is where that server keeps uploads; by default next to the data file.)
// Needs Playwright with Chromium. Writes screenshots to ./test-results/login-page.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const UPLOADS = process.env.UPLOAD_DIR ?? null;
const OUT = 'test-results/login-page';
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
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const newPage = async (opts = {}) => {
	const ctx = await browser.newContext({ ...DESKTOP, ...opts });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	page.on('dialog', (d) => d.accept());
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

/** What /login (or a preview frame) draws: the artwork, its crop, the overlay and the card box. */
const sceneOf = (target) =>
	target.evaluate(() => {
		const img = document.querySelector('.login-scene .backdrop img.art');
		const ov = document.querySelector('.login-scene .overlay');
		const door = document.querySelector('.login-scene .door').getBoundingClientRect();
		return {
			image: img ? img.getAttribute('src') : null,
			loaded: img ? img.complete && img.naturalWidth > 0 : null,
			position: img ? getComputedStyle(img).objectPosition : null,
			fit: img ? getComputedStyle(img).objectFit : null,
			overlay: ov ? getComputedStyle(ov).backgroundImage + '|' + getComputedStyle(ov).backgroundColor : null,
			surface: getComputedStyle(document.querySelector('.login-scene .door')).backgroundColor,
			door: { x: Math.round(door.x), y: Math.round(door.y), w: Math.round(door.width) },
			width: innerWidth,
			logo: document.querySelector('.door-head .mark')?.getAttribute('src') ?? null,
			name: document.querySelector('.door-head .campaign')?.textContent ?? null,
			heading: document.querySelector('.login-scene h1')?.textContent
		};
	});
const signedOut = async (opts = DESKTOP, url = '/login') => {
	const p = await newPage(opts);
	await p.goto(BASE + url);
	await ready(p);
	await p.waitForLoadState('networkidle');
	return p;
};
/** A bright test picture (so the overlay and card are tested over light artwork). */
const brightPng = async () => {
	const p = await newPage({ viewport: { width: 1800, height: 600 } });
	await p.setContent(`<body style="margin:0;height:100vh;background:linear-gradient(90deg,#fff7c2,#ffd1e8 50%,#c9f3ff)"><div style="position:absolute;left:1350px;top:200px;width:200px;height:200px;border-radius:50%;background:#ff4d00"></div></body>`);
	const buf = await p.screenshot({ type: 'png' });
	await p.context().close();
	return buf;
};

const PW = 'a long admin passphrase';

// ---- before any settings: the built-in sign-in page ----
let p = await signedOut();
let s = await sceneOf(p);
await check('/login with no saved settings: theme background, centred card, Ledger mark', () => s.image === null && s.logo === '/apple-touch-icon.png' && Math.abs(s.door.x + s.door.w / 2 - 640) < 2);
await check('/login says "Sign in" and not "Accounts are created by your Game Master"', async () => s.heading === 'Sign in' && !(await p.content()).includes('Accounts are created by your Game Master'));
await check('/login shows the Campaign Owner setup link while setup is open', async () => (await p.locator('.setup a').count()) === 1);
await shot(p, '01-builtin-desktop');
await p.context().close();

// ---- Campaign Owner setup (with mandatory two-factor) ----
const gm = await newPage({ viewport: { width: 1440, height: 950 } });
await gm.goto(`${BASE}/setup?code=${SETUP_CODE}`);
await ready(gm);
await gm.fill('#username', 'ada');
await gm.fill('#email', 'ada@example.test');
await gm.fill('#password', PW);
await gm.fill('#confirm', PW);
await Promise.all([gm.waitForURL('**/account/two-factor'), gm.click('button.primary')]);
await ready(gm);
await gm.click('text=Type a key instead');
const key = (await gm.locator('code.key').innerText()).replace(/\s/g, '');
const totp = new TOTP({ secret: Secret.fromBase32(key), digits: 6, period: 30, algorithm: 'SHA1' });
await gm.fill('#code', totp.generate());
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
await Promise.all([gm.waitForURL((u) => u.pathname !== '/account/two-factor'), gm.click("text=I've saved them, continue")]);
await gm.goto(`${BASE}/`);
await gm.waitForLoadState('networkidle');
const base = new URL(gm.url()).pathname.match(/^\/c\/[^/]+/)?.[0];
const slug = base.slice(3);

// ---- placement and access ----
await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(gm);
await check('Login Page Builder sits right after Homepage Builder in Appearance', async () => {
	const labels = (await gm.locator('a[href*="/configuration/appearance/"]').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
	const i = labels.indexOf('Homepage Builder');
	return i >= 0 && labels[i + 1] === 'Login Page Builder';
});
await check('signed-out visitors cannot open the builder or its preview', async () => {
	const anon = await browser.newContext();
	const r1 = await anon.request.get(`${BASE}${base}/configuration/appearance/login`, { maxRedirects: 0, headers: { accept: 'text/html' } });
	const r2 = await anon.request.get(`${BASE}${base}/configuration/appearance/login/preview`, { maxRedirects: 0, headers: { accept: 'text/html' } });
	await anon.close();
	return r1.status() === 303 && r2.status() === 303 && r1.headers().location.startsWith('/login');
});

// a banner for the campaign (uploaded in Theme → Banner and published)
const bannerA = await brightPng();
await gm.click('role=tab[name="Banner"]');
await gm.setInputFiles('#upload', { name: 'banner.png', mimeType: 'image/png', buffer: bannerA });
await gm.waitForSelector('text=Image uploaded');
await gm.click('button:has-text("Publish")');
await gm.waitForSelector('text=Published. Every member');

// ---- the builder ----
const builder = `${BASE}${base}/configuration/appearance/login`;
await gm.goto(builder);
await ready(gm);
const frames = async () => {
	await gm.waitForFunction(() => document.querySelectorAll('iframe').length === 2);
	const els = await gm.locator('iframe').elementHandles();
	return Promise.all(els.map((e) => e.contentFrame()));
};
let [desk, phone] = await frames();
await desk.waitForSelector('.preview-root.ready');
await phone.waitForSelector('.preview-root.ready');
await check('the preview frames have no form and are inert, so they cannot submit credentials', async () =>
	(await desk.locator('form').count()) === 0 && (await desk.locator('input[name="login"], input[name="password"]').count()) === 0 && (await desk.locator('.preview-root[inert]').count()) === 1
);
await check('the builder starts at the defaults (centred, solid, name and logo shown)', async () => (await gm.locator('input[value="theme"]').isChecked()) && (await gm.locator('input[value="center"]').isChecked()) && (await gm.locator('input[value="solid"]').isChecked()));

// campaign banner source, unsaved
await gm.check('input[value="banner"]');
await desk.waitForSelector('.backdrop img.art');
await check('choosing Campaign banner shows the banner in both previews', async () => (await sceneOf(desk)).image?.includes('/theme-assets/') && (await sceneOf(phone)).image?.includes('/theme-assets/'));
p = await signedOut();
await check('unsaved edits stay out of the live sign-in page', async () => (await sceneOf(p)).image === null);
await p.context().close();
await gm.click('button:has-text("Save")');
await gm.waitForSelector('text=Saved. The sign-in page now uses these settings.');
p = await signedOut();
s = await sceneOf(p);
const firstBanner = s.image;
await check('after Save, /login shows the campaign banner (served from /login/art)', () => /^\/login\/art\/[a-f0-9]+\.(png|webp)$/.test(s.image ?? '') && s.loaded);
await check('the default overlay is a dark top-to-bottom gradient over the artwork', () => s.overlay?.startsWith('linear-gradient(rgba(11, 13, 18'));
await shot(p, '02-banner-desktop');
await p.context().close();
await gm.reload();
await ready(gm);
await check('the saved setting survives a reload', () => gm.locator('input[value="banner"]').isChecked());

// banner changes follow automatically
await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(gm);
await gm.click('role=tab[name="Banner"]');
await gm.setInputFiles('#upload', { name: 'banner2.png', mimeType: 'image/png', buffer: await (async () => {
	const pg = await newPage({ viewport: { width: 1600, height: 500 } });
	await pg.setContent('<body style="margin:0;height:100vh;background:linear-gradient(#123,#4a6)"></body>');
	const b = await pg.screenshot();
	await pg.context().close();
	return b;
})() });
await gm.waitForSelector('text=Image uploaded');
await gm.click('button:has-text("Publish")');
await gm.waitForSelector('text=Published. Every member');
p = await signedOut();
s = await sceneOf(p);
await check('changing the campaign banner changes /login when that source is selected', () => s.image !== firstBanner && /^\/login\/art\//.test(s.image ?? '') && s.loaded);
await check('the previous banner is no longer served before sign-in', async () => (await p.request.get(BASE + firstBanner)).status() === 404);
await p.context().close();

// ---- custom image, focal point, overlay, card ----
await gm.goto(builder);
await ready(gm);
[desk, phone] = await frames();
await desk.waitForSelector('.preview-root.ready');
await gm.setInputFiles('.file-btn input[type="file"]', { name: 'bright.png', mimeType: 'image/png', buffer: bannerA });
await gm.waitForSelector('text=Image uploaded. Adjust the focal point');
await check('uploading selects Custom image', () => gm.locator('input[value="custom"]').isChecked());
// focal point on the orange sun, at the right of the wide picture
const pad = gm.locator('.focus-pad');
const box = await pad.boundingBox();
await gm.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5);
await pad.focus();
await gm.keyboard.press('ArrowRight');
await check('the focal point moves by click and by arrow keys', async () => (await pad.getAttribute('aria-valuetext')) === '82% across, 50% down');
await gm.selectOption('#ov', 'radial');
await gm.locator('#oo').fill('60');
await gm.selectOption('#ov', 'linear');
await gm.selectOption('#od', '90');
await gm.check('input[value="right"]');
await gm.check('input[value="translucent"]');
for (const f of [desk, phone]) await f.waitForFunction(() => ['align-right', 'surface-translucent'].every((c) => document.querySelector('.login-scene')?.classList.contains(c)));
const prevDesk = await sceneOf(desk);
const prevPhone = await sceneOf(phone);
await shot(gm, '03-builder');
await check('the previews update as settings change (right card, translucent, 82% 50%)', () => prevDesk.position === '82% 50%' && prevDesk.door.x > 640 && prevPhone.door.x + prevPhone.door.w / 2 > 190 && prevPhone.door.x + prevPhone.door.w / 2 < 200);
await gm.click('button:has-text("Save")');
await gm.waitForSelector('text=Saved. The sign-in page now uses these settings.');

p = await signedOut();
s = await sceneOf(p);
const ph = await signedOut(PHONE);
const sp = await sceneOf(ph);
const same = (a, b) => a.position === b.position && a.fit === b.fit && a.overlay === b.overlay && a.surface === b.surface && Math.abs(a.door.x - b.door.x) <= 1 && Math.abs(a.door.y - b.door.y) <= 1 && a.door.w === b.door.w;
await check('desktop preview matches /login: crop, gradient, surface and card position', () => same(prevDesk, s) && s.loaded);
await check('mobile preview matches /login on a phone (card centred)', () => same(prevPhone, sp) && sp.loaded);
await check('the custom image is cover-fitted around the focal point', () => s.fit === 'cover' && s.position === '82% 50%');
await check('the linear gradient runs left to right at the chosen opacity', () => s.overlay.startsWith('linear-gradient(90deg, rgba(11, 13, 18, 0.21), rgba(11, 13, 18, 0.6))'));
await shot(p, '04-custom-desktop');
await shot(ph, '05-custom-phone');

// readability and keyboard
// The translucent card lets the artwork through: test its text against the card
// blended over pure white and pure black (the brightest and darkest artwork).
const readable = (page) =>
	page.evaluate(() => {
		// computed colours come as rgb()/rgba() (0-255) or color(srgb …) (0-1, from color-mix)
		const rgb = (c) => {
			const n = c.match(/[\d.]+/g).map(Number);
			return c.startsWith('color(') ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : n;
		};
		const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
		const [r, g, b, a = 1] = rgb(getComputedStyle(document.querySelector('.door')).backgroundColor);
		const ratios = [];
		for (const under of [255, 0]) {
			const bg = [r * a + under * (1 - a), g * a + under * (1 - a), b * a + under * (1 - a)];
			for (const el of ['label[for="login"]', '.login-scene h1']) {
				const [l1, l2] = [lum(bg), lum(rgb(getComputedStyle(document.querySelector(el)).color))].sort((x, y) => y - x);
				ratios.push((l1 + 0.05) / (l2 + 0.05));
			}
		}
		return Math.min(...ratios) >= 4.5;
	});
await check('light mode: the form text stays readable on the translucent card over bright and dark artwork (≥ 4.5:1)', () => readable(p));
const dark = await signedOut({ ...DESKTOP, colorScheme: 'dark' });
await check('dark mode: the same holds', () => readable(dark));
await shot(dark, '04b-custom-desktop-dark');
await dark.context().close();
await check('keyboard order: username, password, Show, Sign in', async () => {
	await p.focus('#login');
	const order = [await p.evaluate(() => document.activeElement.id)];
	for (let i = 0; i < 3; i++) {
		await p.keyboard.press('Tab');
		order.push(await p.evaluate(() => document.activeElement.id || document.activeElement.className));
	}
	return order[0] === 'login' && order[1] === 'password' && order[2].includes('toggle') && order[3].includes('submit');
});
await check('focus rings are visible on the fields', async () => {
	await p.focus('#login');
	await p.keyboard.press('Tab');
	return (await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)) === 'solid';
});

// wrong password keeps the look and shows the error
await p.fill('#login', 'ada');
await p.fill('#password', 'not the password');
await p.click('button.submit');
await p.waitForSelector('#login-error');
await check('a wrong password shows the error over the custom look', async () => (await p.locator('#login-error').innerText()).includes("don't match") && (await sceneOf(p)).image === s.image);
await shot(p, '06-error');

// sign in with two-factor and ?next=
await p.goto(`${BASE}/login?next=${encodeURIComponent(`${base}/profile`)}`);
await ready(p);
await p.fill('#login', 'ada');
await p.fill('#password', PW);
await Promise.all([p.waitForURL('**/login/mfa'), p.click('button.submit')]);
await ready(p);
// a fresh code (the one used in setup may still be the current one)
await p.waitForTimeout(Math.max(0, 30000 - (Date.now() % 30000)) + 500);
await p.fill('#code', totp.generate());
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button.primary')]);
await check('signing in through /login?next=…/profile with two-factor returns to the profile', () => new URL(p.url()).pathname === `${base}/profile`);
await p.context().close();
await ph.context().close();

// ---- missing and failing images ----
const customFile = s.image.split('/').pop();
p = await newPage();
await p.route('**/login/art/**', (r) => r.abort());
await p.goto(`${BASE}/login`);
await ready(p);
await p.waitForTimeout(500);
await check('an image that fails to load falls back to the theme background', async () => (await sceneOf(p)).image === null && (await p.locator('#login').isEditable()));
await p.context().close();
if (UPLOADS) {
	const dir = fs.readdirSync(UPLOADS).find((d) => fs.existsSync(path.join(UPLOADS, d, customFile)));
	fs.rmSync(path.join(UPLOADS, dir, customFile));
	p = await signedOut();
	await check('a deleted custom image: /login uses the theme background and the form works', async () => (await sceneOf(p)).image === null && (await p.locator('#login').isEditable()));
	await check('the deleted image is not served', async () => (await p.request.get(`${BASE}/login/art/${customFile}`)).status() === 404);
	await shot(p, '07-missing-image');
	await p.context().close();
} else log(true, 'skipped the deleted-file check (set UPLOAD_DIR)');

// ---- reset ----
await gm.goto(builder);
await ready(gm);
await gm.click('button:has-text("Reset to defaults")');
await gm.waitForSelector('text=Reset. The sign-in page uses the default design again.');
p = await signedOut();
s = await sceneOf(p);
await check('Reset to defaults brings back the built-in sign-in page', () => s.image === null && s.logo === '/apple-touch-icon.png' && Math.abs(s.door.x + s.door.w / 2 - 640) < 2);
await p.context().close();

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
