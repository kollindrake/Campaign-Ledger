// End-to-end check of the 404 Page Builder (Campaign Settings → Appearance)
// and the campaign 404 page: unknown addresses and missing entries inside a
// campaign get the campaign's 404 design with HTTP 404; unknown campaigns and
// unrelated addresses keep the app's default 404; signed-out visitors are still
// sent to sign in. Builder placement, previews matching the live page on
// desktop and mobile, unsaved edits kept out, save / reload / reset, the
// banner source following a new banner, a custom image, a missing image,
// readability over bright and dark artwork, and the button's destination.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/lp/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 UPLOAD_DIR=/tmp/lp/uploads node scripts/verify-not-found.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/not-found.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const UPLOADS = process.env.UPLOAD_DIR ?? null;
const OUT = 'test-results/not-found';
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

/** A signed-in page (same session as the GM) at the given size. */
const member = async (opts = DESKTOP) => {
	const ctx = await browser.newContext(opts);
	await ctx.addCookies(cookies);
	const p = await ctx.newPage();
	p.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	return p;
};
const visit = async (p, url) => {
	const res = await p.goto(BASE + url);
	await ready(p);
	await p.waitForLoadState('networkidle');
	return res.status();
};
const sceneOf = (target) =>
	target.evaluate(() => {
		const scene = document.querySelector('.not-found-scene');
		if (!scene) return null;
		const img = scene.querySelector('.backdrop img.art');
		const ov = scene.querySelector('.overlay');
		const door = scene.querySelector('.door').getBoundingClientRect();
		return {
			code: scene.querySelector('.code')?.textContent,
			heading: scene.querySelector('h1')?.textContent,
			message: scene.querySelector('.msg')?.textContent,
			button: scene.querySelector('a.go')?.textContent,
			href: scene.querySelector('a.go')?.getAttribute('href'),
			image: img ? img.getAttribute('src') : null,
			loaded: img ? img.complete && img.naturalWidth > 0 : null,
			position: img ? getComputedStyle(img).objectPosition : null,
			overlay: ov ? getComputedStyle(ov).backgroundImage + '|' + getComputedStyle(ov).backgroundColor : null,
			door: { x: Math.round(door.x), y: Math.round(door.y), w: Math.round(door.width), h: Math.round(door.height) },
			sidebar: !!document.querySelector('.desktop-nav')
		};
	});
const picture = async (css, w = 1800, h = 600) => {
	const p = await browser.newPage({ viewport: { width: w, height: h } });
	await p.setContent(`<body style="margin:0;height:100vh;background:${css}"></body>`);
	const b = await p.screenshot({ type: 'png' });
	await p.close();
	return b;
};
/** Text on the card against the card itself (≥ 4.5:1). */
const readable = (p) =>
	p.evaluate(() => {
		const rgb = (c) => {
			const n = c.match(/[\d.]+/g).map(Number);
			return c.startsWith('color(') ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : n;
		};
		const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
		const bg = rgb(getComputedStyle(document.querySelector('.not-found-scene .door')).backgroundColor);
		return Math.min(
			...['.not-found-scene h1', '.not-found-scene .msg', '.not-found-scene .code'].map((sel) => {
				const [l1, l2] = [lum(bg), lum(rgb(getComputedStyle(document.querySelector(sel)).color))].sort((x, y) => y - x);
				return (l1 + 0.05) / (l2 + 0.05);
			})
		) >= 4.5;
	});

// ---- routing, before any settings ----
let p = await member();
let status = await visit(p, `${base}/no-such-page`);
let s = await sceneOf(p);
await check('an unknown address in the campaign returns HTTP 404', () => status === 404);
await check('…with the default campaign 404 design: "404", "Page not found", Campaign Home', () => s?.code === '404' && s.heading === 'Page not found' && s.href === base && s.image === null && !s.sidebar);
await shot(p, '01-default-desktop');
status = await visit(p, `${base}/w`);
await check(`${base}/w is a real page here (the World directory), so it is not a 404`, () => status === 200);
status = await visit(p, `${base}/e/no-such-entry`);
await check('a missing entry returns HTTP 404 with the campaign 404 design', async () => status === 404 && (await sceneOf(p))?.code === '404');
status = await visit(p, `${base}/k/no-such-kind/deeper/still`);
await check('a deeper unknown address returns 404 with the campaign design', async () => status === 404 && (await sceneOf(p))?.code === '404');
status = await visit(p, '/c/no-such-campaign/anything');
await check('an unknown campaign keeps the app default 404', async () => status === 404 && (await sceneOf(p)) === null && (await p.locator('h1').innerText()) === 'Nothing here');
status = await visit(p, '/totally/unrelated');
await check('an unrelated address keeps the app default 404', async () => status === 404 && (await sceneOf(p)) === null);
await check('the button goes somewhere the member can open (Campaign Home)', async () => {
	await visit(p, `${base}/no-such-page`);
	const [res] = await Promise.all([p.waitForNavigation(), p.click('a.go')]);
	return new URL(p.url()).pathname === base && (await p.locator('.not-found-scene').count()) === 0;
});
await p.context().close();
await check('signed-out visitors are still sent to sign in (303), not shown the design', async () => {
	const anon = await browser.newContext();
	const r = await anon.request.get(`${BASE}${base}/no-such-page`, { maxRedirects: 0, headers: { accept: 'text/html' } });
	const api = await anon.request.get(`${BASE}${base}/no-such-page`, { maxRedirects: 0, headers: { accept: 'application/json' } });
	await anon.close();
	return r.status() === 303 && r.headers().location === `/login?next=${encodeURIComponent(`${base}/no-such-page`)}` && api.status() === 401;
});

