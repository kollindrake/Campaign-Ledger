// End-to-end check of the phone layout: every main page at phone, landscape
// and tablet sizes, then the workflows people do during a session (sign in,
// find an entry, edit and save with the keyboard open, sign out), the tabs,
// the rulebook reader and the map by touch, as staff and as a Standard User.
// Usage: start the app on demo data with at least one rulebook, one map with a
// marker, and two people who can sign in with MOBILE_PASSWORD, then
//   BASE_URL=http://localhost:5173 MOBILE_PASSWORD=... node scripts/verify-mobile.mjs
// MOBILE_STAFF (default ines) may edit entries and open Campaign Settings;
// MOBILE_MEMBER (default dana) may not write entries or manage members. The check saves
// one line of text into MOBILE_ENTRY and leaves it there: use a throwaway copy.
// Needs Playwright with Chromium. Screenshots go to ./test-results/mobile.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const PASSWORD = process.env.MOBILE_PASSWORD;
const STAFF = process.env.MOBILE_STAFF ?? 'ines';
const MEMBER = process.env.MOBILE_MEMBER ?? 'dana';
const ENTRY = process.env.MOBILE_ENTRY ?? 'pell_the_younger';
const OUT = process.env.MOBILE_OUT ?? 'test-results/mobile';
const c = `/c/${process.env.MOBILE_CAMPAIGN ?? 'ninefold-tide'}`;
if (!PASSWORD) throw new Error('Set MOBILE_PASSWORD.');
fs.mkdirSync(OUT, { recursive: true });

const SIZES = ['320x640', '375x667', '390x844', '430x932', '844x390', '932x430', '768x1024', '820x1180'];

let failures = 0;
const check = async (msg, fn) => {
	let ok = false;
	let why = '';
	try {
		const r = await fn();
		ok = r !== false;
	} catch (e) {
		why = ` (${e.message.split('\n')[0]})`;
	}
	console.log(`${ok ? '✓' : '✗'} ${msg}${why}`);
	if (!ok) failures++;
};

const browser = await chromium.launch();
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const open = async (size, storageState) => {
	const [width, height] = size.split('x').map(Number);
	const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce', storageState });
	const page = await ctx.newPage();
	page.setDefaultTimeout(10_000);
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message));
	const go = async (path) => {
		const r = await page.goto(BASE + path);
		await ready(page);
		return r;
	};
	return { ctx, page, go, errors, shot: (name) => page.screenshot({ path: `${OUT}/${name}.png` }) };
};
const signIn = async ({ page, go }, login) => {
	await go('/login');
	await page.fill('#login', login);
	await page.fill('#password', PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).tap();
	await page.waitForURL((u) => !u.pathname.startsWith('/login'));
	await ready(page);
};
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** Inside the screen, and the topmost thing at its centre. */
const reachable = (locator) =>
	locator.evaluate((el) => {
		const r = el.getBoundingClientRect();
		const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
		return r.top >= 0 && r.bottom <= window.innerHeight && !!top && (el.contains(top) || top.contains(el));
	});
const tab = (page, name) => page.getByRole('navigation', { name: 'Main', exact: true }).getByText(name, { exact: true });

