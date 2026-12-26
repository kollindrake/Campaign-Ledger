// End-to-end check of the single-campaign, blank-slate release: a new
// installation starts empty, the Directory Manager builds the World (limits,
// drag and drop, archive), the sidebar follows it, and the entry editor files
// entries with its directory selector.
// Usage: start the app on a NEW, empty data file, e.g.
//   LEDGER_DATA=/tmp/blank/ledger.json ORIGIN=http://localhost:3000 npm start
// then
//   BASE_URL=http://localhost:3000 node scripts/verify-single-campaign.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/single-campaign.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = 'test-results/single-campaign';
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
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const ready = () => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
const status = () => page.locator('p.status').innerText();

// ---- a new installation is blank ----
await page.goto(BASE);
await ready();
const base = new URL(page.url()).pathname.match(/^\/c\/[^/]+/)?.[0];
await check('the front door opens the one campaign', () => !!base);
await check('the World starts empty', async () => (await page.locator('.ledger-sidebar').first().innerText()).includes('Nothing here yet'));
await check('no hard-coded Characters/Locations/Factions/Articles in the sidebar', async () => {
	const t = await page.locator('aside .ledger-sidebar').innerText();
	return !/Characters|Locations|Factions|Articles/.test(t);
});
await check('no campaign or world switcher', async () => !(await page.getByText(/Switch campaign|Start a world/).count()));
await shot('1-blank-dashboard');

// ---- Directory Manager ----
await page.goto(`${BASE}${base}/configuration/structure/directories`);
await ready();
await check('the settings tabs are Dashboard Settings, Theme, Homepage Builder, Directory Manager', async () =>
	(await page.locator('.admin-tabs a').allInnerTexts()).join('|') === 'Dashboard Settings|Theme|Homepage Builder|Directory Manager'
);
const createRoot = async (name) => {
	await page.fill('#add-root', name);
	await page.click('form.add:has(#add-root) button');
	await page.waitForFunction((n) => [...document.querySelectorAll('.node .name')].some((a) => a.textContent === n), name);
};
for (const n of ['Geography', 'People', 'Lore', 'Sessions', 'Factions of note', 'Odds and ends']) await createRoot(n);
await check('six top-level directories, then the form is gone', async () => (await page.locator('.tree.top > .node').count()) === 6 && !(await page.locator('#add-root').count()));

// a child inside Geography
const geo = page.locator('.tree.top > .node').filter({ hasText: 'Geography' }).first();
await geo.locator('button[aria-label^="Add a directory inside"]').click();
await page.fill('input[id^="add-d-"]', 'Harbours');
await page.click('.adding button.primary');
await page.waitForFunction(() => [...document.querySelectorAll('.node .name')].some((a) => a.textContent === 'Harbours'));
await check('a child directory appears inside its parent', async () => (await geo.locator('.tree .name').allInnerTexts()).includes('Harbours'));

// drag "Odds and ends" above "Geography"
const odds = page.locator('.tree.top > .node > .card').filter({ hasText: 'Odds and ends' });
const geoCard = page.locator('.tree.top > .node > .card').filter({ hasText: 'Geography' });
const box = await geoCard.boundingBox();
await odds.locator('.grip').dragTo(geoCard, { targetPosition: { x: 40, y: 3 } });
await page.waitForTimeout(600);
await check('drag and drop reorders the top level', async () => (await page.locator('.tree.top > .node > .card .name').first().innerText()) === 'Odds and ends');
await check('the sidebar follows the new order at once', async () => (await page.locator('aside .ledger-sidebar .folder .dir .name').first().innerText()) === 'Odds and ends');
await shot('2-directory-manager');
void box;

// keyboard move: People down
await page.click('button[aria-label="Move People down"]');
await page.waitForTimeout(400);
await check('the move buttons reorder too', async () => {
	const names = await page.locator('.tree.top > .node > .card .name').allInnerTexts();
	return names.indexOf('People') > names.indexOf('Lore');
});

