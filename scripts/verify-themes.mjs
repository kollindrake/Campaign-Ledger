// End-to-end check of campaign themes and the (sample-data) Foundry screens.
// Usage: start the app on fresh demo data (npm run reset-demo, then npm run dev), then
//   BASE_URL=http://localhost:5173 node scripts/verify-themes.mjs
// Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
// Writes screenshots to ./test-results/themes.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const OUT = 'test-results/themes';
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

async function session(viewer, viewport = { width: 1440, height: 900 }, opts = {}) {
	const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...opts });
	await ctx.addCookies([{ name: 'ledger_viewer', value: viewer, url: BASE }]);
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	page.on('dialog', (d) => d.accept());
	return { ctx, page, errors, shot: (n, full = false) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: full }) };
}
const go = async (page, path) => {
	await page.goto(BASE + path);
	await ready(page);
};
const style = (page, sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

// A banner image, drawn in the browser.
async function bannerPng() {
	const p = await browser.newPage({ viewport: { width: 1600, height: 600 } });
	await p.setContent(`<body style="margin:0"><div style="width:1600px;height:600px;background:
		radial-gradient(circle at 70% 35%, #ffe7a8 0 60px, transparent 61px),
		linear-gradient(180deg, #f2a65a 0%, #b5546b 45%, #4b2c4f 70%, #20172a 100%)">
		<svg width="1600" height="600" style="position:absolute;inset:0"><path d="M0 470 L220 380 L420 430 L640 330 L900 420 L1130 350 L1380 440 L1600 380 L1600 600 L0 600Z" fill="#2a1b2e"/>
		<path d="M0 520 L300 470 L700 510 L1000 460 L1400 520 L1600 490 L1600 600 L0 600Z" fill="#160f1c"/></svg></div></body>`);
	const buf = await p.screenshot({ type: 'png' });
	await p.close();
	return buf;
}

// ---------------------------------------------------------------- before
{
	const { ctx, page, shot } = await session('u-ines');
	console.log('\nDefault themes keep existing campaigns as they were');
	for (const slug of ['long-spring', 'ninefold-tide', 'glass-prairie']) {
		await go(page, `/c/${slug}`);
		await check(`${slug}: no banner and Ledger default fonts`, async () =>
			(await page.locator('.ledger-banner').count()) === 0 && (await style(page, 'h1', 'font-family')).includes('Fraunces'));
		await shot(`before-${slug}`);
	}
	await ctx.close();
}

// ---------------------------------------------------------------- GM edits a theme
const gm = await session('u-ines');
{
	const { page, shot, errors } = gm;
	console.log('\nAppearance editor');
	await go(page, '/c/glass-prairie/appearance');
	await page.waitForTimeout(1500); // let the preview frames load

	await page.getByRole('tab', { name: 'Banner' }).click();
	await page.locator('#upload').setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: await bannerPng() });
	await page.waitForFunction(() => document.querySelector('.focus-pad img'));
	await check('banner image uploaded and selected', async () => page.getByLabel('Uploaded image').isChecked());
	await page.locator('#hd').fill('320');
	await page.locator('#oo').fill('35');
	await page.locator('.focus-pad').click({ position: { x: 200, y: 50 } });

	await page.getByRole('tab', { name: 'Fonts' }).click();
	await page.locator('#hf').selectOption('cinzel');
	await page.locator('#bf').selectOption('lora');
	await page.locator('#bs').fill('17');

	await page.getByRole('tab', { name: /Colours/ }).click();
	for (const [k, v] of Object.entries({ background: '#1b1714', panel: '#262019', sidebar: '#14110e', text: '#efe6d6', heading: '#f3d9a4', accent: '#e0a458', link: '#f0b86e', button: '#e0a458', buttonText: '#1b1714', border: '#3d3328' })) {
		await page.locator(`#c-${k}`).fill(v);
	}
	await check('readability checks pass for the dark palette', async () => (await page.locator('.checks li.bad').count()) === 0);

	await page.getByRole('tab', { name: /Advanced CSS/ }).click();
	await page.locator('#css').fill(
		'.ledger-banner-title { letter-spacing: 0.04em; }\n.ledger-card { border-style: dashed; }\n.ledger-roster-card { background: url(https://example.com/x.png); }\n.viewer, .account { display: none; }'
	);
	await check('unsafe custom CSS is reported with its line', async () => (await page.locator('.problems').textContent()).includes('Line 3'));
	await page.waitForTimeout(800);
	await shot('editor-draft');

	const frame = page.frameLocator('iframe[title="Desktop preview"]');
	await check('desktop preview shows the draft banner live', async () => (await frame.locator('.ledger-banner img').count()) === 1);
	await check('preview uses the draft heading font', async () =>
		(await frame.locator('.ledger-banner-title').evaluate((el) => getComputedStyle(el).fontFamily)).includes('Cinzel'));

	await page.getByRole('button', { name: 'Preview', exact: true }).click();
	await page.getByText('Draft saved.').waitFor();
	await check('draft saved for this GM', async () => (await page.locator('.state').textContent()).includes('only you see it'));

	// The draft must not reach anyone else, even with the preview flag.
	const dana = await session('u-dana');
	await go(dana.page, '/c/glass-prairie?appearance=draft');
	await check('a player does not see the unpublished draft', async () => (await dana.page.locator('.ledger-banner').count()) === 0);
	await go(dana.page, '/c/glass-prairie/appearance');
	await check('players cannot open the Appearance page', async () => (await dana.page.locator('h1').textContent()).includes('Nothing here'));
	await dana.ctx.close();

	await page.getByRole('button', { name: 'Publish' }).click();
	await page.getByText('Published.').waitFor();
	await check('published', async () => (await page.locator('.state').textContent()).includes('Matches'));
	await page.waitForTimeout(1200);
	await shot('editor-published');
	await check('no console errors in the editor', async () => errors.length === 0 || (console.log(errors), false));
}

