// End-to-end check of the rules library: a Game Master uploads PDF rulebooks
// (one large enough to go up in several pieces, one for Game Masters only),
// reads one in the PDF.js viewer (contents, page thumbnails, page box, zoom,
// search), edits and deletes; a player sees only shared rulebooks and gets a
// 404 for everything else, on desktop and on a phone.
// Usage: start the app on demo data where Game Master "ines" and player
// "dana" can sign in with RULES_PASSWORD, then
//   BASE_URL=http://localhost:5173 RULES_DIR=/path/to/pdfs RULES_PASSWORD=... node scripts/verify-rules.mjs
// RULES_DIR holds core.pdf (a rulebook with an outline that mentions
// "initiative"), gm.pdf and atlas.pdf (over 1 MB). Needs Playwright with
// Chromium. Writes screenshots to ./test-results/rules.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const DIR = process.env.RULES_DIR;
const PASSWORD = process.env.RULES_PASSWORD;
const SLUG = process.env.RULES_CAMPAIGN ?? 'ninefold-tide';
const OUT = process.env.RULES_OUT ?? 'test-results/rules';
if (!DIR || !PASSWORD) throw new Error('Set RULES_DIR and RULES_PASSWORD.');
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
const newPage = async (opts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }) => {
	const ctx = await browser.newContext(opts);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const signIn = async (page, login) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', PASSWORD);
	await Promise.all([
		page.waitForURL((u) => !u.pathname.startsWith('/login'), {
			timeout: 15000
		}),
		page.click('button.primary')
	]);
};
const rules = `${BASE}/c/${SLUG}/rules`;

async function upload(page, file, { title, shelf, gmOnly = false, description = '' }) {
	await page.click('button:has-text("Add rulebook"), button:has-text("Upload a PDF")');
	await page.setInputFiles('.uploader input[type=file]', path.join(DIR, file));
	await page.waitForSelector('button:has-text("Add to library"):not([disabled])', { timeout: 60000 });
	if (title) await page.fill('#new-rule-title', title);
	if (shelf) await page.fill('#new-rule-shelf', shelf);
	if (description) await page.fill('#new-rule-description', description);
	if (gmOnly) await page.check('.uploader input[name=visibility][value=gm]');
}

// ---------- Game Master ----------
const gm = await newPage();
await signIn(gm, 'ines');
await gm.goto(rules);
await ready(gm);
await check('the sidebar has a Rules link for the GM', async () => (await gm.locator('.desktop-nav a[href$="/rules"]').count()) === 1);
await check('an empty library invites the GM to upload', async () => (await gm.getByText('No rulebooks yet').count()) === 1);

await upload(gm, 'core.pdf', {
	shelf: 'Core rules',
	description: 'Everything you need to play: dice, heroes, combat, travel and magic.'
});
await check('the title comes from the PDF’s metadata', async () => (await gm.inputValue('#new-rule-title')) === 'Ironvale: Core Rules');
await check('the page count is read in the browser', async () => (await gm.locator('.file-line').innerText()).includes('pages'));
await check('a picture of the first page is drawn', async () => (await gm.locator('.uploader .preview img').count()) === 1);
await shot(gm, '02-desktop-upload');
await gm.click('button:has-text("Add to library")');
await gm.waitForSelector('.book h3:has-text("Ironvale: Core Rules")');
await check('the new card shows its cover', async () => (await gm.locator('.book .cover img').first().getAttribute('src'))?.includes('/rules/file/'));

let pieces = 0;
gm.on('request', (r) => r.url().endsWith('/rules/upload') && pieces++);
await upload(gm, 'atlas.pdf', {
	title: 'Frontier Atlas',
	shelf: 'Supplements'
});
await gm.click('button:has-text("Add to library")');
await gm.waitForSelector('.book h3:has-text("Frontier Atlas")');
await check(`a 3 MB PDF goes up in several pieces (${pieces})`, async () => pieces >= 3);

await upload(gm, 'gm.pdf', {
	title: 'Warden Guide',
	shelf: 'Core rules',
	gmOnly: true,
	description: 'Running the table, threats and factions.'
});
await gm.click('button:has-text("Add to library")');
await gm.waitForSelector('.book h3:has-text("Warden Guide")');
await check('GM-only rulebooks are marked', async () => (await gm.locator('.book', { hasText: 'Warden Guide' }).locator('.chip.gm').count()) === 1);
await check('shelves group the library', async () => (await gm.locator('.shelf h2').allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '')).join('|') === 'Core rules|Supplements');
await shot(gm, '01-desktop-library-gm');

