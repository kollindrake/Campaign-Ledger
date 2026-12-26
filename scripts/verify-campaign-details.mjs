// End-to-end check of Campaign Settings → General → Campaign Details after the
// settings clean-up: the page is text only and uses the shared form styles; saving
// it leaves the cover and accent alone; the cover image is picked and saved in
// Appearance → Theme → Banner; the theme's Accent colour is the campaign accent
// everywhere (falls back to the stored campaign accent when unset). Screenshots
// in light, dark, a custom published theme and on a phone.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/cd/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-campaign-details.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/campaign-details.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const UPLOADS = process.env.UPLOAD_DIR ?? null;
const OUT = 'test-results/campaign-details';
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
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

const PW = 'a long admin passphrase';

// ---- Master User setup (with mandatory two-factor); its session is reused below ----
const gmCtx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const gm = await gmCtx.newPage();
gm.on('pageerror', (e) => log(false, `page error: ${e.message}`));
gm.on('dialog', (d) => d.accept());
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
await gm.fill('#code', new TOTP({ secret: Secret.fromBase32(key), digits: 6, period: 30, algorithm: 'SHA1' }).generate());
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
await Promise.all([gm.waitForURL((u) => u.pathname !== '/account/two-factor'), gm.click("text=I've saved them, continue")]);
await gm.goto(`${BASE}/login`);
await gm.waitForLoadState('networkidle');
const base = new URL(gm.url()).pathname.match(/^\/c\/[^/]+/)?.[0];
const cookies = await gmCtx.cookies();


const ctxFor = async (opts) => {
	const ctx = await browser.newContext(opts);
	await ctx.addCookies(cookies);
	const p = await ctx.newPage();
	p.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	p.on('dialog', (d) => d.accept());
	return p;
};
const visit = async (p, url) => {
	await p.goto(BASE + url);
	await ready(p);
	await p.waitForLoadState('networkidle');
};
const DETAILS = `${base}/configuration/general/campaign`;
const THEME = `${base}/configuration/appearance/theme`;
const accentOf = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.ledger-form .btn.primary')).backgroundColor);
const sidebarCover = (p) => p.evaluate(() => document.querySelector('.identity .cover, .identity svg')?.outerHTML.slice(0, 400) ?? null);

const p = await ctxFor({ ...DESKTOP, colorScheme: 'light' });
await visit(p, DETAILS);
await check('Campaign Details shows name, tagline and introduction', async () => (await p.locator('#cs-name').count()) === 1 && (await p.locator('#cs-tagline').count()) === 1 && (await p.locator('#cs-intro').count()) === 1);
await check('no accent or cover controls on Campaign Details', async () => (await p.locator('input[name="accent"], input[name="cover"]').count()) === 0);
await check('uses the shared .ledger-form and .panel styles', async () => (await p.locator('form.ledger-form section.panel').count()) >= 2);
await check('links to Appearance → Theme', async () => (await p.locator('.moved a[href$="/configuration/appearance/theme"]').count()) === 1);
await check('tooltip on the introduction', async () => (await p.locator('label[for="cs-intro"] [data-tip]').count()) === 1);
await shot(p, '1-details-light');

// focus state
await p.focus('#cs-name');
await check('focus ring on inputs', async () => (await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)) !== 'none');

// save text; appearance untouched
const coverBefore = await sidebarCover(p);
const accentBefore = await accentOf(p);
await p.fill('#cs-name', 'The Long Spring (edited)');
await p.fill('#cs-tagline', 'A new tagline');
await p.click('.ledger-form .btn.primary');
await p.waitForSelector('.saved:has-text("Saved.")');
await visit(p, DETAILS);
await check('name and tagline saved', async () => (await p.inputValue('#cs-name')) === 'The Long Spring (edited)' && (await p.inputValue('#cs-tagline')) === 'A new tagline');
await check('saving Campaign Details left the cover alone', async () => (await sidebarCover(p)) === coverBefore);
await check('saving Campaign Details left the accent alone', async () => (await accentOf(p)) === accentBefore);

