// End-to-end check of featured entry images (Entry image section): upload
// with a preview before saving, caption/artist/alt text, every placement,
// size/shape/fit settings, the lightbox, transparency, picking an uploaded
// image, replacing and removing, sized WebP copies for thumbnails, and
// players getting a 404 for the picture of a GM-only entry. Screenshots at
// desktop, tablet and phone sizes.
// Usage: start the app on demo data for The Ninefold Tide where Game Master
// "ines" and player "dana" can sign in with ENTRY_PASSWORD (see
// scripts/verify-entry-images.mjs), then
//   BASE_URL=http://localhost:5173 ENTRY_PASSWORD=... IMAGES=/dir node scripts/verify-entry-figures.mjs
// IMAGES holds portrait.jpg, creature.png (transparent), harbor.jpg, secret.png and fake.png (not an image).
// Needs Playwright with Chromium. Writes screenshots to ./test-results/entry-figures.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const PASSWORD = process.env.ENTRY_PASSWORD;
const IMAGES = process.env.IMAGES;
const SLUG = process.env.ENTRY_CAMPAIGN ?? 'ninefold-tide';
const OUT = 'test-results/entry-figures';
if (!PASSWORD || !IMAGES) throw new Error('Set ENTRY_PASSWORD and IMAGES.');
const img = (f) => path.join(IMAGES, f);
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
const DESKTOP = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 };
const TABLET = { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const newPage = async (opts = DESKTOP) => {
	const ctx = await browser.newContext(opts);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name, full = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
const signIn = async (page, login) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', PASSWORD);
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }), page.click('button.primary')]);
};
const c = `${BASE}/c/${SLUG}`;
const open = async (page, url) => {
	await page.goto(url);
	await ready(page);
};
const fetchStatus = (page, url) => page.evaluate(async (u) => (await fetch(u)).status, url);
const save = async (page) => {
	await page.click('#entry-image button.primary');
	await page.waitForSelector('#entry-image .status:has-text("Image saved.")');
};
const setLayout = (page, id) => page.click(`#entry-image .layout:has(input[value="${id}"])`);

const gm = await newPage();
await signIn(gm, 'ines');

// start clean: remove pictures left from an earlier run
for (const id of ['nt-wren', 'nt-quay', 'nt-tide', 'nt-vault']) {
	await open(gm, `${c}/e/${id}/edit`);
	if (await gm.locator('#entry-image button:has-text("Remove image")').count()) {
		await gm.click('#entry-image button:has-text("Remove image")');
		await gm.waitForSelector('#entry-image .status:has-text("Image removed.")');
	}
}

// ---------- upload with preview ----------
await open(gm, `${c}/e/nt-wren/edit`);
await check('the editor has an Entry image section', async () => (await gm.locator('#entry-image h2:has-text("Entry image")').count()) === 1);
await gm.setInputFiles('#entry-image input[type=file]', img('fake.png'));
await gm.click('#entry-image button.primary');
await check('a file named .png that is not an image is refused by the server', async () => (await gm.locator('#entry-image [role=alert]').textContent({ timeout: 8000 })).includes('PNG, JPEG'));
await gm.setInputFiles('#entry-image input[type=file]', img('portrait.jpg'));
await check('the chosen image previews before saving', async () => (await gm.locator('#entry-image .preview img').getAttribute('src')).startsWith('blob:'));
await check('nothing is stored before Save', async () => (await gm.locator('#entry-image .chosen:has-text("not saved yet")').count()) === 1);
await gm.fill('#img-alt', 'Wren Achterberg in a green coat, goggles pushed up');
await gm.fill('#img-cap', 'Wren at the Saltworks, before the fire');
await gm.fill('#img-credit', 'Test Artist');
await gm.fill('#img-src', 'https://example.com/wren');
await shot(gm, '01-editor-preview', true);
await save(gm);

// ---------- the entry page: left infobox ----------
await open(gm, `${c}/e/nt-wren`);
await check('left: picture beside summary, facts and pinned properties', async () => (await gm.locator('.infobox.side-left .infobox-figure img').count()) === 1 && (await gm.locator('.infobox-info .summary').count()) === 1 && (await gm.locator('.infobox-info .pinned dt:has-text("Species")').count()) === 1 && (await gm.locator('.infobox-info dt:has-text("Role")').count()) === 1);
await check('pinned properties are not repeated in the side column', async () => (await gm.locator('.side .pinned').count()) === 0);
await check('the generated portrait is not shown as well', async () => (await gm.locator('.head .hero').count()) === 0);
await check('alt text, caption and artist link are shown', async () => (await gm.locator('.ef img').getAttribute('alt')).startsWith('Wren Achterberg in a green coat') && (await gm.locator('.ef .caption').textContent()).includes('before the fire') && (await gm.locator('.ef .credit a').getAttribute('href')) === 'https://example.com/wren');
const figSrc = await gm.locator('.ef img').getAttribute('src');
await check('the page loads a WebP copy sized for the layout, with a 2x copy', async () => /\?w=320$/.test(figSrc) && (await gm.locator('.ef img').getAttribute('srcset')).includes('?w=640 2x'));
await check('the copy really is WebP', async () => (await gm.evaluate(async (u) => (await fetch(u)).headers.get('content-type'), figSrc)) === 'image/webp');
await shot(gm, '02-desktop-left');