// ------------------------------------------------- staff: the whole journey
const staff = await open('390x844');
await check('staff signs in on a phone', () => signIn(staff, STAFF));
const staffState = await staff.ctx.storageState();
{
	const { page, go, shot, errors } = staff;
	await go(`${c}`);
	await check('five tabs, each at least 44px high', async () => {
		const boxes = await page.locator('.tabbar > *').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
		return boxes.length === 5 && boxes.every((h) => h >= 44);
	});
	await shot('dashboard');

	await tab(page, 'Search').tap();
	await page.waitForURL(`**${c}/search`);
	await page.getByRole('main').getByRole('searchbox').fill(ENTRY.split('_')[0]);
	const hit = page.getByRole('main').locator(`a[href*="/e/${ENTRY}"]`).first();
	await check('Search shows results while typing', async () => {
		// before that, the same entry may be on the page as a bookmark
		await page.getByRole('status').getByText(/^\d+ results?$/).waitFor({ state: 'attached' });
		await hit.waitFor();
	});
	await shot('search');
	await hit.tap();
	await page.waitForURL(`**/e/${ENTRY}*`);
	await check('a result opens the entry', () => page.getByRole('heading', { level: 1 }).waitFor());
	await page.getByRole('button', { name: 'Back' }).tap();
	await check('Back returns to the results', async () => {
		await page.waitForURL(`**${c}/search?q=*`);
		await hit.waitFor();
	});
	await hit.tap();
	await page.waitForURL(`**/e/${ENTRY}*`);
	await shot('entry');

	const edit = page.locator('.phone-edit');
	await check('Edit is in reach without scrolling', () => reachable(edit));
	await edit.tap();
	const field = page.locator('#entry-md');
	await field.waitFor();
	await field.tap();
	// Playwright has no on-screen keyboard: report the space one would take
	const keyboard = (px) =>
		page.evaluate((h) => {
			Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => window.innerHeight - h });
			window.visualViewport.dispatchEvent(new Event('resize'));
		}, px);
	await keyboard(336);
	const save = page.locator('.text-actions .primary');
	const line = `Checked on a phone ${Date.now()}`;
	await field.press('Control+End');
	await page.keyboard.type(`\n\n${line}`);
	await check('Save sits above the open keyboard', async () => {
		const b = await save.boundingBox();
		return b.y + b.height <= 844 - 336 && b.y > 200;
	});
	await shot('edit-with-keyboard');
	await save.tap();
	await check('Save says when it saved', () => page.locator('.text-actions').getByText(/^Saved at/).waitFor());
	await keyboard(0);
	await page.locator('.text-actions').getByRole('button', { name: 'Done' }).tap();
	await check('Done shows the saved text', () => page.locator('.lore').getByText(line).waitFor());
	await page.reload();
	await ready(page);
	await check('and is still there after a reload', () => page.getByRole('main').getByText(line).waitFor());

	// places
	await go(`${c}/w`);
	await page.getByRole('main').locator(`a[href^="${c}/w/"]`).first().tap();
	await page.waitForURL(`**${c}/w/*`);
	const dir = page.url();
	await tab(page, 'Rules').tap();
	await page.waitForURL(`**${c}/rules`);
	await tab(page, 'World').tap();
	await check('World returns to the directory it was left on', () => page.waitForURL(dir));
	await tab(page, 'World').tap();
	await check('pressing World again goes to its first page', () => page.waitForURL(`**${c}/w`));

	// rulebook
	await go(`${c}/rules`);
	const book = await page.locator('.book h3 a').first().getAttribute('href');
	await go(book);
	await page.locator('.pdf-container .page canvas').first().waitFor();
	await check('the reader shows one column of pages that fits', async () => {
		const [a, b] = await page.locator('.pdf-container .page').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect().toJSON()));
		return (await fits(page)) && a.width <= 390 && (!b || b.top >= a.bottom);
	});
	for (const name of ['contents', 'search', 'view']) await check(`reader: ${name} is in reach`, () => reachable(page.locator(`.reader .tool.${name}`)));
	const jump = page.locator('.page-box input');
	await jump.fill('7');
	await jump.press('Enter');
	await check('page jump goes to page 7', () => page.waitForFunction(() => {
		const r = document.querySelector('.pdf-container .page[data-page-number="7"]')?.getBoundingClientRect();
		return r && r.top < innerHeight / 2 && r.bottom > 60;
	}));
	await shot('reader');
	await page.locator('.reader .tool.contents').tap();
	await check('Contents opens over the page', () => reachable(page.locator('.side')));
	await page.locator('.side-close').tap();
	await page.locator('.reader .tool.search').tap();
	await check('search in the rulebook opens its field', () => page.locator('.find-field input').waitFor());

	// map
	await go(`${c}/maps`);
	const map = await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => /\/maps\/map-[^/]+$/.test(h ?? '')));
	await go(map);
	const pins = page.locator('.leaflet-marker-icon');
	await pins.first().waitFor();
	const at = () => pins.first().boundingBox();
	const before = await at();
	const cdp = await staff.ctx.newCDPSession(page);
	const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
	await touch('touchStart', [[200, 600]]);
	for (let i = 1; i <= 8; i++) await touch('touchMove', [[200 + i * 8, 600]]);
	await touch('touchEnd', []);
	await page.waitForTimeout(400);
	await check('one finger pans the map', async () => Math.abs((await at()).x - before.x) > 20);
	const gap = async () => {
		const [a, b] = [await pins.nth(0).boundingBox(), await pins.nth(1).boundingBox()];
		return Math.hypot(a.x - b.x, a.y - b.y);
	};
	const wide = (await pins.count()) > 1 ? await gap() : 0;
	await touch('touchStart', [[170, 420], [220, 420]]);
	for (let i = 1; i <= 8; i++) await touch('touchMove', [[170 - i * 8, 420], [220 + i * 8, 420]]);
	await touch('touchEnd', []);
	await page.waitForTimeout(600);
	await check('two fingers zoom it', async () => (await fits(page)) && (!wide || (await gap()) > wide * 1.3));
	await go(map);
	await pins.first().waitFor();
	await page.waitForTimeout(300);
	await pins.last().tap();
	await check('tapping a marker opens its details and keeps it in view', async () => {
		await page.locator('.map-panel').waitFor();
		await page.waitForTimeout(400);
		const [pin, panel] = [await pins.last().boundingBox(), await page.locator('.map-panel').boundingBox()];
		return pin.y + pin.height <= panel.y + 2;
	});
	await shot('map-marker');

	// settings
	await go(`${c}/configuration/users/accounts`);
	await page.getByRole('button', { name: /All settings/ }).tap();
	await page.getByRole('dialog', { name: 'Campaign Settings' }).getByRole('link', { name: 'Roles' }).tap();
	await check('settings are picked from one list', () => page.waitForURL('**/configuration/users/roles'));
	await check('no page errors for staff', () => (errors.length ? (console.log(errors), false) : true));
}

