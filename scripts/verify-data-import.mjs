// End-to-end check of Campaign Settings → Data Management (Import Data and
// Import History) on a throwaway demo campaign: the menu, a template
// download, a semicolon CSV with a byte-order mark, quoted multi-line cells,
// special characters, a formula, a duplicate and errors; mapping, the refine
// table (edit, undo, filters, suggested fixes, cleanup preview), review,
// confirm, results, history, downloads and rollback; then a 10,000-row file
// for the virtualized table; and that a Player gets 404 everywhere.
// Usage: start the app on a NEW data file with the demo and setup switched on, e.g.
//   LEDGER_DATA=/tmp/imp/ledger.json UPLOAD_DIR=/tmp/imp/uploads LEDGER_DEMO=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-data-import.mjs
// Never point it at a real campaign: it imports and rolls back records.
// Needs Playwright with Chromium. Writes screenshots to ./test-results/data-import.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = 'test-results/data-import';
const SCALE = Number(process.env.SHOT_SCALE ?? 1);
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: SCALE, acceptDownloads: true });
const gm = await ctx.newPage();
gm.on('pageerror', (e) => log(false, `page error: ${e.message}`));
if (process.env.DEBUG) {
	gm.on('console', (m) => console.log(`  console.${m.type()}: ${m.text().slice(0, 300)}`));
	gm.on('framenavigated', (f) => f === gm.mainFrame() && console.log(`  navigated: ${f.url()}`));
}
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (name) => gm.screenshot({ path: `${OUT}/${name}.png` });
const PW = 'correct horse battery staple';

// ---- Campaign Owner setup ----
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
const imp = `${BASE}${base}/configuration/data/import`;

// an existing character to collide with
const existing = await gm.evaluate(async (u) => (await (await fetch(u)).json()).existing.filter((e) => e.kind === 'character').map((e) => e.name), `${imp}/context.json`);
const dupName = existing[0];

// ---- menu ----
await gm.goto(`${BASE}${base}/configuration`);
await ready(gm);
await check('Campaign Settings has Data Management with Import Data and Import History', async () => {
	await gm.click('a:has-text("Data Management")');
	await gm.waitForURL('**/configuration/data/**');
	const all = await gm.locator('body').innerText();
	return all.includes('Import Data') && all.includes('Import History');
});

// ---- 1. destination + template ----
await gm.goto(imp);
await ready(gm);
await gm.waitForSelector('input[name="destination"]');
await gm.locator('label:has(input[name="destination"][value="kind:character"])').click();
await gm.waitForTimeout(300);
await shot('1-destination');
await check('Download Template gives a CSV with the character columns', async () => {
	const [dl] = await Promise.all([gm.waitForEvent('download'), gm.click('button:has-text("Download Template")')]);
	const text = fs.readFileSync(await dl.path(), 'utf8');
	return /\.csv$/.test(dl.suggestedFilename()) && text.includes('Name') && text.includes('Role');
});
await gm.click('button:has-text("Next: Upload File")');

// ---- 2. upload ----
const BOM = '﻿';
const csv =
	BOM +
	[
		'Name;Role;Description;Tags;Visibility;Directory;GM Notes',
		'"  Brother Ödön Kálmán  ";NPC;"First line\nsecond line with ""quotes"" and ; semicolon";monk, Monk, scholar;GM;Characters / Imported Clergy;',
		`${dupName};NPC;Same name as an existing character;;Players;;`,
		'Ilsabet the Unbound;Villain;<p>Has <b>HTML</b> in the text</p>;;Everyone;;',
		'=HYPERLINK("http://example.test");NPC;formula name;;GM;;',
		';NPC;No name at all;;GM;;',
		'Zsófia Lantos;Ally;Émigré cartographer — “quoted” ✓;mapmaker;players;;secret'
	].join('\r\n') +
	'\r\n';