// archive frees a place, restore is refused while full
const oddsRow = page.locator('.tree.top > .node').filter({ hasText: 'Odds and ends' }).first();
await oddsRow.locator('.tools button[aria-label^="Archive "]').first().click();
await page.waitForFunction(() => !!document.querySelector('#add-root'));
await check('archiving frees a top-level place', async () => !!(await page.locator('#add-root').count()));
await createRoot('Atlas');
await page.check('text=Show archived');
await page.locator('.node.archived').first().locator('button', { hasText: 'Restore' }).click();
await page.waitForTimeout(400);
await check('restoring into a full level is refused with a reason', async () => /already has 6/.test(await status()));

// ---- directory settings: GM only, inherited ----
await page.locator('.node .name', { hasText: 'Lore' }).click();
await ready();
await page.selectOption('#d-vis', 'gm');
await page.click('form[action="?/save"] button.primary');
await page.waitForSelector('p.ok');
await check('a directory can be made GM only', async () => (await page.locator('.head .chip.gm').count()) === 1);

// ---- entry editor: directory selector ----
await page.goto(`${BASE}${base}/new`);
await ready();
await check('the entry editor has a directory selector with full paths', async () => (await page.locator('#ef-dir option').allInnerTexts()).some((t) => t.includes('Harbours')));
await page.fill('#ef-name', 'Saltmarket Quay');
const harbours = await page.locator('#ef-dir option', { hasText: 'Harbours' }).getAttribute('value');
await page.selectOption('#ef-dir', harbours);
await check('the selected path is spelled out', async () => (await page.locator('#ef-dir-path .path').innerText()) === 'World / Geography / Harbours');
await page.click('button:has-text("Create entry")');
await page.waitForURL(/\/e\//);
await ready();
const quayUrl = page.url().split('?')[0];
await check('the new entry is filed in Harbours (breadcrumb)', async () => (await page.locator('nav.crumbs').innerText()).includes('Harbours'));
await check('the sidebar opens to the current entry and highlights it', async () => (await page.locator('aside .ledger-sidebar a.entry[aria-current="page"]').innerText()).includes('Saltmarket Quay'));
await shot('3-entry-in-tree');

// a second entry from "New entry here", then A–Z
await page.goto(`${BASE}${base}/new?directory=${harbours}`);
await ready();
await check('"New entry here" preselects the directory', async () => (await page.inputValue('#ef-dir')) === harbours);
await page.fill('#ef-name', 'Anchor Row');
await page.click('button:has-text("Create entry")');
await page.waitForURL(/\/e\//);
await ready();
await check('entries are listed A to Z in the sidebar', async () => {
	const names = await page.locator('aside .ledger-sidebar .folder .tree a.entry .name').allInnerTexts();
	return names.indexOf('Anchor Row') < names.indexOf('Saltmarket Quay');
});

// move the quay into GM-only Lore through the editor
await page.goto(`${quayUrl}/edit`);
await ready();
const lore = await page.locator('#ef-dir option', { hasText: 'Lore' }).getAttribute('value');
await page.selectOption('#ef-dir', lore);
await page.click('button:has-text("Save changes")');
await page.waitForURL(/saved=1/);
await ready();
await check('moving keeps the same address (id)', () => page.url().startsWith(quayUrl));
await check('the breadcrumb follows the move', async () => (await page.locator('nav.crumbs').innerText()).includes('Lore'));

// ---- World page ----
await page.goto(`${BASE}${base}/w`);
await ready();
await check('the World page lists the directories', async () => (await page.locator('main').innerText()).includes('Geography'));
await shot('4-world-page');

// ---- phone tabs ----
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}${base}`);
await ready();
await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'World' }).click();
await page.waitForURL(`**${base}/w`);
await check('the World tab lists the directories', async () => (await page.locator('main').innerText()).includes('Geography'));
await shot('5-phone-world');

await check('no page errors', () => (errors.length ? (console.log(errors), false) : true));
await browser.close();
console.log(failures ? `${failures} check(s) failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
