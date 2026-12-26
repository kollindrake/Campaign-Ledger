// End-to-end check of the rules library: a Game Master uploads PDF rulebooks
// (one large enough to go up in several pieces, one for Game Masters only),
// reads one in the PDF.js viewer (contents, page thumbnails, page box, zoom,
// search), edits and deletes; a player sees only shared rulebooks and gets a
// 404 for everything else, on desktop and on a phone. Then the page layouts
// (single page, two pages, two pages with cover) on PDFs made by
// scripts/rules-fixture.mjs.
// Usage: start the app on demo data where Game Master "ines" and player
// "dana" can sign in with RULES_PASSWORD, then
//   BASE_URL=http://localhost:5173 RULES_DIR=/path/to/pdfs RULES_PASSWORD=... node scripts/verify-rules.mjs
// RULES_DIR holds core.pdf (a rulebook with an outline that mentions
// "initiative"), gm.pdf and atlas.pdf (over 1 MB). Needs Playwright with
// Chromium. Writes screenshots to ./test-results/rules.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { rulebookPdf } from './rules-fixture.mjs';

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
const sidebarLook = () => gm.locator('.desktop-nav .sidebar').evaluate((el) => [el.offsetWidth, getComputedStyle(el).backgroundColor, getComputedStyle(el).borderRadius].join());
const sidebarBefore = await sidebarLook();
await gm.locator('.book h3 a', { hasText: 'Ironvale: Core Rules' }).click();
await gm.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
await gm.waitForFunction(() => !document.querySelector('.reader .overlay'));
await check('the reader shows the page count', async () => /of \d+/.test(await gm.locator('.page-box .of').innerText()));
await check('the reader’s styles leave the sidebar alone', async () => (await sidebarLook()) === sidebarBefore);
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
await phone.click('.reader .tool.view'); // zoom is behind View there
await phone.selectOption('#reader-zoom', 'page-width');
await phone.click('.reader .tool.view');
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

// ---------- Page layouts ----------
const book = await newPage({ viewport: { width: 1440, height: 900 } });
await signIn(book, 'ines');
const settle = (page) => page.waitForTimeout(700);
async function addFixture(pages, title) {
	await book.goto(rules);
	await ready(book);
	await book.click('button:has-text("Add rulebook")');
	await book.setInputFiles('.uploader input[type=file]', { name: `${pages}.pdf`, mimeType: 'application/pdf', buffer: rulebookPdf(pages, title) });
	await book.waitForSelector('button:has-text("Add to library"):not([disabled])', { timeout: 60000 });
	await book.click('button:has-text("Add to library")');
	await book.waitForSelector(`.book h3:has-text("${title}")`);
	return BASE + (await book.locator('.book h3 a', { hasText: title }).getAttribute('href'));
}
const evenBook = await addFixture(24, 'Layout Test Even');
const oddBook = await addFixture(23, 'Layout Test Odd');

const open = async (page, url) => {
	await page.goto(url);
	await page.waitForSelector('.pdfViewer .page canvas', { timeout: 20000 });
	await page.waitForFunction(() => !document.querySelector('.reader .overlay'));
	await settle(page);
};
/** Page boxes as they are on the screen, relative to the reader. */
const onScreen = (page) =>
	page.evaluate(() => {
		const view = document.querySelector('.pdf-container');
		const v = view.getBoundingClientRect();
		const pages = [...document.querySelectorAll('.pdfViewer .page')]
			.map((el) => {
				const b = el.getBoundingClientRect();
				const c = el.querySelector('canvas')?.getBoundingClientRect();
				return { n: Number(el.dataset.pageNumber), left: b.left - v.left, right: b.right - v.left, top: b.top - v.top, bottom: b.bottom - v.top, canvas: !!c && c.width > 50 && Math.abs(c.left - b.left) < 2 };
			})
			.filter((b) => b.bottom > 1 && b.top < v.height - 1 && b.right > 1 && b.left < v.width - 1);
		return { pages, width: view.clientWidth, height: view.clientHeight, sideways: view.scrollWidth > view.clientWidth };
	});
const boxPage = async (page) => Number(await page.inputValue('.page-box input'));
const goPage = async (page, n) => {
	await page.fill('.page-box input', String(n));
	await page.press('.page-box input', 'Enter');
	await settle(page);
};
const setLayout = async (page, v) => {
	await page.selectOption('#reader-layout', v);
	await settle(page);
};
/** The pages sharing a row with page `n`, which has to be on screen. */
const rowOf = (s, n) => {
	const at = s.pages.find((p) => p.n === n);
	return at ? s.pages.filter((p) => Math.abs(p.top - at.top) < 2).map((p) => p.n) : [];
};
/** Pages a and b are drawn side by side, centered, with a small gutter, inside the reader. */
const sideBySide = (s, a, b) => {
	const [l, r] = [a, b].map((n) => s.pages.find((p) => p.n === n));
	return (
		!!l && !!r && l.canvas && r.canvas && Math.abs(l.top - r.top) < 2 && r.left - l.right >= 2 && r.left - l.right <= 16 && l.left >= 0 && r.right <= s.width && Math.abs(l.left - (s.width - r.right)) < 3 && !s.sideways
	);
};
const alone = (s, n) => {
	const p = s.pages.find((q) => q.n === n);
	return !!p && rowOf(s, n).length === 1 && Math.abs(p.left - (s.width - p.right)) < 3;
};