// ---------------------------------------------------------------- what members see
{
	console.log('\nPublished theme');
	const { ctx, page, shot } = await session('u-dana');
	await go(page, '/c/glass-prairie');
	await check('banner with the uploaded image', async () => (await page.locator('.ledger-banner img').count()) === 1);
	await check('banner height 320px on desktop', async () => (await page.locator('.ledger-banner').boundingBox()).height === 320);
	await check('heading font is Cinzel', async () => (await style(page, '.ledger-banner-title', 'font-family')).includes('Cinzel'));
	await check('body font is Lora', async () => (await style(page, '.lore, .ledger-dashboard p', 'font-family')).includes('Lora'));
	await check('page background is the theme colour', async () => (await style(page, 'main', 'background-color')) === 'rgb(27, 23, 20)');
	await check('custom CSS applied (dashed cards)', async () => (await style(page, '.ledger-card', 'border-top-style')) === 'dashed');
	await check('blocked url() was not applied', async () => !(await style(page, '.ledger-roster-card, .ledger-card', 'background-image')).includes('example.com'));
	await check('account controls are outside the theme: still visible', async () => page.locator('aside .account').isVisible());
	await check('account controls keep Ledger fonts', async () => (await style(page, 'aside .account', 'font-family')).includes('Atkinson'));
	await shot('published-desktop');
	await shot('published-desktop-full', true);
	await ctx.close();

	const phone = await session('u-dana', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
	await go(phone.page, '/c/glass-prairie');
	await check('mobile: banner uses the mobile height (180px)', async () => (await phone.page.locator('.ledger-banner').boundingBox()).height === 180);
	await check('mobile: no horizontal scroll', async () => phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	await check('mobile: title fits inside the banner', async () => {
		const b = await phone.page.locator('.ledger-banner').boundingBox();
		const t = await phone.page.locator('.ledger-banner .text').boundingBox();
		return t.y >= b.y && t.y + t.height <= b.y + b.height + 1;
	});
	await phone.shot('published-mobile');
	await phone.page.getByRole('button', { name: 'Open menu' }).click();
	await phone.page.waitForTimeout(300);
	await phone.shot('published-mobile-drawer');
	await phone.ctx.close();

	const other = await session('u-ines');
	await go(other.page, '/c/long-spring');
	await check('second campaign keeps its own appearance', async () =>
		(await other.page.locator('.ledger-banner').count()) === 0 && (await style(other.page, 'h1', 'font-family')).includes('Fraunces') && (await style(other.page, 'main', 'background-color')) !== 'rgb(27, 23, 20)');
	await other.ctx.close();
}

// ---------------------------------------------------------------- restore
{
	console.log('\nRestore previous');
	const { page, shot } = gm;
	await go(page, '/c/glass-prairie/appearance');
	await page.getByText('Restore', { exact: true }).click();
	await page.getByRole('button', { name: /Restore previous published version/ }).click();
	await page.getByText('Previous version restored').waitFor();
	const p = await session('u-dana');
	await go(p.page, '/c/glass-prairie');
	await check('restoring brings back the previous (default) look', async () => (await p.page.locator('.ledger-banner').count()) === 0 && (await style(p.page, 'h1', 'font-family')).includes('Fraunces'));
	// and it is reversible: restoring again brings the themed version back
	await go(page, '/c/glass-prairie/appearance');
	await page.getByText('Restore', { exact: true }).click();
	await page.getByRole('button', { name: /Restore previous published version/ }).click();
	await page.getByText('Previous version restored').waitFor();
	await go(p.page, '/c/glass-prairie');
	await check('restore is reversible', async () => (await p.page.locator('.ledger-banner').count()) === 1);
	await p.ctx.close();
	await shot('editor-after-restore');
}
await gm.ctx.close();

// ---------------------------------------------------------------- Foundry screens (sample data)
{
	console.log('\nFoundry screens (sample data)');
	const { ctx, page, shot } = await session('u-dana');
	await go(page, '/c/glass-prairie');
	await check('home shows the compact character summary', async () => page.locator('.summary.ledger-character').isVisible());
	await check('My Character is in the navigation', async () => page.locator('aside').getByRole('link', { name: 'My Character' }).isVisible());
	await go(page, '/c/glass-prairie/character');
	await check('character sheet for Juniper Ashby', async () => (await page.locator('h1').textContent()) === 'Juniper Ashby');
	await check('last refreshed time shown', async () => page.getByText(/Last refreshed/).isVisible());
	await shot('character-desktop', true);
	await page.getByPlaceholder('Search items').fill('potion');
	await check('search finds the potion with quantity 0 (not blank)', async () =>
		(await page.locator('.ledger-inventory-row').count()) === 1 && (await page.locator('.ledger-inventory-row td').first().textContent()).trim() === '0');
	await page.getByPlaceholder('Search items').fill('');
	await page.getByLabel('Equipped only').check();
	await check('equipped filter', async () => (await page.locator('.ledger-inventory-row[data-equipped="false"]').count()) === 0);
	await page.getByLabel('Equipped only').uncheck();
	await check('unknown weight shows a dash, not 0', async () =>
		(await page.locator('.ledger-inventory-row', { hasText: 'Glass-plain goggles' }).locator('td').last().textContent()).trim() === '—');
	await go(page, '/c/glass-prairie/character?state=offline');
	await shot('character-offline');
	await check('offline keeps the data and says when it will retry', async () => (await page.locator('.ledger-inventory-row').count()) > 0 && page.getByText(/We'll try again/).isVisible());
	await go(page, '/c/glass-prairie/character?state=missing');
	await check('missing actor is not described as death', async () => page.getByText(/doesn't mean your character died/).isVisible());

	await go(page, '/c/glass-prairie/character/change');
	await page.locator('#code').fill('GP-7QXR-K2');
	await page.locator('#actorId').fill('Jx4bR2kQm9TzW1aE');
	await page.getByRole('button', { name: /Verify and switch/ }).click();
	await page.locator('.error').waitFor();
	await check('claimed actor is refused', async () => (await page.locator('.error').textContent()).includes('already linked'));
	await shot('change-claimed');
	await page.locator('#actorId').fill('Hq3vL8nA0eYt6WbM');
	await page.getByRole('button', { name: /Verify and switch/ }).click();
	await page.locator('.done').waitFor();
	await shot('change-verified');
	await ctx.close();

	const phone = await session('u-dana', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
	await go(phone.page, '/c/glass-prairie/character');
	await check('character page: no horizontal scroll on phone', async () => phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	await phone.shot('character-mobile', true);
	await go(phone.page, '/signup');
	await phone.page.locator('#name').fill('Lee Chen');
	await phone.page.locator('#handle').fill('lee.chen');
	await phone.page.locator('#password').fill('correct horse battery');
	await phone.page.locator('#code').fill('GP-7QXR-K2');
	await phone.page.locator('#actorId').fill('Hq3vL8nA0eYtWbM');
	await phone.page.getByRole('button', { name: 'Create account' }).click();
	await phone.page.locator('.error.box').waitFor();
	await check('mistyped Actor ID gets its own message', async () => (await phone.page.locator('.error.box').textContent()).includes('exactly 16'));
	await phone.page.locator('#actorId').fill('Cb7wN0pLs3VdQ8rY');
	await phone.page.getByRole('button', { name: 'Create account' }).click();
	await phone.page.waitForFunction(() => document.querySelector('.error.box')?.textContent?.includes('reach Foundry'));
	await check('Foundry unavailable gets its own message', async () => true);
	await phone.shot('signup-mobile-offline', true);
	await phone.ctx.close();

	const g = await session('u-ines');
	await go(g.page, '/c/glass-prairie/foundry');
	await g.page.getByRole('button', { name: 'Test connection' }).click();
	await g.page.getByText(/Connected to/).waitFor();
	await g.shot('gm-foundry', true);
	await go(g.page, '/c/glass-prairie/character');
	await check('GMs are pointed to the Foundry page instead of a character', async () => g.page.getByText("Game masters don't link a character").isVisible());
	await g.ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll theme checks passed');
process.exit(failures ? 1 : 0);