// ---- builder placement and previews ----
const builder = `${BASE}${base}/configuration/appearance/not-found`;
await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(gm);
await check('404 Page Builder sits after Homepage Builder and Login Page Builder', async () => {
	const labels = (await gm.locator('a[href*="/configuration/appearance/"]').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
	const i = labels.indexOf('Homepage Builder');
	return i >= 0 && labels[i + 1] === 'Login Page Builder' && labels[i + 2] === '404 Page Builder';
});
// a bright banner, published
await gm.click('role=tab[name="Banner"]');
await gm.setInputFiles('#upload', { name: 'bright.png', mimeType: 'image/png', buffer: await picture('linear-gradient(90deg,#fff7c2,#ffd1e8 50%,#c9f3ff)') });
await gm.waitForSelector('text=Image uploaded');
await gm.click('button:has-text("Publish")');
await gm.waitForSelector('text=Published. Every member');

await gm.goto(builder);
await ready(gm);
const frames = async () => {
	await gm.waitForFunction(() => document.querySelectorAll('iframe').length === 2);
	const els = await gm.locator('iframe').elementHandles();
	const f = await Promise.all(els.map((e) => e.contentFrame()));
	for (const x of f) await x.waitForSelector('.preview-root.ready');
	return f;
};
let [desk, phone] = await frames();
await check('the previews show the default 404 design', async () => (await sceneOf(desk))?.heading === 'Page not found' && (await sceneOf(phone))?.code === '404');

await gm.fill('#nf-heading', 'Lost in the mists');
await gm.fill('#nf-message', 'The road you followed fades into fog.');
await gm.fill('#nf-label', 'To my bookmarks');
await gm.selectOption('#nf-target', 'bookmarks');
await gm.check('input[value="banner"]');
await gm.check('input[value="left"]');
for (const f of [desk, phone]) await f.waitForFunction(() => document.querySelector('.not-found-scene h1')?.textContent === 'Lost in the mists' && document.querySelector('.not-found-scene.align-left .backdrop img'));
await check('the previews update as settings change', async () => (await sceneOf(desk)).image?.includes('/theme-assets/') && (await sceneOf(desk)).href === `${base}/bookmarks`);
p = await member();
await visit(p, `${base}/no-such-page`);
await check('unsaved edits stay out of the live 404 page', async () => (await sceneOf(p)).heading === 'Page not found');
await gm.click('button:has-text("Save")');
await gm.waitForSelector('text=Saved. The 404 page now uses these settings.');
status = await visit(p, `${base}/no-such-page`);
s = await sceneOf(p);
await check('after Save, the live 404 shows the saved words, banner and button, still with HTTP 404', () => status === 404 && s.heading === 'Lost in the mists' && s.message === 'The road you followed fades into fog.' && s.button === 'To my bookmarks' && s.image?.includes('/theme-assets/') && s.loaded);
const firstBanner = s.image;
await check('the button opens the chosen page (Bookmarks)', async () => {
	await Promise.all([p.waitForNavigation(), p.click('a.go')]);
	return new URL(p.url()).pathname === `${base}/bookmarks`;
});
await gm.reload();
await ready(gm);
await check('saved settings survive a reload', async () => (await gm.inputValue('#nf-heading')) === 'Lost in the mists' && (await gm.locator('input[value="banner"]').isChecked()));

// a new, dark banner: the 404 follows
await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(gm);
await gm.click('role=tab[name="Banner"]');
await gm.setInputFiles('#upload', { name: 'dark.png', mimeType: 'image/png', buffer: await picture('linear-gradient(#05070d,#1c2233)') });
await gm.waitForSelector('text=Image uploaded');
await gm.click('button:has-text("Publish")');
await gm.waitForSelector('text=Published. Every member');
await visit(p, `${base}/no-such-page`);
s = await sceneOf(p);
await check('changing the campaign banner changes the 404 background', () => s.image !== firstBanner && s.image?.includes('/theme-assets/') && s.loaded);
for (const [label, opts] of [
	['desktop, light', DESKTOP],
	['desktop, dark mode', { ...DESKTOP, colorScheme: 'dark' }],
	['phone, light', PHONE],
	['phone, dark mode', { ...PHONE, colorScheme: 'dark' }]
]) {
	const q = await member(opts);
	await visit(q, `${base}/no-such-page`);
	await check(`readable over the dark banner (${label})`, () => readable(q));
	await shot(q, `02-dark-banner-${label.replace(/\W+/g, '-')}`);
	await q.context().close();
}

// ---- custom bright image, focal point, overlay, right card ----
await gm.goto(builder);
await ready(gm);
[desk, phone] = await frames();
await gm.setInputFiles('.file-btn input[type="file"]', { name: 'bright.png', mimeType: 'image/png', buffer: await picture('linear-gradient(90deg,#ffffff,#fff3b0)') });
await gm.waitForSelector('text=Image uploaded. Adjust the focal point');
const pad = gm.locator('.focus-pad');
await pad.locator('img').waitFor();
await gm.waitForFunction(() => document.querySelector('.focus-pad img')?.complete);
await pad.scrollIntoViewIfNeeded();
const box = await pad.boundingBox();
await pad.click({ position: { x: box.width * 0.25, y: box.height * 0.5 } });
await gm.selectOption('#ov', 'radial');
await gm.locator('#oo').fill('55');
await gm.check('input[value="right"]');
for (const f of [desk, phone]) await f.waitForFunction(() => document.querySelector('.not-found-scene.align-right .overlay')?.getAttribute('style')?.includes('radial'));
const prevDesk = await sceneOf(desk);
const prevPhone = await sceneOf(phone);
await shot(gm, '03-builder');
await gm.click('button:has-text("Save")');
await gm.waitForSelector('text=Saved. The 404 page now uses these settings.');
const pd = await member();
await visit(pd, `${base}/no-such-page`);
const pp = await member(PHONE);
await visit(pp, `${base}/no-such-page`);
const sd = await sceneOf(pd);
const sp = await sceneOf(pp);
const same = (a, b) => a.image === b.image && a.position === b.position && a.overlay === b.overlay && JSON.stringify(a.door) === JSON.stringify(b.door);
await check('desktop preview matches the live 404 (image, crop, overlay, card box)', () => same(prevDesk, sd) && sd.loaded && sd.position === '25% 50%' && sd.overlay.startsWith('radial-gradient'));
await check('mobile preview matches the live 404 on a phone, card centred', () => same(prevPhone, sp) && Math.abs(sp.door.x + sp.door.w / 2 - 195) <= 1);
await check('desktop card sits on the right', () => sd.door.x > 640);
for (const [label, q] of [
	['desktop', pd],
	['phone', pp]
])
	await check(`readable over the bright image (${label})`, () => readable(q));
const dk = await member({ ...DESKTOP, colorScheme: 'dark' });
await visit(dk, `${base}/no-such-page`);
await check('readable over the bright image (desktop, dark mode)', () => readable(dk));
await shot(pd, '04-custom-desktop');
await shot(pp, '05-custom-phone');
await shot(dk, '06-custom-desktop-dark');
await dk.context().close();
await check('keyboard: Tab reaches the button with a visible focus ring', async () => {
	await pd.keyboard.press('Tab');
	for (let i = 0; i < 5 && !(await pd.evaluate(() => document.activeElement?.classList.contains('go'))); i++) await pd.keyboard.press('Tab');
	return pd.evaluate(() => document.activeElement?.classList.contains('go') && getComputedStyle(document.activeElement).outlineStyle === 'solid');
});

// ---- a missing image ----
const file = sd.image.split('/').pop();
if (UPLOADS) {
	const dir = fs.readdirSync(UPLOADS).find((d) => fs.existsSync(path.join(UPLOADS, d, file)));
	fs.rmSync(path.join(UPLOADS, dir, file));
	const q = await member();
	status = await visit(q, `${base}/no-such-page`);
	await q.waitForTimeout(300);
	await check('a deleted custom image: theme background, still 404, button still works', async () => status === 404 && (await sceneOf(q)).image === null && (await sceneOf(q)).href === `${base}/bookmarks`);
	await shot(q, '07-missing-image');
	await q.context().close();
} else log(true, 'skipped the deleted-file check (set UPLOAD_DIR)');

// ---- reset ----
await gm.goto(builder);
await ready(gm);
await gm.click('button:has-text("Reset to defaults")');
await gm.waitForSelector('text=Reset. The 404 page uses the default design again.');
status = await visit(pd, `${base}/no-such-page`);
s = await sceneOf(pd);
await check('Reset to defaults brings back the default 404 design', () => status === 404 && s.heading === 'Page not found' && s.image === null && s.href === base);

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