await open(book, `${evenBook}?page=18`);
await check('a rulebook opens in the single-page layout', async () => (await book.inputValue('#reader-layout')) === 'single' && alone(await onScreen(book), 18));
await book.selectOption('#reader-zoom', '2');
await setLayout(book, 'cover');
await check('choosing two pages with cover shows 18 and 19 side by side', async () => sideBySide(await onScreen(book), 18, 19));
await check('choosing two pages replaces a fixed zoom with Page width', async () => (await book.inputValue('#reader-zoom')) === 'page-width');
await check('Page width fills the reader with the spread', async () => {
	const s = await onScreen(book);
	return s.pages.find((p) => p.n === 19).right - s.pages.find((p) => p.n === 18).left > s.width - 60;
});
await shot(book, '11-desktop-two-pages-cover');
await book.selectOption('#reader-zoom', 'page-fit');
await settle(book);
await check('Whole page fits the spread in the viewport', async () => {
	const s = await onScreen(book);
	return sideBySide(s, 18, 19) && s.pages.filter((p) => p.n === 18 || p.n === 19).every((p) => p.top >= -1 && p.bottom <= s.height + 1);
});
await shot(book, '12-desktop-two-pages-whole-page');
await goPage(book, 1);
await check('with cover, page 1 stands alone', async () => alone(await onScreen(book), 1));
await goPage(book, 2);
await check('with cover, pages 2 and 3 pair up', async () => sideBySide(await onScreen(book), 2, 3));
await goPage(book, 24);
await check('with cover, an unpaired last page stands alone', async () => alone(await onScreen(book), 24) && (await boxPage(book)) === 24);
await setLayout(book, 'spread');
await check('two pages: 23 and 24 pair up, still on page 24', async () => sideBySide(await onScreen(book), 23, 24) && (await boxPage(book)) === 24);
await goPage(book, 1);
await check('two pages: 1 and 2 pair up', async () => sideBySide(await onScreen(book), 1, 2));

// next and previous turn whole spreads
await book.click('button[aria-label="Next page"]');
await settle(book);
await check('Next turns to pages 3 and 4', async () => (await boxPage(book)) === 3 && sideBySide(await onScreen(book), 3, 4));
await book.locator('.pdf-container').focus();
await book.keyboard.press('n');
await settle(book);
await check('N turns to pages 5 and 6', async () => (await boxPage(book)) === 5);
await goPage(book, 6);
await book.locator('.pdf-container').focus();
await book.keyboard.press('p');
await settle(book);
await check('P turns back to pages 3 and 4 from the right page', async () => (await boxPage(book)) === 3);
await book.locator('.pdf-container').hover();
await book.mouse.wheel(0, 2500);
await settle(book);
await check('scrolling on moves the page box', async () => (await boxPage(book)) > 4);

// either page of a spread keeps its place
for (const n of [18, 19]) {
	await setLayout(book, 'cover');
	await open(book, `${evenBook}?page=${n}`);
	await check(`?page=${n} opens the spread 18–19 on page ${n}`, async () => (await boxPage(book)) === n && sideBySide(await onScreen(book), 18, 19));
	await setLayout(book, 'single');
	await check(`back to single page stays on page ${n}`, async () => {
		const p = (await onScreen(book)).pages.find((q) => q.n === n);
		return (await boxPage(book)) === n && !!p && Math.abs(p.top) < 20;
	});
	await setLayout(book, 'spread');
	await check(`page ${n} stays in view in the other pairing`, async () => (await boxPage(book)) === n && sideBySide(await onScreen(book), n % 2 ? n : n - 1, n % 2 ? n + 1 : n));
}

// Contents, full screen and the window size
await setLayout(book, 'cover');
await goPage(book, 19);
await book.selectOption('#reader-zoom', 'page-width');
await settle(book);
const wide = (await onScreen(book)).width;
await book.click('.reader-bar button:has-text("Contents")');
await settle(book);
await check('opening Contents fits the spread to the narrower reader', async () => {
	const s = await onScreen(book);
	return s.width < wide - 200 && sideBySide(s, 18, 19) && (await boxPage(book)) === 19;
});
await book.locator('.outline-link', { hasText: 'Section at page 11' }).click();
await settle(book);
await check('a contents link goes to the right page of its spread', async () => (await boxPage(book)) === 11 && rowOf(await onScreen(book), 11).join() === '10,11');
await book.click('.side-tabs [role=tab]:has-text("Pages")');
await book.locator('.thumb').nth(14).click();
await settle(book);
await check('a thumbnail goes to its page and is marked as current', async () => (await boxPage(book)) === 15 && rowOf(await onScreen(book), 15).join() === '14,15' && (await book.locator('.thumb.current').innerText()).trim() === '15');
await shot(book, '13-desktop-two-pages-contents');
await book.click('.reader-bar button:has-text("Contents")');
await settle(book);
await check('closing Contents fits the spread to the wider reader', async () => {
	const s = await onScreen(book);
	return s.width === wide && sideBySide(s, 14, 15) && s.pages.find((p) => p.n === 15).right - s.pages.find((p) => p.n === 14).left > wide - 60;
});
await book.click('.reader-bar button:has-text("Full screen")');
await settle(book);
await check('full screen fits the spread to the screen', async () => {
	const s = await onScreen(book);
	return s.width > wide + 100 && sideBySide(s, 14, 15) && s.pages.find((p) => p.n === 15).right - s.pages.find((p) => p.n === 14).left > s.width - 60;
});
await book.click('.reader-bar button:has-text("Exit")');
await settle(book);
await check('leaving full screen restores the fit and the page', async () => (await onScreen(book)).width === wide && sideBySide(await onScreen(book), 14, 15) && (await boxPage(book)) === 15);

