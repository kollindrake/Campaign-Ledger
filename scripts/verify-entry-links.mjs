// End-to-end check of entry unique identifiers and ((Entry name)) links:
// readable addresses and redirects, creating and renaming entries, the
// identifier field and its duplicate warning, the (( link menu, shared names,
// links after a rename, backlinks, and what a player may open.
// Usage: start the app on a throwaway copy of the demo campaign whose
// accounts have passwords (LEDGER_CAMPAIGN=ninefold-tide), then
//   BASE_URL=http://localhost:3000 LEDGER_PASSWORD=… node scripts/verify-entry-links.mjs
// GM: ines, player: dana (override with GM_LOGIN / PLAYER_LOGIN). It creates
// and renames entries, so never run it against real campaign data.
// Needs Playwright with Chromium. Screenshots go to ./test-results/entry-links.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.LEDGER_PASSWORD ?? 'verify-pass-123';
const GM = process.env.GM_LOGIN ?? 'ines';
const PLAYER = process.env.PLAYER_LOGIN ?? 'dana';
const C = process.env.LEDGER_CAMPAIGN ?? 'ninefold-tide';
const OUT = process.env.OUT_DIR ?? 'test-results/entry-links';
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
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true', null, { timeout: 15000 }).catch(() => {});

async function session(login, viewport, name, scale = 1) {
	const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
	const page = await ctx.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', PASSWORD);
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.getByRole('button', { name: 'Sign in' }).click()]);
	return {
		ctx,
		page,
		errors,
		shot: (n) => page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: false })
	};
}
const go = async (page, url) => {
	const r = await page.goto(BASE + url);
	await ready(page);
	return r;
};
const path = (page) => new URL(page.url()).pathname;

