// End-to-end check of images on entries: a character and a place get a picture
// (shown on the page and in link thumbnails), a GM adds pictures to the text
// with the Picture button (framed beside the text, edited, removed), by
// pasting and in a GM secret, and on the New entry form; players see the images of entries they
// can read but get a 404 for images in GM secrets and GM-only entries.
// Usage: start the app on demo data for The Ninefold Tide where Game Master
// "ines" and player "dana" can sign in with ENTRY_PASSWORD, e.g.
//   LEDGER_DATA=/tmp/ei/ledger.json LEDGER_CAMPAIGN=ninefold-tide npm run dev
// then
//   BASE_URL=http://localhost:5173 ENTRY_PASSWORD=... IMAGES=/dir/with/test/images node scripts/verify-entry-images.mjs
// IMAGES holds portrait.jpg, harbor.jpg, map-sketch.png and secret.png.
// Needs Playwright with Chromium. Writes screenshots to ./test-results/entry-images.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const PASSWORD = process.env.ENTRY_PASSWORD;
const IMAGES = process.env.IMAGES;
const SLUG = process.env.ENTRY_CAMPAIGN ?? 'ninefold-tide';
const OUT = 'test-results/entry-images';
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
const DESKTOP = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const newPage = async (opts = DESKTOP) => {
	const ctx = await browser.newContext(opts);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	page.on('dialog', (d) => d.accept());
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
const srcOf = (page, sel) => page.locator(sel).first().getAttribute('src');

// ---------- GM: pictures ----------
const gm = await newPage();
await signIn(gm, 'ines');
await open(gm, `${c}/e/nt-wren`);
await check('the entry page has no picture buttons; the edit page does', async () => (await gm.locator('.tools').getByText(/picture/i).count()) === 0 && (await gm.locator('.tools a[href$="/edit"]').count()) === 1);
// entry pictures are set on the edit page (verify-entry-figures.mjs covers its form)
const setPicture = async (id, multipart) => {
	const r = await gm.request.post(`${c}/e/${id}/edit?/image`, { multipart, headers: { origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' } });
	if (!(await r.text()).includes('"type":"success"')) throw new Error(`picture for ${id} was refused`);
	await open(gm, `${c}/e/${id}`);
};
const upload = (f) => ({ file: { name: f, mimeType: f.endsWith('.png') ? 'image/png' : 'image/jpeg', buffer: fs.readFileSync(img(f)) } });
await setPicture('nt-wren', upload('portrait.jpg'));
await check('the picture replaces the generated portrait', async () => (await srcOf(gm, '.ef img')).includes('/theme-assets/'));
const wrenPicture = await srcOf(gm, '.ef img');

// ---------- GM: images in the text ----------
await gm.click('.mode button:has-text("Edit")');
await gm.waitForSelector('#entry-md');
const text = gm.locator('#entry-md');
const dialog = gm.locator('dialog[open]');
const pictureButton = gm.locator('.md-editor').getByRole('button', { name: 'Picture', exact: true });
const addPicture = async (page, file, { caption = '', position } = {}) => {
	const d = page.locator('dialog[open]');
	await page.locator('.md-editor').getByRole('button', { name: 'Picture', exact: true }).click();
	await d.locator('input[type=file]').setInputFiles(img(file));
	await d.locator('.preview img').waitFor();
	if (caption) await d.getByLabel('Caption').fill(caption);
	if (position) await d.getByLabel('Position').selectOption(position);
	return d;
};
const original = await text.inputValue();
await text.evaluate((ta) => ta.setSelectionRange(5, 5));
await check('the Picture button opens a form with a preview, on the right by default', async () => {
	const d = await addPicture(gm, 'map-sketch.png', { caption: 'A sketch of the harbor' });
	await gm.waitForTimeout(200);
	await shot(gm, '2a-desktop-picture-form');
	return (await d.getByLabel('Position').inputValue()) === 'right' && (await d.locator('.preview .rt-img.align-right figcaption').innerText()) === 'A sketch of the harbor';
});
await check('adding it puts one line above the paragraph the cursor is in', async () => {
	await dialog.getByRole('button', { name: 'Add to the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	return /^!\[A sketch of the harbor\]\([a-f0-9]+\.(png|webp) "A sketch of the harbor"\)\{right\}\n\n/.test(v) && v.endsWith(original);
});
await check('Ctrl+Z takes it out again and Ctrl+Y brings it back', async () => {
	const v = await text.inputValue();
	await text.focus();
	await gm.keyboard.press('Control+z');
	const undone = await text.inputValue();
	await gm.keyboard.press('Control+y');
	return undone === original && (await text.inputValue()) === v;
});
await check('with the cursor on its line the button edits it', async () => {
	await text.evaluate((ta) => ta.setSelectionRange(3, 3));
	await pictureButton.click();
	const was = await dialog.getByLabel('Caption').inputValue();
	await dialog.getByLabel('Position').selectOption('left');
	await dialog.getByRole('button', { name: 'Update the text' }).click();
	await dialog.waitFor({ state: 'detached' });
	const v = await text.inputValue();
	return was === 'A sketch of the harbor' && v.split('\n')[0].endsWith('{left}') && v.endsWith(original);
});
await check('… and removes it', async () => {
	await text.evaluate((ta) => ta.setSelectionRange(3, 3));
	await pictureButton.click();
	await dialog.getByRole('button', { name: 'Remove' }).click();
	await dialog.waitFor({ state: 'detached' });
	return (await text.inputValue()) === original;
});
await text.evaluate((ta) => ta.setSelectionRange(5, 5));
await addPicture(gm, 'map-sketch.png', { caption: 'A sketch of the harbor' });
await dialog.getByRole('button', { name: 'Add to the text' }).click();
await dialog.waitFor({ state: 'detached' });
// paste an image (as a file on the clipboard)
const secretBytes = fs.readFileSync(img('secret.png')).toString('base64');
await gm.locator('#entry-md').evaluate((ta) => ta.setSelectionRange(ta.value.length, ta.value.length));
await gm.locator('#entry-md').evaluate(async (ta, b64) => {
	const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
	const dt = new DataTransfer();
	dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
	ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, secretBytes);
await gm.waitForFunction(() => (document.querySelector('#entry-md')?.value.match(/!\[/g) ?? []).length >= 2);
await check('pasting an image uploads it as “Image”', async () => /!\[Image\]\([a-f0-9]+\.(png|webp) ""\)\s*$/.test(await gm.inputValue('#entry-md')));
// put the pasted image in a GM secret
await gm.locator('#entry-md').evaluate((ta) => {
	ta.value = ta.value.replace(/(!\[Image\]\([^)]+\))\s*$/, ':::secret\n$1\n:::\n');
	ta.dispatchEvent(new Event('input', { bubbles: true }));
});
await gm.click('.md-views button:has-text("Split")');
await gm.waitForSelector('.md-preview img');
await shot(gm, '2-desktop-editor-images');
await gm.click('.text-actions button:has-text("Save and read")');
await gm.waitForSelector('.lore.body .rt-img img');
const textImages = await gm.locator('.lore.body .rt-img img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
await check('the GM reads both images, the secret one included', async () => textImages.length === 2);
const [openImage, secretImage] = textImages;
await check('the text runs beside the framed picture, its caption underneath', async () => {
	const f = await gm.locator('.lore.body .rt-img.align-right').first().boundingBox();
	const cap = await gm.locator('.lore.body .rt-img.align-right figcaption').first().boundingBox();
	const p = await gm.locator('.lore.body .rt-p').first().evaluate((el) => {
		const range = document.createRange();
		range.selectNodeContents(el);
		const b = range.getClientRects()[0];
		return { y: b.y + scrollY, right: b.right };
	});
	const top = await gm.evaluate(() => scrollY);
	return Math.abs(p.y - (f.y + top)) < 40 && p.right <= f.x + 1 && f.width < 260 && cap.y > f.y + 40;
});
await gm.locator('.lore.body .rt-img').first().scrollIntoViewIfNeeded();
await gm.evaluate(() => window.scrollTo(0, 0));
await shot(gm, '1-desktop-character-picture', true);

// a place: wide picture
await open(gm, `${c}/e/nt-quay`);
await setPicture('nt-quay', upload('harbor.jpg'));
await check('a place shows its picture as a wide banner', async () => (await gm.locator('.wide-figure.layout-full img').count()) === 1);
await shot(gm, '3-desktop-place-picture');

// a GM-only place gets a picture players must never load
await open(gm, `${c}/e/nt-vault`);
await setPicture('nt-vault', upload('secret.png'));
const vaultPicture = await srcOf(gm, '.ef img');

// links to Wren show the picture as a thumbnail
await open(gm, `${c}/k/character`);
await check('lists and links use the picture as a thumbnail', async () => (await gm.locator(`img[src^="${wrenPicture.split('?')[0]}"]`).count()) >= 1);
await shot(gm, '4-desktop-character-list');

// New entry form has the Image button too
await open(gm, `${c}/new?kind=character`);
await check('the New entry form offers image uploads', async () => (await gm.locator('.md-editor').getByRole('button', { name: 'Picture', exact: true }).count()) === 1);
await gm.fill('#ef-name', 'Harbor pilot');
await addPicture(gm, 'harbor.jpg', { position: 'wide' });
await dialog.getByRole('button', { name: 'Add to the text' }).click();
await dialog.waitFor({ state: 'detached' });
await Promise.all([gm.waitForURL('**/e/**'), gm.click('form.entry-form button.primary:has-text("Create")')]);
await ready(gm);
await check('… and the new entry is created with its image', async () => (await gm.locator('.lore.body .rt-img img').count()) === 1);

// remove a picture
await open(gm, `${c}/e/nt-quay`);
await setPicture('nt-quay', { clear: '1' });
await check('removing the picture brings back the generated art', async () => (await gm.locator('.ef img').count()) === 0);
await setPicture('nt-quay', upload('harbor.jpg'));

// ---------- Player ----------
const player = await newPage();
await signIn(player, 'dana');
await open(player, `${c}/e/nt-wren`);
await check('players see the picture', async () => (await srcOf(player, '.ef img')) === wrenPicture);
await check('players get no picture controls', async () => (await player.locator('.mode, .tools a[href$="/edit"]').count()) === 0);
await check('players see shared images in the text, not secret ones', async () => (await player.locator('.lore.body .rt-img img').count()) === 1);
const status = async (u) => (await player.request.get(new URL(u, BASE).href)).status();
await check('a shared image loads for players', async () => (await status(openImage)) === 200);
await check('an image inside a GM secret is a 404 for players', async () => (await status(secretImage)) === 404);
await check('the picture of a GM-only entry is a 404 for players', async () => (await status(vaultPicture)) === 404);
await check('pictures can only be set by the GM', async () => {
	const r = await player.request.post(`${c}/e/nt-wren/edit?/image`, { multipart: { clear: '1' }, headers: { 'x-sveltekit-action': 'true', origin: BASE } });
	const body = await r.text();
	return !body.includes('"type":"success"');
});

// ---------- Phone ----------
const phone = await newPage(PHONE);
await phone.context().addCookies(await gm.context().cookies());
await open(phone, `${c}/e/nt-wren`);
await shot(phone, '5-phone-character-picture', true);
await check('on a phone a framed picture takes the full width and nothing scrolls sideways', async () => {
	const f = await phone.locator('.lore.body .rt-img.align-right').first().boundingBox();
	return f.width > 300 && (await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0;
});
await open(phone, `${c}/e/nt-quay`);
await shot(phone, '6-phone-place-picture');
await open(phone, `${c}/e/nt-wren?mode=edit`);
await phone.waitForSelector('#entry-md');
await shot(phone, '7-phone-editor');
await addPicture(phone, 'harbor.jpg', { caption: 'The harbor at dusk' });
await shot(phone, '8-phone-picture-form');

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