// editing
await gm.locator('.book', { hasText: 'Frontier Atlas' }).locator('button:has-text("Edit")').click();
await gm.fill('.book form.edit input[name=title]', 'Frontier Atlas of Ironvale');
await gm.click('.book form.edit button:has-text("Save")');
await check('a rulebook can be renamed', async () => !!(await gm.waitForSelector('.book h3:has-text("Frontier Atlas of Ironvale")', { timeout: 5000 })));

// the reader
await gm.locator('.book h3 a', { hasText: 'Ironvale: Core Rules' }).click();
await gm.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
await gm.waitForFunction(() => !document.querySelector('.reader .overlay'));
await check('the reader shows the page count', async () => /of \d+/.test(await gm.locator('.page-box .of').innerText()));
const total = Number((await gm.locator('.page-box .of').innerText()).replace(/\D/g, ''));
await gm.click('button[title="Contents and pages"]');
await check('the contents list the chapters', async () => (await gm.locator('.outline-link', { hasText: 'Chapter 3: Combat' }).count()) === 1);
await gm.locator('.outline-link', { hasText: 'Chapter 3: Combat' }).click();
await gm.waitForTimeout(600);
await check('a chapter link jumps to its page', async () => Number(await gm.inputValue('.page-box input')) > 1);
await gm.locator('.outline-row', { hasText: 'Chapter 3: Combat' }).locator('.twisty').click();
await check('sections fold open under a chapter', async () => (await gm.locator('.outline-link', { hasText: 'Stamina and Wounds' }).count()) === 1);
await shot(gm, '03-desktop-reader-contents');

await gm.fill('.page-box input', String(total));
await gm.press('.page-box input', 'Enter');
await gm.waitForTimeout(400);
await check('the page box jumps to the last page', async () => Number(await gm.inputValue('.page-box input')) === total);
await gm.keyboard.press('Control+f');
await check('Ctrl F opens search', async () => (await gm.locator('#reader-find').evaluate((el) => el === document.activeElement)) === true);
await gm.fill('#reader-find', 'initiative');
await gm.waitForFunction(() => /of \d+/.test(document.querySelector('.find-count')?.textContent ?? ''), null, { timeout: 15000 });
await check('search counts matches', async () => /\d+ of \d+/.test(await gm.locator('.find-count').innerText()));
await gm.press('#reader-find', 'Enter');
await gm.waitForTimeout(500);
await check('matches are highlighted on the page', async () => (await gm.locator('.textLayer .highlight').count()) > 0);
await gm.click('.side-tabs [role=tab]:has-text("Pages")');
await gm.waitForTimeout(800);
await check('page thumbnails are drawn', async () => (await gm.locator('.thumb canvas.drawn').count()) > 0);
await shot(gm, '04-desktop-reader-search');
const before = await gm.locator('#reader-zoom').evaluate((s) => s.value);
await gm.click('button[aria-label="Zoom in"]');
await gm.waitForTimeout(300);
await check('zoom in changes the scale', async () => (await gm.locator('#reader-zoom').evaluate((s) => s.value)) !== before);
await gm.selectOption('#reader-zoom', 'page-fit');
await gm.keyboard.press('Escape');
await check('Escape closes search', async () => (await gm.locator('#reader-find').count()) === 0);

// the reader remembers where you were
await gm.reload();
await ready(gm);
await gm.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
await gm.waitForTimeout(500);
await check('reopening a rulebook returns to the last page read', async () => Number(await gm.inputValue('.page-box input')) === total);

await gm.goto(rules);
await ready(gm);
const secretHref = await gm.locator('.book', { hasText: 'Warden Guide' }).locator('h3 a').getAttribute('href');
const secretFile = await gm.locator('.book', { hasText: 'Warden Guide' }).locator('.cover img').getAttribute('src');
const coreHref = await gm.locator('.book', { hasText: 'Ironvale: Core Rules' }).locator('h3 a').getAttribute('href');