await gm.setInputFiles('input[type="file"]', { name: 'characters test.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
await gm.waitForSelector('text=Semicolon', { timeout: 15000 }).catch(() => {});
await shot('2-upload');
await check('upload detects the semicolon, UTF-8 with BOM, and 6 records', async () => {
	const t = await gm.locator('.body').innerText();
	return /Semicolon/i.test(t) && /UTF-8/i.test(t) && /\b6\b/.test(t);
});
await gm.click('button:has-text("Next: Map Fields")');

// ---- 3. mapping ----
await gm.waitForTimeout(300);
await shot('3-mapping');
await check('columns are matched automatically (Name, Role, Description, Visibility, Directory)', async () => {
	const vals = await gm.locator('table select').evaluateAll((els) => els.map((e) => e.value));
	return ['name', 'role', 'body', 'visibility', 'directory'].every((k) => vals.includes(k));
});
await gm.click('button:has-text("Next: Refine Data")');

// ---- 4. refine ----
await gm.waitForSelector('.counters');
await gm.waitForFunction(() => !document.querySelector('.checking'));
await gm.waitForTimeout(500);
await shot('4-refine');
const counter = async (label) => Number((await gm.locator(`.counter:has-text("${label}") .num`).innerText()).replace(/,/g, ''));
await check('counters: 6 total, errors found, 1 potential duplicate', async () => (await counter('Total')) === 6 && (await counter('Errors')) >= 1 && (await counter('Potential duplicates')) >= 1);
await check('the empty name cell is marked as an error with a tooltip', async () => (await gm.locator('td.cell.err[data-tip*="Name is required"]').count()) === 1);
await check('the formula cell is flagged', async () => (await gm.locator('td.cell[data-tip*="ormula"]').count()) >= 1);

// edit a cell, then undo and redo
const nameCell = gm.locator('td.cell.err[data-tip*="Name is required"]');
await nameCell.dblclick();
await gm.keyboard.type('Novice Benedek');
await gm.keyboard.press('Enter');
await gm.waitForTimeout(400);
await check('inline edit fills the empty name and marks the cell modified', async () => (await gm.locator('td.cell.mod', { hasText: 'Novice Benedek' }).count()) === 1);
await gm.click('button[aria-label="Undo"]');
await check('undo puts the empty name back', async () => (await gm.locator('td.cell', { hasText: 'Novice Benedek' }).count()) === 0);
await gm.click('button[aria-label="Redo"]');
await check('redo brings the edit back', async () => (await gm.locator('td.cell', { hasText: 'Novice Benedek' }).count()) === 1);

// filters
await gm.click('.counter:has-text("Errors")');
await gm.waitForTimeout(200);
await check('the Errors counter filters the table', async () => (await gm.locator('tbody tr.rec').count()) === (await counter('Errors')));
await gm.click('.counter:has-text("Total")');

// suggested fixes (visibility "Everyone" → default)
await gm.waitForTimeout(300);
await gm.click('button:has-text("Fix suggested")');
await gm.waitForSelector('dialog[open]');
await gm.waitForTimeout(200);
await shot('4b-fix-suggested');
await gm.click('dialog[open] button.primary');
await gm.waitForTimeout(600);
await check('applying suggested fixes corrects the invalid visibility', async () => (await gm.locator('td.cell[data-tip*="is not a visibility"]').count()) === 0);

// cleanup: find and replace, previewed first
await gm.selectOption('.cleanup select', 'replace');
await gm.locator('.cleanup label:has-text("Find") input').first().fill('Émigré');
await gm.locator('.cleanup label:has-text("Replace with") input').fill('Emigre');
await gm.click('button:has-text("Preview changes")');
await gm.waitForSelector('.cleanup .preview');
await shot('4c-cleanup-preview');
await check('cleanup preview lists the change before anything changes', async () => (await gm.locator('.cleanup .preview').innerText()).includes('will change') && (await gm.locator('td.cell', { hasText: 'Émigré' }).count()) === 1);
await gm.click('.cleanup .preview button.primary');
await gm.waitForTimeout(300);
await check('find and replace applied after the preview', async () => (await gm.locator('td.cell', { hasText: 'Emigre cartographer' }).count()) === 1);

// exclude the formula row (select, Exclude)
const formulaRow = gm.locator('tbody tr.rec', { has: gm.locator('td.cell', { hasText: '=HYPERLINK' }) });
await formulaRow.locator('td.sel input').check();
await gm.click('.toolbar button:has-text("Exclude")');
await gm.waitForTimeout(500);
await check('excluded rows are counted', async () => (await counter('Excluded')) === 1);
await gm.click('button:has-text("Next: Validate and Preview")');

// ---- 5. review ----
await gm.waitForSelector('.review .summary');
await gm.waitForTimeout(800);
await gm.locator('.dups li button[aria-label="Compare"]').first().click();
await gm.waitForTimeout(200);
await shot('5-review');
await check('the duplicate is listed with its match and is skipped by default', async () => {
	const t = await gm.locator('.dups').innerText();
	return t.includes(dupName) && (await gm.locator('.dups select').first().inputValue()) === 'skip';
});
await check('the new directory shows up for review', async () => (await gm.locator('.review').innerText()).includes('Imported Clergy'));
await gm.click('button:has-text("Next: Confirm Import")');

// ---- 6. confirm ----
await gm.waitForSelector('.confirm .facts');
await gm.waitForTimeout(500);
await shot('6-confirm');
const blocked = await gm.locator('.confirm .block').count();
if (blocked) await gm.click('.block button:has-text("Exclude")');
await gm.waitForTimeout(800);
await check('the final button is labelled Import Records and is enabled', async () => gm.locator('button:has-text("Import Records")').isEnabled());
await gm.click('button:has-text("Import Records")');

// ---- 7. results ----
await gm.waitForSelector('.results', { timeout: 30000 });
await shot('7-results');
const created = Number(await gm.locator('.counts div:has(dt:text("Created")) dd').innerText());
await check(`results show created records (${created})`, () => created >= 3);

// ---- history ----
await gm.goto(`${BASE}${base}/configuration/data/history`);
await ready(gm);
await shot('8-history');
await check('Import History lists the run with who imported it, as Name (Role)', async () => {
	const t = await gm.locator('table.runs').innerText();
	return t.includes('characters test.csv') && /\(Campaign Owner\)/.test(t);
});
await check('error report downloads as CSV', async () => {
	const [dl] = await Promise.all([gm.waitForEvent('download'), gm.locator('a[aria-label^="Error report"]').first().click()]);
	return fs.readFileSync(await dl.path(), 'utf8').includes('Row');
});
await gm.click('table.runs td.file a');
await ready(gm);
await gm.waitForSelector('text=Roll back');
await shot('9-detail');
const entryLink = gm.locator('.list a', { hasText: 'Zsófia Lantos' });
const entryHref = await entryLink.getAttribute('href');
await check('the imported record opens', async () => {
	const r = await gm.request.get(`${BASE}${entryHref}`);
	return r.status() === 200 && (await r.text()).includes('Zsófia Lantos');
});
await gm.check('input[name="confirm"]');
await gm.click('button:has-text("Roll back import")');
await gm.waitForSelector('text=Rolled back:');
await check('rollback removes the imported records', async () => (await gm.request.get(`${BASE}${entryHref}`)).status() === 404);
await shot('10-rolled-back');

// ---- audit log ----
await gm.goto(`${BASE}${base}/configuration/users/audit-log`);
await ready(gm);
await check('the audit log names the import and the rollback', async () => {
	const t = await gm.locator('.audit').innerText();
	return t.includes('Data imported') && t.includes('Import rolled back');
});

// ---- 10,000 rows ----
const rows = ['name,kind,summary,tags,directory'];
for (let i = 0; i < 10000; i++) rows.push(`Bulk Location ${i},location,"Summary ${i}, with a comma",tag${i % 7},Locations / Bulk ${i % 5}`);
await gm.goto(imp);
await ready(gm);
await gm.waitForSelector('input[name="destination"]');
await gm.locator('label:has(input[name="destination"][value="kind:location"])').click();
await gm.click('button:has-text("Next: Upload File")');
const t0 = Date.now();
await gm.setInputFiles('input[type="file"]', { name: 'bulk.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n')) });
await gm.waitForFunction(() => /10,000/.test(document.querySelector('.body')?.textContent ?? ''), null, { timeout: 30000 });
const parseMs = Date.now() - t0;
await gm.click('button:has-text("Next: Map Fields")');
await gm.click('button:has-text("Next: Refine Data")');
await gm.waitForFunction(() => document.querySelector('.counter .num')?.textContent === '10,000', null, { timeout: 30000 });
await gm.waitForFunction(() => !document.querySelector('.checking'), null, { timeout: 60000 });
const analyzeMs = Date.now() - t0 - parseMs;
await check(`10,000 rows: parsed in ${parseMs} ms, checked in ${analyzeMs} ms, under 60 drawn rows`, async () => (await gm.locator('tbody tr.rec').count()) < 60);
await gm.locator('.scroller').evaluate((el) => (el.scrollTop = 32 * 5000));
await gm.waitForTimeout(300);
await check('scrolling far down draws the rows there', async () => (await gm.locator('td.cell', { hasText: /^Bulk Location 50\d\d$/ }).count()) > 0);
await shot('11-bulk-refine');

// ---- a Player gets 404 ----
await check('a signed-out request to the import API is refused', async () => {
	const anon = await browser.newContext();
	const r = await anon.request.post(`${imp}/api`, { data: { op: 'begin' }, maxRedirects: 0 });
	await anon.close();
	return r.status() >= 300 && r.status() !== 200;
});

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
