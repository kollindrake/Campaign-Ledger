// End-to-end check of the worldbuilding features: timelines, calendars and
// reminders, properties and kits, webhooks, and deleting/restoring entries.
// Usage: start the app on fresh demo data, then run this script:
//   LEDGER_DATA=/tmp/ledger-e2e.json npm run dev
//   BASE_URL=http://localhost:5173 node scripts/verify-worldbuilding.mjs
// It changes the data it runs against, so use a throwaway LEDGER_DATA file.
// Needs Playwright with Chromium. Writes screenshots to ./test-results/worldbuilding.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const OUT = 'test-results/worldbuilding';
fs.mkdirSync(OUT, { recursive: true });
const NT = `${BASE}/c/ninefold-tide`;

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
	page.on('console', (m) => m.type() === 'error' && !/status of 40[04]/.test(m.text()) && errors.push(m.text()));
	// (400s come from the form checks this script triggers on purpose)
	// deleting eras and elements asks for confirmation
	page.on('dialog', (d) => d.accept());
	const go = async (url) => {
		await page.goto(url);
		await ready(page);
	};
	return { ctx, page, errors, go, shot: (n, full = false) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: full }) };
}

// ---------------------------------------------------------------- GM, desktop
{
	const { ctx, page, errors, go, shot } = await session('u-ines', { width: 1440, height: 900 }, 'gm');

	console.log('\nTimelines');
	await go(`${NT}/new?kind=timeline`);
	await page.getByLabel('Name', { exact: true }).fill('Harbor wars');
	await page.getByRole('button', { name: 'Create entry' }).click();
	await page.waitForURL(/\/e\/[^/?]+\?created=1/);
	await ready(page);
	await check('created a timeline entry', async () => (await page.getByRole('heading', { level: 1 }).textContent()).includes('Harbor wars'));
	const tlUrl = page.url().split('?')[0];
	await page.getByRole('button', { name: 'Era', exact: true }).click();
	await page.getByLabel('Name', { exact: true }).fill('The Long Siege');
	await page.getByLabel('Starting year').fill('1180');
	await page.getByLabel('Ending year').fill('1190');
	await page.getByRole('button', { name: 'Add era' }).click();
	await page.getByRole('heading', { name: 'The Long Siege' }).waitFor();
	for (const [name, year] of [
		['Chain across the harbor', '1185'],
		['First assault', '1181']
	]) {
		await page.getByRole('button', { name: 'Add an element to The Long Siege' }).click();
		await page.getByLabel('Name', { exact: true }).fill(name);
		await page.locator('#el-year').fill(year);
		await page.getByRole('button', { name: 'Add', exact: true }).click();
		await page.getByRole('heading', { name }).waitFor();
	}
	const order = await page.locator('.timeline .items h4, .timeline .items h3').allInnerTexts();
	await check(`elements sort by year: ${order.join(' → ')}`, async () => order.indexOf('First assault') < order.indexOf('Chain across the harbor'));
	await page.getByRole('button', { name: 'Move First assault later' }).click();
	await page.getByText('Manual order').waitFor();
	await page.reload();
	await ready(page);
	const manual = await page.locator('.timeline .items h4, .timeline .items h3').allInnerTexts();
	await check('manual order survives a reload', async () => manual.indexOf('Chain across the harbor') < manual.indexOf('First assault'));
	await page.getByRole('button', { name: 'Collapse all' }).click();
	await check('collapse all hides the cards', async () => (await page.locator('#era-body-0, .timeline ol.items').count()) === 0 || !(await page.getByRole('heading', { name: 'First assault' }).isVisible()));
	await page.getByRole('button', { name: 'Expand all' }).click();
	await check('expand all shows them again', async () => page.getByRole('heading', { name: 'First assault' }).isVisible());
	await shot('timeline', true);
	await page.getByRole('button', { name: 'Delete First assault' }).click();
	await page.getByRole('heading', { name: 'First assault' }).waitFor({ state: 'detached' });
	await check('deleted an element', async () => !(await page.getByRole('heading', { name: 'First assault' }).count()));

	console.log('\nCalendars and reminders');
	await go(`${NT}/e/nt-cal-harbor`);
	const before = await page.locator('main').getByText(/Brinefall|\d{4} H\.R\./).first().textContent();
	await page.getByRole('button', { name: 'Forward 1 day' }).click();
	await page.waitForFunction((b) => !document.querySelector('main')?.textContent?.includes(b), before, { timeout: 5000 }).catch(() => {});
	const after = await page.locator('main').getByText(/Brinefall|\d{4} H\.R\./).first().textContent();
	await check(`advanced the day: ${before?.trim()} → ${after?.trim()}`, async () => before !== after);
	await page.getByRole('button', { name: 'Reminder', exact: true }).click();
	await page.getByLabel('Title').fill('Harbor-master’s audit');
	await page.getByLabel('Repeats').selectOption('monthly');
	await page.getByRole('button', { name: 'Add reminder' }).click();
	await page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => {});
	await check('new reminder shows on the month', async () => page.locator('main').getByText('Harbor-master’s audit').first().isVisible());
	await page.getByRole('link', { name: 'Year', exact: true }).click();
	await page.waitForURL(/view=year/);
	await check('year view lists months', async () => (await page.locator('[aria-label*=" 120"]').count()) > 5);
	await page.getByRole('link', { name: 'Agenda', exact: true }).click();
	await page.waitForURL(/view=agenda/);
	await check('agenda shows the monthly reminder', async () => (await page.getByText('Harbor-master’s audit').count()) >= 1);
	await go(`${NT}/e/nt-cal-temple`);
	await check('child calendar shows parent reminders', async () => page.getByText('from Harbor Reckoning').first().isVisible());
	await shot('temple', true);

	console.log('\nProperties and kits');
	await go(`${NT}/e/nt-sabine`);
	await check('formula property is calculated', async () => page.locator('main').getByText('MaxHP').first().isVisible());
	const hp = page.getByLabel('HP', { exact: true }).first();
	await hp.fill('9');
	await hp.press('Enter');
	await page.waitForTimeout(500);
	await page.reload();
	await ready(page);
	await check('edited value persists', async () => (await page.getByLabel('HP', { exact: true }).first().inputValue()) === '9');

	await go(`${NT}/configuration/structure/templates/kits/new`);
	await page.locator('#kit-name').fill('Ship');
	await page.locator('.def-body [id$="-name"]').fill('Hull');
	await page.getByRole('button', { name: 'Property', exact: true }).click();
	await page.locator('.def-body [id$="-name"]').fill('Crew');
	await page.getByRole('button', { name: 'Create kit' }).click();
	await page.waitForURL(/\/kits\/kit-[^?]+\?saved=1/);
	await ready(page);
	await check('created a kit', async () => (await page.getByRole('heading', { level: 1 }).textContent()) === 'Ship');
	await page.getByLabel('Wren Achterberg').check();
	await page.getByRole('button', { name: /Apply to 1 entry/ }).click();
	await page.getByText(/2 added/).waitFor();
	await go(`${NT}/e/nt-wren`);
	await check('kit properties appear on the entry', async () => (await page.locator('main').getByText('Hull').count()) > 0 && (await page.locator('main').getByText('Crew').count()) > 0);

	console.log('\nWebhooks');
	await go(`${NT}/configuration/integrations/webhooks`);
	await page.getByRole('button', { name: 'New webhook' }).click();
	await page.getByLabel('Name', { exact: true }).fill('Table chat');
	await page.getByLabel('Destination URL').fill('https://192.168.1.20/hook');
	await page.getByRole('button', { name: 'Create webhook' }).click();
	await check('refuses a LAN address', async () => (await page.locator('.form-error').textContent()).includes('local or internal'));
	await page.getByLabel('Destination URL').fill('https://hooks.example.com/ledger');
	await page.getByRole('button', { name: 'Create webhook' }).click();
	await page.locator('.secret').waitFor();
	await check('shows the signing secret once', async () => (await page.locator('.secret .value').textContent()).length > 20);
	await page.reload();
	await ready(page);
	await check('secret is not shown again', async () => !(await page.locator('.secret').count()) && (await page.getByText(/Secret ••••/).isVisible()));

	console.log('\nDeleting and restoring');
	await go(`${NT}/e/nt-quay/edit`);
	await page.getByRole('button', { name: 'Delete…' }).click();
	await page.getByRole('button', { name: /Yes, delete/ }).click();
	await page.waitForURL(/\/k\/location\?deleted=nt-quay/);
	await ready(page);
	await check('entry is gone from the list', async () => !(await page.locator('main .rows, main table, main ul').first().getByText('The Lamplit Quay').count()) || (await page.getByText('Recently deleted').isVisible()));
	await page.getByRole('button', { name: /Restore/ }).first().click();
	await page.waitForTimeout(500);
	await go(`${NT}/e/nt-quay`);
	await check('restored entry opens again', async () => (await page.getByRole('heading', { level: 1 }).textContent()).includes('Lamplit Quay'));

	await check('no console errors for the GM', async () => (errors.length ? (console.log(errors.join('\n')), false) : true));
	await ctx.close();
}