// lightbox
await gm.click('.ef .frame');
await check('clicking the picture opens a larger view of the original', async () => {
	await gm.waitForSelector('dialog.lightbox[open] img');
	return !(await gm.locator('dialog.lightbox img').getAttribute('src')).includes('?w=');
});
await gm.waitForTimeout(300);
await shot(gm, '03-desktop-lightbox');
await gm.keyboard.press('Escape');
await check('Escape closes it', async () => (await gm.locator('dialog.lightbox[open]').count()) === 0);

// ---------- right, square, cover, large ----------
await open(gm, `${c}/e/nt-wren/edit`);
await setLayout(gm, 'right');
await gm.selectOption('#entry-image select[name=size]', 'large');
await gm.selectOption('#entry-image select[name=aspect]', 'square');
await gm.selectOption('#entry-image select[name=radius]', 'round');
await save(gm);
await open(gm, `${c}/e/nt-wren`);
await check('right: the picture sits on the right', async () => {
	const fig = await gm.locator('.infobox-figure').boundingBox();
	const info = await gm.locator('.infobox-info').boundingBox();
	return fig.x > info.x;
});
await check('square shape crops to 1:1', async () => {
	const b = await gm.locator('.ef img').boundingBox();
	return Math.abs(b.width - b.height) < 2;
});
await shot(gm, '04-desktop-right-square');

// ---------- transparency: contain, no border ----------
await open(gm, `${c}/e/nt-wren/edit`);
await gm.setInputFiles('#entry-image input[type=file]', img('creature.png'));
await setLayout(gm, 'left');
await gm.selectOption('#entry-image select[name=size]', 'medium');
await gm.selectOption('#entry-image select[name=aspect]', 'original');
await gm.uncheck('#entry-image input[name=border]');
await gm.fill('#img-cap', '');
await save(gm);
await open(gm, `${c}/e/nt-wren`);
const pngSrc = await gm.locator('.ef img').getAttribute('src');
await check('replacing the image keeps the description', async () => (await gm.locator('.ef img').getAttribute('alt')).startsWith('Wren Achterberg in a green coat'));
await check('a transparent PNG stays transparent in its WebP copy', async () => {
	const bytes = Buffer.from(await gm.evaluate(async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), pngSrc));
	const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return info.channels === 4 && data[3] === 0;
});
await check('the original is served unchanged', async () => {
	const orig = pngSrc.split('?')[0];
	const n = await gm.evaluate(async (u) => (await (await fetch(u)).arrayBuffer()).byteLength, orig);
	return n === fs.statSync(img('creature.png')).size;
});
await check('an empty caption leaves no caption line', async () => (await gm.locator('.ef .caption').count()) === 0);
await shot(gm, '05-desktop-transparent');

// ---------- center, full, hidden ----------
await open(gm, `${c}/e/nt-wren/edit`);
await setLayout(gm, 'center');
await save(gm);
await open(gm, `${c}/e/nt-wren`);
await check('center: the picture is centered above the text', async () => {
	const b = await gm.locator('.wide-figure').boundingBox();
	const art = await gm.locator('article.entry').boundingBox();
	return (await gm.locator('.wide-figure.layout-center').count()) === 1 && Math.abs(b.x + b.width / 2 - (art.x + art.width / 2)) < 4 && (await gm.locator('.head .summary').count()) === 1;
});
await shot(gm, '06-desktop-center');

await open(gm, `${c}/e/nt-quay/edit`);
await gm.setInputFiles('#entry-image input[type=file]', img('harbor.jpg'));
await check('a place defaults to Full width', async () => (await gm.locator('#entry-image .layout.on input').getAttribute('value')) === 'full');
await gm.fill('#img-cap', 'The quay at dusk');
await save(gm);
await open(gm, `${c}/e/nt-quay`);
await check('full width: the picture spans the content area', async () => {
	const b = await gm.locator('.wide-figure.layout-full').boundingBox();
	const art = await gm.locator('article.entry').boundingBox();
	return b.width > art.width - 4;
});
await shot(gm, '07-desktop-full-width');

