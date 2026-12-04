// End-to-end check of worlds: the world website, world administration and
// the boundaries between viewers and worlds.
// Usage: start the app on a fresh demo store (npm run reset-demo, then
// npm run build && npm start), then
//   BASE_URL=http://localhost:3000 node scripts/verify-worlds.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/worlds.
// It creates a page and a directory, so run it on demo data only.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = 'test-results/worlds';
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
const status = async (page, url) => (await page.goto(BASE + url)).status();

// GM of The Ninefold Tide
{
	const s = await session('u-ines', { width: 1280, height: 900 }, 'gm');
	const { page } = s;
	await check('world list shows the GM’s worlds', async () => {
		await page.goto(`${BASE}/worlds`);
		await ready(page);
		return (await page.getByRole('link', { name: /Ninefold Tide/ }).count()) > 0;
	});
	await check('world home lists directories', async () => {
		await page.goto(`${BASE}/worlds/ninefold-tide`);
		await ready(page);
		await s.shot('home');
		return (await page.getByRole('link', { name: /Locations/ }).count()) > 0;
	});
	await check('a directory page lists its pages', async () => {
		expect200(await status(page, '/worlds/ninefold-tide/directories/locations'));
		return (await page.locator('main a[href*="/pages/"]').count()) > 0;
	});
	await check('administration explorer opens with the tree', async () => {
		await page.goto(`${BASE}/admin/worlds/w-ninefold-tide`);
		await ready(page);
		await s.shot('explorer');
		return (await page.getByRole('link', { name: /Locations settings/ }).count()) === 1;
	});
	await check('create a directory', async () => {
		await page.fill('#nd-name', 'Rumours');
		await page.click('#new-dir button.primary');
		await page.getByText('Rumours').first().waitFor();
		return true;
	});
	await check('create a page shared with the world', async () => {
		await page.fill('#np-name', 'The Drowned Bell');
		await page.selectOption('#np-kind', 'location');
		await page.selectOption('#np-vis', 'members');
		await page.getByRole('button', { name: 'Create page' }).click();
		await page.waitForURL(/\/admin\/worlds\/w-ninefold-tide\/pages\//);
		await ready(page);
		return (await page.inputValue('#p-slug')) === 'the-drowned-bell';
	});
	await check('change the page address; the old one redirects', async () => {
		await page.fill('#p-slug', 'drowned-bell');
		await page.getByRole('button', { name: /Save/ }).first().click();
		await page.getByText('the-drowned-bell').first().waitFor();
		const r = await page.goto(`${BASE}/worlds/ninefold-tide/pages/the-drowned-bell`);
		await s.shot('page');
		return r.url().endsWith('/pages/drowned-bell') && r.status() === 200;
	});
	await check('no script errors for the GM', () => s.errors.length === 0 || (console.log(s.errors), false));
	await s.ctx.close();
}

// A player of The Ninefold Tide, on a phone
{
	const s = await session('u-dana', { width: 390, height: 844 }, 'player');
	const { page } = s;
	await check('player reads the shared page', async () => (await status(page, '/worlds/ninefold-tide/pages/drowned-bell')) === 200);
	await check('player cannot open world administration', async () => (await status(page, '/admin/worlds/w-ninefold-tide')) === 404);
	await check('player cannot open another world', async () => (await status(page, '/worlds/long-spring')) === 404);
	await check('world home fits a phone without sideways scrolling', async () => {
		await page.goto(`${BASE}/worlds/ninefold-tide`);
		await ready(page);
		await s.shot('home');
		return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
	});
	await check('no script errors for the player', () => s.errors.length === 0 || (console.log(s.errors), false));
	await s.ctx.close();
}

function expect200(code) {
	if (code !== 200) throw new Error(`status ${code}`);
}

await browser.close();
if (failures) {
	console.log(`${failures} world check(s) failed`);
	process.exit(1);
}
console.log('All world checks passed');