// validation state
await p.evaluate(() => document.querySelector('#cs-name').removeAttribute('required'));
await p.fill('#cs-name', '   ');
await p.click('.ledger-form .btn.primary');
await p.waitForSelector('#cs-name[aria-invalid="true"]');
await check('empty name: field marked invalid with its message', async () => (await p.locator('#cs-name-hint.form-error').innerText()).includes('name'));
await shot(p, '2-details-invalid');

// cover image lives in Appearance → Theme → Banner
await visit(p, THEME);
await p.click('#tab-banner');
await check('cover picker in the Banner tab', async () => (await p.locator('#panel-banner .cover-picker input[name="cover"]').count()) > 3);
const picked = await p.locator('#panel-banner .cover-picker input[name="cover"]:checked').getAttribute('value');
const other = await p.locator(`#panel-banner .cover-picker input[name="cover"]:not([value="${picked}"])`).first();
const otherKey = await other.getAttribute('value');
await other.check();
await p.click('.cover-picker button:has-text("Save cover image")');
await p.waitForSelector('.cover-picker [role="status"]:has-text("Cover image saved.")');
await p.locator('.cover-picker').scrollIntoViewIfNeeded();
await shot(p, '3-theme-banner-cover');
await visit(p, THEME);
await p.click('#tab-banner');
await check('cover saved straight away', async () => (await p.locator('#panel-banner .cover-picker input[name="cover"]:checked').getAttribute('value')) === otherKey);
await check('the theme draft was not touched by the cover save', async () => (await p.locator('.state').innerText()).includes('Matches the published theme'));

// accent: Colours shows the stored accent when unset; setting it changes the accent everywhere
await p.click('#tab-colors');
await check('unset Accent swatch shows the campaign accent', async () => /^#[0-9a-f]{6}$/i.test(await p.inputValue('#c-accent')) && (await p.inputValue('#c-accent')) !== '#000000');
await check('Accent has a tooltip', async () => (await p.locator('label[for="c-accent"] [data-tip]').count()) === 1);
await p.locator('#c-accent').evaluate((el) => {
	el.value = '#b0382a';
	el.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.click('.bar .btn.primary');
await p.waitForSelector('.status:has-text("Published")');
await visit(p, DETAILS);
await check('theme accent drives Campaign Settings buttons', async () => (await accentOf(p)) !== accentBefore);
await visit(p, base);
await check('theme accent drives campaign pages', async () =>
	(await p.evaluate(() => getComputedStyle(document.querySelector('[data-ledger-theme]')).getPropertyValue('--accent-l').trim())) === '#b0382a'
);

// dark and phone
const dark = await ctxFor({ ...DESKTOP, colorScheme: 'dark' });
await visit(dark, DETAILS);
await shot(dark, '4-details-dark');
const phone = await ctxFor({ ...PHONE, colorScheme: 'light' });
await visit(phone, DETAILS);
await check('no sideways scrolling on a phone', async () => (await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
await phone.screenshot({ path: `${OUT}/5-details-phone.png`, fullPage: true });

// a custom theme
await visit(p, THEME);
await p.click('#tab-colors');
for (const [k, v] of Object.entries({ background: '#15120f', panel: '#211c17', text: '#ece0cc', accent: '#d99a3b' })) await p.fill(`#c-${k}`, v);
await p.click('.bar .btn.primary');
await p.waitForSelector('.status:has-text("Published")');
await visit(p, DETAILS);
await shot(p, '6-details-custom-theme');
await visit(p, THEME);
await p.click('#tab-banner');
await p.locator('.cover-picker').scrollIntoViewIfNeeded();
await shot(p, '7-theme-banner-custom');

await browser.close();
console.log(failures ? `${failures} check(s) failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