// search and links inside the PDF
await book.keyboard.press('Control+f');
await book.fill('#reader-find', 'griffin');
await book.waitForSelector('.textLayer .highlight', { timeout: 15000 });
await settle(book);
await check('search lands on page 19 with the match highlighted on screen', async () => {
	const inside = await book.locator('.textLayer .highlight').first().evaluate((el) => {
		const b = el.getBoundingClientRect();
		const v = document.querySelector('.pdf-container').getBoundingClientRect();
		return b.width > 5 && b.top >= v.top && b.bottom <= v.bottom && b.left >= v.left && b.right <= v.right;
	});
	return inside && (await boxPage(book)) === 19 && rowOf(await onScreen(book), 19).join() === '18,19';
});
await shot(book, '14-desktop-two-pages-search');
await book.keyboard.press('Escape');
await goPage(book, 2);
await book.locator('.page[data-page-number="2"] .annotationLayer a').click();
await settle(book);
await check('a link inside the PDF goes to page 19, the right page', async () => (await boxPage(book)) === 19 && rowOf(await onScreen(book), 19).join() === '18,19');

// manual zoom pans sideways
await book.selectOption('#reader-zoom', '2');
await settle(book);
await check('a manual zoom keeps the layout and pans sideways', async () => {
	if ((await book.inputValue('#reader-layout')) !== 'cover' || !(await onScreen(book)).sideways) return false;
	return book.locator('.pdf-container').evaluate((el) => {
		el.scrollLeft = 0;
		const v = el.getBoundingClientRect().left;
		const left = document.querySelector('.page[data-page-number="18"]').getBoundingClientRect().left - v;
		el.scrollLeft = el.scrollWidth;
		const right = document.querySelector('.page[data-page-number="19"]').getBoundingClientRect().right - v;
		return left >= 0 && right <= el.clientWidth;
	});
});
await goPage(book, 18);
await book.click('button[aria-label="Next page"]');
await settle(book);
await check('zoomed in, Next goes to the right page of the spread first', async () => (await boxPage(book)) === 19);
await book.selectOption('#reader-zoom', 'page-width');
await goPage(book, 19);

// the preference: reopening, a phone-sized window and back
await open(book, evenBook);
await check('reopening keeps the layout, zoom and page', async () => (await book.inputValue('#reader-layout')) === 'cover' && (await book.inputValue('#reader-zoom')) === 'page-width' && (await boxPage(book)) === 19 && sideBySide(await onScreen(book), 18, 19));
await book.setViewportSize({ width: 390, height: 800 });
await settle(book);
await check('at phone width the pages go to a single column on the same page', async () => {
	const s = await onScreen(book);
	return alone(s, 19) && (await boxPage(book)) === 19 && !s.sideways && (await book.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1));
});
await shot(book, '15-phone-width-single-column');
await open(book, evenBook);
await check('reopening at phone width keeps the single column', async () => alone(await onScreen(book), 19));
await book.setViewportSize({ width: 1440, height: 900 });
await settle(book);
await check('back at desktop width the chosen spread returns', async () => sideBySide(await onScreen(book), 18, 19) && (await boxPage(book)) === 19 && (await book.inputValue('#reader-layout')) === 'cover');

// the layout belongs to one book, and older preferences still load
await open(book, oddBook);
await check('another rulebook keeps its own layout', async () => (await book.inputValue('#reader-layout')) === 'single');
await setLayout(book, 'spread');
await goPage(book, 23);
await check('two pages: an unpaired last page stands alone', async () => alone(await onScreen(book), 23) && (await boxPage(book)) === 23);
await book.goto(rules);
await book.evaluate((key) => localStorage.setItem(key, JSON.stringify({ page: 7, scale: 'page-fit' })), `ledger-rules:${oddBook.split('/').pop()}`);
await open(book, oddBook);
await check('a preference saved before layouts existed still loads', async () => (await boxPage(book)) === 7 && (await book.inputValue('#reader-zoom')) === 'page-fit' && (await book.inputValue('#reader-layout')) === 'single');

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