// ------------------------------------------------- Standard User
const member = await open('375x667');
await check('a Standard User signs in on a phone', () => signIn(member, MEMBER));
const memberState = await member.ctx.storageState();
{
	const { page, go, shot, errors } = member;
	await go(c);
	await tab(page, 'More').tap();
	const more = page.getByRole('dialog', { name: 'More' });
	await more.waitFor();
	await check('More has no New entry for a Standard User', async () => (await more.getByRole('link', { name: 'New entry' }).count()) === 0);
	await check('and has no player preview', async () => (await more.getByRole('button', { name: 'Preview as player' }).count()) === 0);
	await check('Sign out is in reach', () => reachable(more.getByRole('button', { name: 'Sign out' })));
	await shot('member-more');
	const toSettings = more.getByRole('link', { name: 'Campaign Settings' });
	if (await toSettings.count()) {
		await toSettings.tap();
		await page.waitForURL('**/configuration/**');
		await page.getByRole('button', { name: /All settings/ }).tap();
		await check('their settings list leaves out members, roles and security', async () => (await page.getByRole('dialog', { name: 'Campaign Settings' }).getByRole('link', { name: /Members|Roles|Security/ }).count()) === 0);
		await shot('member-settings');
	}
	const r = await page.request.get(`${BASE}${c}/configuration/users/accounts`);
	await check('settings stay closed to them by address', () => r.status() >= 400 || !r.url().includes('/users/accounts'));
	await check('no page errors for a Standard User', () => (errors.length ? (console.log(errors), false) : true));
}

// ------------------------------------------------- every page at every size
await staff.page.goto(`${BASE}${c}/rules`);
const book = await staff.page.locator('.book h3 a').first().getAttribute('href');
await staff.page.goto(`${BASE}${c}/maps`);
const map = await staff.page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')).find((h) => /\/maps\/map-[^/]+$/.test(h ?? '')));
const reading = [c, `${c}/w`, `${c}/e/${ENTRY}`, `${c}/search?q=the`, `${c}/k/character`, `${c}/rules`, book, `${c}/maps`, map, `${c}/bookmarks`, `${c}/relations`, `${c}/profile`, `${c}/profile/sessions`];
const settings = ['general/campaign', 'general/dashboard', 'general/public-site', 'users/accounts', 'users/roles', 'users/audit-log', 'structure/directories', 'structure/templates/pages', 'structure/templates/kits', 'structure/relationship-types', 'appearance/theme', 'appearance/navigation', 'appearance/homepage', 'appearance/login', 'appearance/not-found', 'integrations/webhooks', 'data/import', 'data/history'].map((s) => `${c}/configuration/${s}`);
const sweep = async (who, storageState, paths, size) => {
	const { ctx, page, go, errors } = await open(size, storageState);
	const bad = [];
	for (const path of paths) {
		const r = await go(path);
		if (r.status() !== 200) bad.push(`${path} ${r.status()}`);
		else if (!(await fits(page))) bad.push(`${path} scrolls sideways`);
	}
	await check(`${who} at ${size}: ${paths.length} pages open and fit`, () => (bad.length || errors.length ? (console.log(bad, errors), false) : true));
	await ctx.close();
};
for (let i = 0; i < SIZES.length; i += 4)
	await Promise.all(SIZES.slice(i, i + 4).map(async (size) => {
		await sweep(STAFF, staffState, [...reading, `${c}/e/${ENTRY}/edit`, `${c}/new`, ...settings], size);
		await sweep(MEMBER, memberState, reading, size);
	}));

// ------------------------------------------------- signing out
for (const [who, { page, go }] of [[STAFF, staff], [MEMBER, member]]) {
	await go(c);
	await tab(page, 'More').tap();
	await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Sign out' }).tap();
	await page.waitForURL(`${BASE}/`);
	await page.goto(BASE + c);
	await check(`${who} signs out, and the campaign asks to sign in again`, () => page.url().includes('/login'));
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll mobile checks passed');
process.exit(failures ? 1 : 0);
