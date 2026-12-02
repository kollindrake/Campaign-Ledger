// End-to-end check of Phase 3 knowledge management: relationship types,
// title links and embeds, page history, page templates and world search.
// Usage: start the app on fresh demo data (npm run reset-demo, then
// npm run build && npm start), then
//   BASE_URL=http://localhost:3000 node scripts/verify-knowledge.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/knowledge.
// It changes demo pages, so run it on demo data only.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = 'test-results/knowledge';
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
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');

async function session(viewer, viewport, name) {
	const ctx = await browser.newContext({ viewport });
	await ctx.addCookies([{ name: 'ledger_viewer', value: viewer, url: BASE }]);
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	return { ctx, page, errors, shot: (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: true }) };
}
const go = async (page, url) => {
	await page.goto(BASE + url);
	await ready(page);
};

// GM of The Ninefold Tide
{
	const s = await session('u-ines', { width: 1280, height: 900 }, 'gm');
	const { page } = s;

	await check('create a relationship type with a field', async () => {
		await go(page, '/admin/worlds/w-ninefold-tide/relationship-types');
		const f = page.locator('#new-type-h + form');
		await f.getByLabel('Reads as', { exact: true }).fill('apprentice of');
		await f.getByLabel('From the other end it reads as').fill('mentor of');
		await f.getByRole('button', { name: 'Add a field' }).click();
		await f.getByLabel('Field name').fill('Craft');
		await f.getByRole('button', { name: 'Create type' }).click();
		await page.getByText('Saved “apprentice of”').waitFor();
		await s.shot('types');
		return true;
	});

	await check('use the type on a relation and show its field', async () => {
		await go(page, '/c/ninefold-tide/relations');
		await page.getByRole('button', { name: 'New relation' }).click();
		await page.selectOption('select[name=typeId]', { label: 'apprentice of / mentor of' });
		await page.selectOption('select[name=fromId]', 'nt-pell');
		await page.selectOption('select[name=toId]', 'nt-oriel');
		await page.fill('input[name="meta.craft"]', 'Lamp-trimming');
		await page.check('input[name=shared]');
		await page.getByRole('button', { name: 'Add relation' }).click();
		await page.getByText('Craft: Lamp-trimming').first().waitFor();
		return true;
	});

	await check('a page template adds its fields to a new page', async () => {
		await go(page, '/admin/worlds/w-ninefold-tide/templates/new');
		await page.fill('#t-name', 'Harbour NPC');
		await page.selectOption('#t-kind', 'character');
		await page.getByRole('button', { name: 'Field', exact: true }).click();
		await page.locator('input[id$="-name"]').last().fill('Debt');
		await page.fill('#t-body', '## Appearance\n\n## Secrets');
		await page.getByRole('button', { name: 'Create template' }).click();
		await page.getByText('Template saved').waitFor();
		await go(page, '/admin/worlds/w-ninefold-tide');
		await page.fill('#np-name', 'Net-mender');
		await page.selectOption('#np-kind', 'character');
		await page.selectOption('#np-tpl', { label: 'Harbour NPC' });
		await page.getByRole('button', { name: 'Create page' }).click();
		await page.waitForURL(/\/pages\//);
		const id = page.url().split('/pages/')[1].split('?')[0];
		await go(page, `/c/ninefold-tide/e/${id}`);
		await s.shot('templated-page');
		return (await page.getByText('Debt').count()) > 0 && (await page.getByText('Template: Harbour NPC').count()) > 0;
	});

	await check('title links, embeds and contents save from the editor', async () => {
		await go(page, '/c/ninefold-tide/e/nt-quay?mode=edit');
		const ta = page.locator('textarea[name=body]');
		await ta.fill('[TOC]\n\n## Harbour\n\nSee [[Bell Abbey of Oss|the abbey]] and [[Nowhere Town]].\n\n![[The Rope Market]]\n\n### Night');
		await page.getByRole('button', { name: 'Save and read' }).first().click();
		await page.locator('.rt-embed').first().waitFor();
		await s.shot('wikilinks');
		const toc = await page.locator('.rt-toc a').allTextContents();
		const link = await page.locator('.rich-text a', { hasText: 'the abbey' }).count();
		return toc.join('|') === 'Harbour|Night' && link === 1 && (await page.getByText('[[Nowhere Town]]').count()) === 1;
	});

	await check('history shows the change and restores the earlier text', async () => {
		await go(page, '/c/ninefold-tide/e/nt-quay/history');
		await s.shot('history');
		const removed = await page.locator('.diff .l.del').count();
		await page.getByRole('button', { name: 'Restore this version' }).click();
		await page.waitForURL(/restored=1/);
		await ready(page);
		return removed > 0 && (await page.locator('.rt-embed').count()) === 0;
	});

	await check('world search finds text inside pages', async () => {
		await go(page, '/worlds/ninefold-tide/search?q=lamp');
		await s.shot('search');
		return (await page.locator('.hits li').count()) > 0;
	});
	await check('no script errors for the GM', () => s.errors.length === 0 || (console.log(s.errors), false));
	await s.ctx.close();
}

// A player, on a phone
{
	const s = await session('u-dana', { width: 390, height: 844 }, 'player');
	const { page } = s;
	await check('player sees the typed relation and its details', async () => {
		await go(page, '/c/ninefold-tide/e/nt-pell');
		return (await page.getByText('Craft: Lamp-trimming').count()) > 0;
	});
	await check('player cannot open history or administration', async () => {
		const a = (await page.goto(`${BASE}/c/ninefold-tide/e/nt-quay/history`)).status();
		const b = (await page.goto(`${BASE}/admin/worlds/w-ninefold-tide/templates`)).status();
		return a === 404 && b === 404;
	});
	await check('player search leaves out GM-only pages and fits the phone', async () => {
		await go(page, '/worlds/ninefold-tide/search?q=vault');
		await s.shot('search');
		const names = await page.locator('.hits li').allTextContents();
		return !names.some((n) => n.includes('Drowned Vault')) && (await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
	});
	await check('no script errors for the player', () => s.errors.length === 0 || (console.log(s.errors), false));
	await s.ctx.close();
}

await browser.close();
if (failures) {
	console.log(`${failures} knowledge check(s) failed`);
	process.exit(1);
}
console.log('All knowledge checks passed');