// ---------- GM, desktop ----------
{
	const s = await session(GM, { width: 1280, height: 900 }, 'desktop', 2);
	const { page } = s;

	await check('an entry opens at its unique identifier', async () => {
		await go(page, `/c/${C}/e/lamplit_quay`);
		return (await page.locator('h1').first().textContent())?.includes('Lamplit Quay');
	});

	await check('the old id address and the old dashed address redirect to the identifier', async () => {
		await go(page, `/c/${C}/e/nt-quay?x=1`);
		const a = path(page) === `/c/${C}/e/lamplit_quay` && new URL(page.url()).search === '?x=1';
		await go(page, `/c/${C}/e/the-lamplit-quay`);
		return a && path(page) === `/c/${C}/e/lamplit_quay`;
	});

	await check('links in the sidebar, search and lists use identifiers', async () => {
		const all = [];
		for (const url of [`/c/${C}/k/location`, `/c/${C}/k/character`, `/c/${C}`, `/c/${C}/search?q=quay`]) {
			await go(page, url);
			await page.waitForTimeout(300);
			all.push(...(await page.locator('a[href*="/e/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))));
		}
		const bad = all.filter((h) => /\/e\/nt-/.test(h));
		if (bad.length) console.log(bad.slice(0, 5));
		return all.length > 10 && !bad.length;
	});

	await check('a new entry suggests its identifier from the name, without "The"', async () => {
		await go(page, `/c/${C}/new?kind=location`);
		await page.fill('#ef-name', 'The Red Olive Grove');
		await page.waitForFunction(() => document.querySelector('#ef-identifier')?.value === 'red_olive_grove', null, { timeout: 5000 });
		await s.shot('1-new-entry-identifier');
		await Promise.all([
			page.waitForURL(/\/e\/red_olive_grove/),
			page
				.getByRole('button', { name: /create|save/i })
				.last()
				.click()
		]);
		return path(page) === `/c/${C}/e/red_olive_grove`;
	});

	await check('a duplicate identifier is reported as you type and blocks saving', async () => {
		await go(page, `/c/${C}/new?kind=location`);
		await page.fill('#ef-name', 'Another Grove');
		await page.fill('#ef-identifier', 'red_olive_grove');
		const msg = page.getByRole('alert').filter({ hasText: 'unique identifier' });
		await msg.waitFor({ timeout: 5000 });
		const text = await msg.textContent();
		await s.shot('2-duplicate-identifier');
		await page
			.getByRole('button', { name: /create|save/i })
			.last()
			.click();
		await page.waitForTimeout(500);
		return text?.includes("An entry with the unique identifier 'red_olive_grove' already exists. Please choose a different identifier.") && path(page).endsWith('/new');
	});

	await check('a second entry with the same name gets a free identifier', async () => {
		await go(page, `/c/${C}/new?kind=location`);
		await page.fill('#ef-name', 'Cinder Harbor');
		await page.waitForFunction(() => document.querySelector('#ef-identifier')?.value === 'cinder_harbor', null, { timeout: 5000 });
		await Promise.all([
			page.waitForURL(/\/e\/cinder_harbor\?created=1$/),
			page
				.getByRole('button', { name: /create|save/i })
				.last()
				.click()
		]);
		await go(page, `/c/${C}/new?kind=article`);
		await page.fill('#ef-name', 'Cinder Harbor');
		await page.waitForFunction(() => document.querySelector('#ef-identifier')?.value === 'cinder_harbor_2', null, { timeout: 5000 });
		await Promise.all([
			page.waitForURL(/\/e\/cinder_harbor_2\?created=1$/),
			page
				.getByRole('button', { name: /create|save/i })
				.last()
				.click()
		]);
		return true;
	});

	await check('typing (( opens the entry menu; arrows, Enter and Escape work', async () => {
		await go(page, `/c/${C}/e/lamplit_quay?mode=edit`);
		const ta = page.locator('#entry-md');
		await ta.waitFor();
		await ta.press('Control+End');
		await ta.pressSequentially('\n\nThe caravan traveled through ((red ol');
		const list = page.getByRole('listbox', { name: 'Link to an entry' });
		await list.waitFor({ timeout: 5000 });
		const first = await list.getByRole('option').first().textContent();
		await s.shot('3-link-menu');
		await ta.press('Enter');
		await ta.pressSequentially(' before arriving at ((Cinder');
		await list.waitFor();
		const rows = await list.getByRole('option').allTextContents();
		await s.shot('4-link-menu-shared-name');
		await ta.press('Escape');
		const closed = !(await list.isVisible());
		await ta.pressSequentially(' Harbor)).');
		const v = await ta.inputValue();
		const ok =
			first?.includes('The Red Olive Grove') && rows.some((r) => r.includes('cinder_harbor_2')) && closed && v.includes('through ((The Red Olive Grove)) before arriving at ((Cinder Harbor)).');
		if (!ok) console.log({ first, rows, closed, tail: v.slice(-120) });
		return ok;
	});

	await check('a shared name is flagged; picking by path and identifier rewrites the link', async () => {
		const panel = page.locator('.md-links');
		await panel.waitFor({ timeout: 5000 });
		await s.shot('5-ambiguous-warning');
		await panel.getByRole('button', { name: /cinder_harbor_2/ }).click();
		const v = await page.locator('#entry-md').inputValue();
		return v.includes('((cinder_harbor_2|Cinder Harbor))');
	});

	await check('saved links read as names without parentheses, and go to identifier addresses', async () => {
		await page.getByRole('button', { name: 'Save and read' }).first().click();
		await page.waitForFunction(() => !document.querySelector('#entry-md'), null, { timeout: 8000 });
		await ready(page);
		const grove = page.locator('.lore a', { hasText: 'The Red Olive Grove' }).first();
		const href = await grove.getAttribute('href');
		const text = await page.locator('.lore').first().textContent();
		await s.shot('6-read-links');
		return href === `/c/${C}/e/red_olive_grove` && !text.includes('((') && (await page.locator(`.lore a[href="/c/${C}/e/cinder_harbor_2"]`).count()) > 0;
	});

	await check('renaming keeps links: they show the new name; the identifier stays', async () => {
		await go(page, `/c/${C}/e/red_olive_grove/edit`);
		await page.fill('#ef-name', 'The Forgotten Olive Grove');
		await page.waitForTimeout(400);
		const ident = await page.inputValue('#ef-identifier');
		await Promise.all([page.waitForURL(/\/e\/red_olive_grove\?saved=1/), page.getByRole('button', { name: /save/i }).last().click()]);
		await go(page, `/c/${C}/e/lamplit_quay`);
		const text = await page.locator('.lore').first().textContent();
		return ident === 'red_olive_grove' && text.includes('The Forgotten Olive Grove');
	});

	await check('the editor shows the new name in (( ))', async () => {
		await go(page, `/c/${C}/e/lamplit_quay?mode=edit`);
		const v = await page.locator('#entry-md').inputValue();
		return v.includes('((The Forgotten Olive Grove))') && v.includes('((cinder_harbor_2|Cinder Harbor))') && !v.includes('[[');
	});

	await check('backlinks: the grove lists the quay under “Mentioned in”', async () => {
		await go(page, `/c/${C}/e/red_olive_grove`);
		return (await page.locator(`.below-row [aria-labelledby="back-h"] a[href="/c/${C}/e/lamplit_quay"]`).count()) > 0;
	});

	await check('changing the identifier moves the address; the old one redirects', async () => {
		await go(page, `/c/${C}/e/red_olive_grove/edit`);
		await page.fill('#ef-identifier', 'forgotten_grove');
		await page.waitForTimeout(500);
		await Promise.all([page.waitForURL(/\/e\/forgotten_grove\?saved=1/), page.getByRole('button', { name: /save/i }).last().click()]);
		await go(page, `/c/${C}/e/red_olive_grove`);
		const moved = path(page) === `/c/${C}/e/forgotten_grove`;
		await go(page, `/c/${C}/e/lamplit_quay`);
		const href = await page.locator('.lore a', { hasText: 'The Forgotten Olive Grove' }).first().getAttribute('href');
		return moved && href === `/c/${C}/e/forgotten_grove`;
	});

	await check('no console errors (GM)', () => {
		if (s.errors.length) console.log(s.errors.slice(0, 5));
		return s.errors.length === 0;
	});
	await s.ctx.close();
}

// ---------- Player, phone ----------
{
	const s = await session(PLAYER, { width: 390, height: 844 }, 'phone', 2);
	const { page } = s;

	await check('a player opens a shared entry by identifier', async () => {
		const r = await go(page, `/c/${C}/e/lamplit_quay`);
		await s.shot('7-player-entry');
		return r?.status() === 200 && (await page.locator('.lore a', { hasText: 'The Forgotten Olive Grove' }).count()) > 0;
	});

	await check('a GM-only entry is a 404 for a player by identifier, id and old address, with no redirect', async () => {
		const a = await go(page, `/c/${C}/e/drowned_vault`);
		const b = await go(page, `/c/${C}/e/nt-vault`);
		const p = path(page);
		const c = await go(page, `/c/${C}/e/the-drowned-vault`);
		return a?.status() === 404 && b?.status() === 404 && c?.status() === 404 && p === `/c/${C}/e/nt-vault`;
	});

	await check('a player cannot use the identifier check', async () => {
		const r = await page.request.get(`${BASE}/c/${C}/identifier.json?i=drowned_vault`);
		return r.status() === 404;
	});

	await check('no console errors (player)', () => {
		if (s.errors.length) console.log(s.errors.slice(0, 5));
		return s.errors.length === 0;
	});
	await s.ctx.close();
}

// ---------- GM, phone: the link menu ----------
{
	const s = await session(GM, { width: 390, height: 844 }, 'phone-gm', 2);
	const { page } = s;
	await check('the link menu fits a phone', async () => {
		await go(page, `/c/${C}/e/lamplit_quay?mode=edit`);
		const ta = page.locator('#entry-md');
		await ta.waitFor();
		await ta.press('Control+End');
		await ta.pressSequentially('\n\n((cin');
		const list = page.getByRole('listbox', { name: 'Link to an entry' });
		await list.waitFor({ timeout: 5000 });
		await list.scrollIntoViewIfNeeded();
		await s.shot('8-phone-link-menu');
		const box = await list.boundingBox();
		return !!box && box.x >= 0 && box.x + box.width <= 390;
	});
	await s.ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
