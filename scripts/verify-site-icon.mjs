// End-to-end check of the site icon converter (Campaign Settings → Appearance
// → Theme → Branding → Site icon): every supported format through the real
// upload, the adjustment dialog (fit/fill, zoom, drag, background, reset,
// cancel), native ICO uploads, oversized and damaged files, publishing, the
// icon on campaign, sign-in and 404 pages, cache busting on replace, and
// resetting to the Ledger default.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/si/ledger.json LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-site-icon.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/site-icon.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');
const sharp = require('sharp');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = 'test-results/site-icon';
const FIX = path.join(OUT, 'fixtures');
fs.mkdirSync(FIX, { recursive: true });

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

// ---- test images: a 300×200 picture, red left, blue circle right, transparent elsewhere ----
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="150" height="200" fill="#dd3333"/><circle cx="225" cy="100" r="60" fill="#3366cc"/></svg>`;
const png = await sharp(Buffer.from(SVG)).png().toBuffer();
const { data: rgba, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
function bmp24(px, w, h) {
	const stride = Math.ceil((w * 3) / 4) * 4;
	const head = Buffer.alloc(54);
	head.write('BM', 0, 'latin1');
	head.writeUInt32LE(54 + stride * h, 2);
	head.writeUInt32LE(54, 10);
	head.writeUInt32LE(40, 14);
	head.writeInt32LE(w, 18);
	head.writeInt32LE(h, 22);
	head.writeUInt16LE(1, 26);
	head.writeUInt16LE(24, 28);
	const body = Buffer.alloc(stride * h);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const s = (y * w + x) * 4;
			const d = (h - 1 - y) * stride + x * 3;
			const a = px[s + 3] / 255; // flatten on white: 24-bit BMP has no alpha
			body[d] = Math.round(px[s + 2] * a + 255 * (1 - a));
			body[d + 1] = Math.round(px[s + 1] * a + 255 * (1 - a));
			body[d + 2] = Math.round(px[s] * a + 255 * (1 - a));
		}
	return Buffer.concat([head, body]);
}
const red = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#ff0000' } }).png().toBuffer();
const blue = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#0000ff' } }).png().toBuffer();
// a photo-style JPEG stored sideways with EXIF orientation 6
const sideways = await sharp({ create: { width: 400, height: 260, channels: 3, background: '#2a7f62' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
const files = {
	'icon.png': png,
	'photo.jpg': sideways,
	'icon.jpeg': await sharp(png).flatten({ background: '#fff' }).jpeg({ quality: 92 }).toBuffer(),
	'icon.webp': await sharp(png).webp({ lossless: true }).toBuffer(),
	'animated.gif': await sharp([red, blue], { join: { animated: true } }).gif({ loop: 0 }).toBuffer(),
	'icon.svg': Buffer.from(SVG),
	'icon.bmp': bmp24(rgba, info.width, info.height),
	'icon.tiff': await sharp(png).tiff({ compression: 'lzw' }).toBuffer(),
	'icon.avif': await sharp(png).avif({ quality: 70 }).toBuffer(),
	'icon.heic': fs.readFileSync('src/lib/server/images/fixtures/sample.heic'),
	'tiny.png': await sharp({ create: { width: 48, height: 48, channels: 4, background: '#884488' } }).png().toBuffer(),
	'broken.jpg': (await sharp(png).flatten({ background: '#fff' }).jpeg().toBuffer()).subarray(0, 300),
	'notes.png': Buffer.from('this is a text file wearing a .png name'),
	'big.png': Buffer.concat([png, Buffer.alloc(11 * 1024 * 1024)])
};
for (const [name, bytes] of Object.entries(files)) fs.writeFileSync(path.join(FIX, name), bytes);

// ---- Master User setup (with mandatory two-factor) ----
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 1 });
const gm = await ctx.newPage();
gm.on('pageerror', (e) => log(false, `page error: ${e.message}`));
gm.on('dialog', (d) => d.accept());
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const PW = 'correct horse battery staple';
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
await gm.goto(`${BASE}/login`);
await gm.waitForLoadState('networkidle');
const base = new URL(gm.url()).pathname.match(/^\/c\/[^/]+/)?.[0];

const iconHref = (page) => page.evaluate(() => [...document.querySelectorAll('link[rel~="icon"]')].map((l) => new URL(l.getAttribute('href'), location.href).pathname));
await check('every page starts with the Ledger default icon, exactly one icon link', async () => {
	const hrefs = await iconHref(gm);
	return hrefs.length === 1 && hrefs[0] === '/favicon.ico';
});

// ---- the Branding tab ----
await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(gm);
await check('the Banner tab is now called Branding', async () => (await gm.locator('[role="tab"]').allInnerTexts()).map((t) => t.trim()).includes('Branding'));
await gm.click('[role="tab"]:has-text("Branding")');
await check('the Branding panel has its heading and keeps Campaign banner / Campaign logo / Site icon labels', async () => {
	const panel = gm.locator('#panel-banner');
	const text = await panel.innerText();
	return (await panel.locator('h2').innerText()).includes('Branding') && text.includes('Campaign banner') && text.includes('Campaign logo') && text.includes('Site icon');
});
await check('helper text is the new wording', async () =>
	(await gm.locator('#panel-banner').innerText()).includes('The icon displayed in browser tabs and bookmarks. Upload an ICO or a supported image up to 10 MB. Images are automatically converted to ICO.')
);
await check('the formats tooltip lists all supported formats', async () => {
	const tip = await gm.locator('button.info-tip').getAttribute('data-tip');
	return ['ICO', 'PNG', 'JPEG', 'WebP', 'GIF', 'SVG', 'BMP', 'TIFF', 'AVIF', 'HEIC/HEIF'].every((f) => tip.includes(f));
});
await shot(gm, '01-branding-tab');

const input = () => gm.locator('#panel-banner .field:has(.site-icon-label) input[type=file]');
const state = () => gm.locator('.icon-state');
const favicon = () => gm.evaluate(() => document.querySelector('img.favicon-prev')?.getAttribute('src'));
const dialog = () => gm.locator('dialog.icon-dialog');

async function convert(name, adjust) {
	await input().setInputFiles(path.join(FIX, name));
	await dialog().waitFor({ state: 'visible', timeout: 30000 });
	await gm.waitForFunction(() => !document.querySelector('dialog.icon-dialog footer .primary')?.disabled);
	if (adjust) await adjust();
	const before = await favicon();
	await dialog().locator('footer .primary').click();
	await gm.waitForSelector('.icon-state.ready', { timeout: 30000 });
	const after = await favicon();
	return { before, after };
}
const icoInfo = async (src) => {
	const res = await gm.request.get(BASE + src);
	const b = Buffer.from(await res.body());
	const n = b.readUInt16LE(4);
	const sizes = Array.from({ length: n }, (_, i) => b[6 + i * 16] || 256);
	return { type: res.headers()['content-type'], sizes, bytes: b.length, b };
};

const formats = ['icon.png', 'icon.jpeg', 'icon.webp', 'animated.gif', 'icon.svg', 'icon.bmp', 'icon.tiff', 'icon.avif', 'icon.heic'];
const made = new Set();
for (const name of formats) {
	await check(`${name}: converted to a 7-size ICO through the dialog`, async () => {
		const { after } = await convert(name, async () => {
			if (name === 'icon.png') await shot(gm, '02-dialog-fit');
			if (name === 'animated.gif') {
				if (!(await dialog().innerText()).includes('first frame')) throw new Error('no first-frame note');
			}
		});
		const ico = await icoInfo(after);
		made.add(after);
		return after.endsWith('.ico') && ico.type === 'image/x-icon' && ico.sizes.join() === '16,24,32,48,64,128,256' && ico.bytes < 1024 * 1024;
	});
}
await check('icons are stored under content-hash names (identical pixels share one file)', async () => [...made].every((f) => /\/[a-f0-9]{32}\.ico$/.test(f)) && made.size >= 6);

await check('EXIF orientation: a sideways JPEG shows upright (portrait) in the dialog', async () => {
	await input().setInputFiles(path.join(FIX, 'photo.jpg'));
	await dialog().waitFor({ state: 'visible' });
	const meta = await dialog().locator('.meta').innerText();
	await dialog().locator('footer .btn.ghost').click(); // Cancel
	await dialog().waitFor({ state: 'detached' });
	return meta.includes('260 × 400');
});

await check('Cancel leaves the icon as it was', async () => {
	const before = await favicon();
	await input().setInputFiles(path.join(FIX, 'icon.png'));
	await dialog().waitFor({ state: 'visible' });
	await gm.keyboard.press('Escape');
	await dialog().waitFor({ state: 'detached' });
	return (await favicon()) === before;
});

await check('Fill, zoom, drag, a solid background and Reset all change the preview; Reset returns to Fit + transparent', async () => {
	await input().setInputFiles(path.join(FIX, 'icon.png'));
	await dialog().waitFor({ state: 'visible' });
	await gm.waitForFunction(() => !document.querySelector('dialog.icon-dialog footer .primary')?.disabled);
	const sample = (x = 64, y = 4) =>
		gm.evaluate(
			([x, y]) => [...document.querySelectorAll('dialog.icon-dialog .previews canvas')[3].getContext('2d').getImageData(x, y, 1, 1).data],
			[x, y]
		);
	const fit = await sample(); // top centre of the 128 px preview: padding in Fit
	await dialog().locator('button[role=radio]:has-text("Fill")').click();
	const fill = await sample(20, 4); // Fill covers the square: red
	await dialog().locator('button[aria-label="Zoom in"]').click();
	await dialog().locator('button[aria-label="Zoom in"]').click();
	const pct = await dialog().locator('.pct').innerText();
	const stage = dialog().locator('.stage');
	const box = await stage.boundingBox();
	await gm.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await gm.mouse.down();
	await gm.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 10, { steps: 4 });
	await gm.mouse.up();
	const moved = await stage.getAttribute('aria-valuetext');
	await shot(gm, '03-dialog-adjusted');
	await dialog().locator('button:has-text("Reset adjustments")').click();
	const resetText = await stage.getAttribute('aria-valuetext');
	await dialog().locator('input[type=radio]').nth(1).check();
	await dialog().locator('input[type=color]').evaluate((el) => {
		el.value = '#00ff00';
		el.dispatchEvent(new Event('input', { bubbles: true }));
	});
	const solid = await sample(); // Fit padding, now the solid colour
	await shot(gm, '03b-dialog-solid');
	await dialog().locator('button:has-text("Reset adjustments")').click();
	const reset = await sample();
	await dialog().locator('footer .btn.ghost').click();
	await dialog().waitFor({ state: 'detached' });
	return fit[3] === 0 && fill[3] === 255 && fill[0] > 200 && pct === '132%' && /^2\d% across, 5% down/.test(moved) && solid.join() === '0,255,0,255' && reset[3] === 0 && resetText.startsWith('0% across, 0% down, zoom 100%');
});

await check('small images are allowed with a quality warning', async () => {
	await input().setInputFiles(path.join(FIX, 'tiny.png'));
	await dialog().waitFor({ state: 'visible' });
	const text = await dialog().innerText();
	await shot(gm, '04-dialog-small-warning');
	await dialog().locator('footer .btn.ghost').click();
	await dialog().waitFor({ state: 'detached' });
	return text.includes('48 × 48') && text.includes('256 × 256');
});

let converted;
await check('a solid-background, filled icon is written as the dialog showed it', async () => {
	const { after } = await convert('icon.png', async () => {
		await dialog().locator('button[role=radio]:has-text("Fill")').click();
		await dialog().locator('input[type=radio]').nth(1).check();
	});
	converted = after;
	const ico = await icoInfo(after);
	// the 256 px entry is PNG: the top-left pixel is opaque red (filled, no padding)
	const at = ico.b.readUInt32LE(6 + 6 * 16 + 12);
	const len = ico.b.readUInt32LE(6 + 6 * 16 + 8);
	const px = await sharp(ico.b.subarray(at, at + len)).raw().ensureAlpha().toBuffer();
	return px[3] === 255 && px[0] > 200;
});
await shot(gm, '05-icon-ready');

await check('a native ICO is stored as is (no dialog, same bytes)', async () => {
	const ico = (await icoInfo(converted)).b;
	fs.writeFileSync(path.join(FIX, 'native.ico'), ico);
	await input().setInputFiles(path.join(FIX, 'native.ico'));
	await gm.waitForSelector('.icon-state.ready');
	const visible = await dialog().count();
	const back = (await icoInfo(await favicon())).b;
	return visible === 0 && back.equals(ico);
});

for (const [name, want] of [
	['big.png', 'up to 10 MB'],
	['broken.jpg', 'JPEG file could not be read'],
	['notes.png', 'not a supported image']
]) {
	await check(`${name} is refused with a clear message`, async () => {
		await input().setInputFiles(path.join(FIX, name));
		await gm.waitForSelector('.icon-state.failed');
		const text = await state().innerText();
		if (name === 'broken.jpg') await shot(gm, '06-conversion-failed');
		return text.includes('Conversion failed') && text.includes(want);
	});
}

// ---- publish and browser integration ----
await check('publishing updates the tab icon at once, without a reload', async () => {
	await input().setInputFiles(path.join(FIX, 'icon.png'));
	await dialog().waitFor({ state: 'visible' });
	await gm.waitForFunction(() => !document.querySelector('dialog.icon-dialog footer .primary')?.disabled);
	await dialog().locator('footer .primary').click();
	await gm.waitForSelector('.icon-state.ready');
	const file = (await favicon()).split('/').pop();
	await gm.click('button.primary:has-text("Publish")');
	await gm.waitForFunction((f) => [...document.querySelectorAll('link[rel="icon"]')].some((l) => l.href.endsWith(f)), file, { timeout: 15000 });
	return (await iconHref(gm)).length === 1;
});
const published = (await iconHref(gm))[0].split('/').pop();
await check('campaign pages link the published icon', async () => {
	await gm.goto(`${BASE}${base}`);
	await ready(gm);
	const hrefs = await iconHref(gm);
	return hrefs.length === 1 && hrefs[0] === `${base}/theme-assets/${published}`;
});
await check('a campaign 404 page links it too', async () => {
	await gm.goto(`${BASE}${base}/no-such-page-here`);
	const hrefs = await iconHref(gm);
	return hrefs.length === 1 && hrefs[0].endsWith(published);
});

const anon = await browser.newContext();
const visitor = await anon.newPage();
await check('signed out, /login links the public /site-icon address, served as image/x-icon', async () => {
	await visitor.goto(`${BASE}/login`);
	const hrefs = await iconHref(visitor);
	const res = await visitor.request.get(BASE + hrefs[0]);
	return hrefs.length === 1 && hrefs[0] === `/site-icon/${published}` && res.status() === 200 && res.headers()['content-type'] === 'image/x-icon' && /immutable/.test(res.headers()['cache-control']);
});
await shot(visitor, '07-login');
await check('signed out, other uploads and earlier icons are not served publicly', async () => {
	const old = [...made].map((f) => f.split('/').pop()).find((f) => f !== published);
	const a = await visitor.request.get(`${BASE}/site-icon/${old}`);
	const b = await visitor.request.get(`${BASE}${base}/theme-assets/${published}`);
	return a.status() === 404 && b.status() !== 200;
});

await check('replacing the icon gives it a new address (cache busting)', async () => {
	await gm.goto(`${BASE}${base}/configuration/appearance/theme`);
	await ready(gm);
	await gm.click('[role="tab"]:has-text("Branding")');
	await input().setInputFiles(path.join(FIX, 'icon.svg'));
	await dialog().waitFor({ state: 'visible' });
	await gm.waitForFunction(() => !document.querySelector('dialog.icon-dialog footer .primary')?.disabled);
	await dialog().locator('input[type=radio]').nth(1).check();
	await dialog().locator('footer .primary').click();
	await gm.waitForSelector('.icon-state.ready');
	await gm.click('button.primary:has-text("Publish")');
	await gm.waitForFunction((f) => !document.querySelector('link[rel="icon"]').href.endsWith(f), published, { timeout: 15000 });
	await visitor.goto(`${BASE}/login`);
	const now = (await iconHref(visitor))[0];
	return now.startsWith('/site-icon/') && !now.endsWith(published);
});

await check('Reset to default + publish brings back the Ledger favicon everywhere', async () => {
	await gm.click('button:has-text("Reset to default")');
	await gm.click('button.primary:has-text("Publish")');
	await gm.waitForFunction(() => new URL(document.querySelector('link[rel="icon"]').href).pathname === '/favicon.ico', null, { timeout: 15000 });
	await visitor.goto(`${BASE}/login`);
	return (await iconHref(visitor))[0] === '/favicon.ico';
});

// phone layout of the dialog
const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
const pp = await phone.newPage();
await pp.goto(`${BASE}${base}/configuration/appearance/theme`);
await ready(pp);
await pp.click('[role="tab"]:has-text("Branding")');
await pp.locator('#panel-banner .field:has(.site-icon-label) input[type=file]').setInputFiles(path.join(FIX, 'icon.heic'));
await pp.locator('dialog.icon-dialog').waitFor({ state: 'visible' });
await pp.waitForTimeout(300);
await check('the dialog fits a phone screen', async () => {
	const b = await pp.locator('dialog.icon-dialog').boundingBox();
	return b.x >= 0 && b.x + b.width <= 390;
});
await shot(pp, '08-phone-dialog');

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll site icon checks passed');
process.exit(failures ? 1 : 0);