// ---------------------------------------------------------------- player, desktop
{
	const { ctx, page, errors, go } = await session('u-dana', { width: 1280, height: 900 }, 'player');
	console.log('\nGM-only protection');
	await go(`${NT}/e/nt-mags`);
	await check('player does not see GM-only properties', async () => !(await page.getByText('Debt to the Admiralty').count()) && !(await page.locator('main').getByText('340').count()));
	await check('shared formula over a hidden value shows as hidden', async () => page.getByText('Owes (shared)').isVisible());
	await go(`${NT}/e/nt-tl-chronicle`);
	await check('player timeline leaves out the GM-only element', async () => !(await page.getByText('Drowned Vault').count()));
	const r = await page.goto(`${NT}/configuration/integrations/webhooks`);
	await check('integrations are GM only (404)', async () => r.status() === 404);
	const k = await page.goto(`${NT}/configuration/structure/templates/kits/nt-kit-pc`);
	await check('kit editor is GM only (404)', async () => k.status() === 404);
	await check('no console errors for the player', async () => (errors.length ? (console.log(errors.join('\n')), false) : true));
	await ctx.close();
}

// ---------------------------------------------------------------- mobile
{
	const { ctx, page, go, shot } = await session('u-ines', { width: 390, height: 844 }, 'mobile');
	console.log('\nMobile');
	await go(`${NT}/e/nt-tl-chronicle`);
	const lefts = await page.locator('.timeline .items > li').evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().left)));
	await check(`timeline is one column (${lefts.join(', ')})`, async () => new Set(lefts).size === 1);
	await check('no horizontal scroll on the timeline', async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
	await shot('timeline');
	await go(`${NT}/e/nt-cal-harbor`);
	await check('no horizontal scroll on the calendar', async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
	await shot('calendar');
	await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll worldbuilding checks passed');
process.exit(failures ? 1 : 0);