// byte ranges
await check('the PDF answers byte-range requests', async () => {
	const res = await gm.evaluate(async (href) => {
		const html = await (await fetch(href)).text();
		const m = /\/c\/[^"/]+\/rules\/file\/[a-f0-9]{32}\.pdf/.exec(html);
		if (!m) return 'no file url';
		const r = await fetch(m[0], { headers: { range: 'bytes=0-7' } });
		return `${r.status} ${await r.text()}`;
	}, `${BASE}${coreHref}/__data.json`);
	return res.startsWith('206 %PDF-');
});

// deleting (a throwaway copy)
await upload(gm, 'gm.pdf', { title: 'Scratch copy' });
await gm.click('button:has-text("Add to library")');
await gm.waitForSelector('.book h3:has-text("Scratch copy")');
await gm.locator('.book', { hasText: 'Scratch copy' }).locator('button:has-text("Delete")').click();
await gm.locator('.book', { hasText: 'Scratch copy' }).locator('button:has-text("Delete for good")').click();
await check('a rulebook can be deleted', async () => {
	await gm.waitForSelector('.book h3:has-text("Scratch copy")', {
		state: 'detached',
		timeout: 5000
	});
	return true;
});
await check('the shared file stays for the rulebook that still uses it', async () => (await gm.request.get(`${BASE}${secretFile}`)).status() === 200);

// ---------- Player ----------
const pl = await newPage();
await signIn(pl, 'dana');
await pl.goto(rules);
await ready(pl);
await check('the player has a Rules link', async () => (await pl.locator('.desktop-nav a[href$="/rules"]').count()) === 1);
await check('the player sees only shared rulebooks', async () => {
	const titles = await pl.locator('.book h3').allInnerTexts();
	return titles.length === 2 && !titles.some((t) => t.includes('Warden'));
});
await check('the player has no upload or edit controls', async () => (await pl.locator('button:has-text("Add rulebook"), .book-actions').count()) === 0);
await shot(pl, '05-desktop-library-player');
await check('a GM-only rulebook is a 404 for the player', async () => (await pl.goto(`${BASE}${secretHref}`)).status() === 404);
await check('a GM-only cover is a 404 for the player', async () => (await pl.request.get(`${BASE}${secretFile}`)).status() === 404);
await check('players cannot upload', async () => {
	const r = await pl.request.post(`${BASE}/c/${SLUG}/rules/upload`, {
		headers: {
			'content-type': 'application/octet-stream',
			'x-upload-id': 'aaaaaaaaaaaaaaaaaaaa',
			'x-upload-offset': '0',
			'x-upload-total': '8'
		},
		data: Buffer.from('%PDF-1.7')
	});
	return r.status() === 404;
});
await check('players cannot delete', async () => {
	const r = await pl.request.post(`${rules}?/delete`, {
		form: { id: secretHref.split('/').pop() },
		headers: { origin: BASE }
	});
	return r.status() === 404 || (await r.text()).includes('"status":404');
});
await pl.goto(`${BASE}${coreHref}?page=3`);
await pl.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
await pl.waitForTimeout(500);
await check('?page= opens at that page', async () => Number(await pl.inputValue('.page-box input')) === 3);

// ---------- Phone ----------
const phone = await newPage({ ...devices['iPhone 13'] });
await signIn(phone, 'dana');
await phone.goto(rules);
await ready(phone);
await shot(phone, '06-phone-library');
await phone.locator('.book h3 a', { hasText: 'Ironvale: Core Rules' }).click();
await phone.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
await phone.waitForFunction(() => !document.querySelector('.reader .overlay'));
await phone.selectOption('#reader-zoom', 'page-width');
await phone.fill('.page-box input', '2');
await phone.press('.page-box input', 'Enter');
await phone.waitForTimeout(800);
await check('on a phone the page fills the width', async () => {
	const w = await phone
		.locator('.pdfViewer .page')
		.first()
		.evaluate((p) => p.getBoundingClientRect().width);
	return w > 300;
});
await check('on a phone the reader does not scroll sideways', async () => (await phone.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1)) === true);
await shot(phone, '07-phone-reader');
await phone.click('button[title="Contents and pages"]');
await phone.waitForSelector('.outline-link');
await shot(phone, '08-phone-contents');
await phone.locator('.outline-link', { hasText: 'Chapter 5: Magic' }).click();
await phone.waitForTimeout(600);
await check('on a phone, picking a chapter closes the contents', async () => (await phone.locator('aside.side').count()) === 0);
await phone.click('.reader-bar button[title^="Search (Ctrl F"]');
await phone.fill('#reader-find', 'rations');
await phone.waitForFunction(() => /of \d+/.test(document.querySelector('.find-count')?.textContent ?? ''), null, { timeout: 15000 });
await phone.press('#reader-find', 'Enter');
await phone.waitForTimeout(600);
await shot(phone, '09-phone-search');

// GM on a phone: the upload form
const gmPhone = await newPage({ ...devices['iPhone 13'] });
await signIn(gmPhone, 'ines');
await gmPhone.goto(rules);
await ready(gmPhone);
await gmPhone.click('button:has-text("Add rulebook")');
await gmPhone.setInputFiles('.uploader input[type=file]', path.join(DIR, 'core.pdf'));
await gmPhone.waitForSelector('button:has-text("Add to library"):not([disabled])', { timeout: 60000 });
await shot(gmPhone, '10-phone-gm-upload');

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