// choose an existing upload for another entry
await open(gm, `${c}/e/nt-tide/edit`);
await gm.click('#entry-image button:has-text("Choose an uploaded image")');
await check('the picker lists the campaign’s uploads as small copies', async () => (await gm.locator('#img-picker .tile').count()) >= 3 && (await gm.locator('#img-picker img').first().getAttribute('src')).includes('?w=96'));
await shot(gm, '08-editor-picker');
await gm.locator('#img-picker .tile:not(.on)').first().click();
await setLayout(gm, 'hidden');
await save(gm);
await open(gm, `${c}/e/nt-tide`);
await check('hidden: no picture on the page and no empty frame', async () => (await gm.locator('.ef, .infobox, .wide-figure').count()) === 0 && (await gm.locator('.head .hero img').count()) === 0);
await open(gm, `${c}/k/faction`);
await check('hidden pictures still appear as thumbnails in lists, as small copies', async () => {
	const srcs = await gm.locator('img[src*="/theme-assets/"]').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
	return srcs.length > 0 && srcs.every((s) => /\?w=\d+$/.test(s));
});

// search results use the thumbnail
await open(gm, `${c}`);
await gm.keyboard.press('Control+k');
await gm.waitForTimeout(300);
await gm.keyboard.type('Wren');
await gm.waitForTimeout(800);
await check('search results show the picture as a small copy', async () => (await gm.locator('[role=dialog] img[src*="/theme-assets/"], dialog img[src*="/theme-assets/"]').first().getAttribute('src')).includes('?w=96'));
await shot(gm, '09-desktop-search');
await gm.keyboard.press('Escape');

// ---------- the GM-only place ----------
await open(gm, `${c}/e/nt-vault/edit`);
await gm.setInputFiles('#entry-image input[type=file]', img('secret.png'));
await save(gm);
await open(gm, `${c}/e/nt-vault`);
const vaultSrc = await gm.locator('.ef img').getAttribute('src');

// ---------- player ----------
const player = await newPage();
await signIn(player, 'dana');
await open(player, `${c}/e/nt-wren`);
await check('players see the picture as set up', async () => (await player.locator('.ef img').count()) === 1);
await check('players get no Entry image editor', async () => (await fetchStatus(player, `${c}/e/nt-wren/edit`)) === 404);
await check('the picture (and its sized copy) of a GM-only entry is a 404 for players', async () => (await fetchStatus(player, vaultSrc)) === 404 && (await fetchStatus(player, vaultSrc.split('?')[0])) === 404);
await check('players cannot change pictures', async () => {
	const status = await player.evaluate(async (u) => {
		const body = new FormData();
		body.set('clear', '1');
		return (await fetch(u, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } })).status;
	}, `${c}/e/nt-wren/edit?/image`);
	return status === 404 || status >= 400;
});

// ---------- tablet and phone ----------
await open(gm, `${c}/e/nt-wren/edit`);
await setLayout(gm, 'left');
await gm.selectOption('#entry-image select[name=aspect]', 'portrait');
await gm.check('#entry-image input[name=border]');
await gm.fill('#img-cap', 'Wren at the Saltworks');
await gm.setInputFiles('#entry-image input[type=file]', img('portrait.jpg'));
await save(gm);
await open(gm, `${c}/e/nt-wren`);
await shot(gm, '10-desktop-left-portrait');
const tablet = await newPage(TABLET);
await signIn(tablet, 'dana');
await open(tablet, `${c}/e/nt-wren`);
await check('tablet: picture and details stay side by side', async () => {
	const fig = await tablet.locator('.infobox-figure').boundingBox();
	const info = await tablet.locator('.infobox-info').boundingBox();
	return info.x > fig.x + fig.width - 2;
});
await shot(tablet, '11-tablet-left');
const phone = await newPage(PHONE);
await signIn(phone, 'dana');
await open(phone, `${c}/e/nt-wren`);
await check('phone: the picture stacks above the details', async () => {
	const fig = await phone.locator('.infobox-figure').boundingBox();
	const info = await phone.locator('.infobox-info').boundingBox();
	return info.y >= fig.y + fig.height - 2;
});
await check('phone: nothing overflows sideways', async () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await shot(phone, '12-phone-left', true);
await open(phone, `${c}/e/nt-quay`);
await shot(phone, '13-phone-full-width');
const gmPhone = await newPage(PHONE);
await signIn(gmPhone, 'ines');
await open(gmPhone, `${c}/e/nt-wren/edit#entry-image`);
await gmPhone.locator('#entry-image').scrollIntoViewIfNeeded();
await shot(gmPhone, '14-phone-editor');

// ---------- remove ----------
await open(gm, `${c}/e/nt-quay/edit`);
await gm.click('#entry-image button:has-text("Remove image")');
await gm.waitForSelector('#entry-image .status:has-text("Image removed.")');
await open(gm, `${c}/e/nt-quay`);
await check('removing the picture brings back the generated art, with no empty frame', async () => (await gm.locator('.ef, .wide-figure, .infobox').count()) === 0);

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
