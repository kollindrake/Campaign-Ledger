// End-to-end check of the banner at the top of entries: the shared artwork every
// entry starts with, uploading one, its settings, what players and visitors get,
// and turning it off.
// Usage: start the app on a throwaway copy of the demo campaign whose accounts
// have passwords (LEDGER_CAMPAIGN=ninefold-tide), then
//   BASE_URL=http://localhost:3000 IMAGE=/path/to/wide.jpg LEDGER_PASSWORD=… node scripts/verify-entry-banner.mjs
// It changes entries, so never run it against real campaign data.
// Needs Playwright with Chromium. Screenshots go to ./test-results/entry-banner.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.LEDGER_PASSWORD ?? 'verify-pass-123';
const C = process.env.LEDGER_CAMPAIGN ?? 'ninefold-tide';
const IMAGE = process.env.IMAGE;
const OUT = process.env.OUT_DIR ?? 'test-results/entry-banner';
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const check = async (msg, fn) => {
	let ok = false;
	let why = '';
	try {
		ok = (await fn()) !== false;
	} catch (e) {
		why = ` — ${e.message.split('\n')[0]}`;
	}
	console.log(`${ok ? '✓' : '✗'} ${msg}${why}`);
	if (!ok) failures++;
};

const browser = await chromium.launch();
const errors = [];
const go = async (page, url) => {
	const r = await page.goto(BASE + url);
	await page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true', null, { timeout: 15000 }).catch(() => {});
	return r;
};
async function session(login, options) {
	const ctx = await browser.newContext(options);
	ctx.setDefaultTimeout(8000);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && !/status of 404/.test(m.text()) && errors.push(m.text()));
	if (login) {
		await go(page, '/login');
		await page.fill('#login', login);
		await page.fill('#password', PASSWORD);
		await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.getByRole('button', { name: 'Sign in' }).click()]);
	}
	return page;
}
const desktop = { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 };
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
const banner = (page) => page.locator('main .ledger-entry-banner');
const loaded = (page) => banner(page).locator('img').evaluate(async (i) => (await i.decode(), i.naturalWidth > 0));
const flush = (page) =>
	page.evaluate(() => {
		const b = document.querySelector('main .ledger-entry-banner').getBoundingClientRect();
		const m = document.querySelector('main').getBoundingClientRect();
		return Math.abs(b.top - m.top) < 1 && Math.abs(b.left - m.left) < 1 && Math.abs(b.right - m.right) < 1 && document.documentElement.scrollWidth <= innerWidth;
	});

const [gm, player, visitor, phone] = await Promise.all([session('ines', desktop), session('dana', desktop), session(null, desktop), session('dana', devices['Pixel 7'])]);

await check('entries of every kind open with a banner that carries their name', async () => {
	for (const kind of ['character', 'location', 'faction', 'session', 'lore', 'event', 'calendar']) {
		await go(gm, `/c/${C}/k/${kind}`);
		const link = gm.locator(`main a[href*="/c/${C}/e/"]`).first();
		if (!(await link.count())) continue;
		await go(gm, await link.getAttribute('href'));
		const name = await gm.locator('main h1').innerText();
		if ((await banner(gm).textContent()).trim().toLowerCase() !== name.trim().toLowerCase() || !(await flush(gm))) throw new Error(`${kind}: ${name}`);
		if (kind === 'character') await shot(gm, '1-shared-artwork');
	}
});

const ENTRY = `/c/${C}/e/lamplit_quay`;
await check('a place shows its generated landscape once, in the banner', async () => {
	await go(gm, ENTRY);
	await shot(gm, '2-landscape');
	return (await banner(gm).locator('svg').count()) === 1 && (await gm.locator('.hero-scene').count()) === 0;
});

const section = gm.locator('#entry-banner');
let file = '';
await check('a GM uploads a banner, sets the part in view and saves', async () => {
	await go(gm, `${ENTRY}/edit#entry-banner`);
	await section.locator('input[type=file]').setInputFiles(IMAGE);
	await section.getByRole('slider').click({ position: { x: 60, y: 20 } });
	await section.scrollIntoViewIfNeeded();
	await shot(gm, '3-editor');
	await section.getByRole('button', { name: 'Save banner' }).click();
	await section.getByText('Banner saved.').waitFor();
	return section.getByRole('button', { name: 'Save banner' }).isDisabled();
});
await check('the page shows it, edge to edge', async () => {
	await go(gm, ENTRY);
	file = (await banner(gm).locator('img').getAttribute('src')).match(/[a-f0-9]{16,64}\.\w+/)[0];
	await loaded(gm);
	await shot(gm, '4-own-banner');
	return (await flush(gm)) && !(await banner(gm).locator('img').evaluate((i) => i.style.objectPosition)).startsWith('50% 50%');
});
await check('a player and a phone get it too', async () => {
	await Promise.all([go(player, ENTRY), go(phone, ENTRY)]);
	await shot(phone, '5-phone');
	return (await loaded(player)) && (await loaded(phone)) && (await flush(phone)) && (await player.locator('#entry-banner').count()) === 0;
});
await check('a phone on its side keeps the text on the first screen', async () => {
	await phone.setViewportSize({ width: 860, height: 400 });
	return (await banner(phone).boundingBox()).height <= 130;
});
await check('a player cannot change it', async () => {
	const r = await player.request.post(`${BASE}${ENTRY}/edit?/banner`, { headers: { origin: BASE }, form: { height: 'tall' } });
	const body = await r.text();
	return r.status() === 404 || /"status":404/.test(body);
});
await check('visitors get the image only once the entry is published', async () => {
	const before = (await visitor.request.get(`${BASE}/media/${file}`)).status();
	await go(gm, ENTRY);
	await gm.getByRole('button', { name: 'Publish to public site' }).click();
	await gm.getByText('On the public site.').waitFor();
	await go(visitor, '/e/lamplit_quay');
	const ok = await loaded(visitor);
	await shot(visitor, '6-public');
	return before === 404 && ok && (await visitor.request.get(`${BASE}/media/${file}`)).status() === 200;
});
await check('height and name can be changed, and the shared artwork restored', async () => {
	await go(gm, `${ENTRY}/edit#entry-banner`);
	await section.getByLabel('Height').selectOption('tall');
	await section.getByLabel('Show the name on the banner').uncheck();
	await section.getByRole('button', { name: 'Save banner' }).click();
	await section.getByText('Banner saved.').waitFor();
	await go(gm, ENTRY);
	const tall = (await banner(gm).boundingBox()).height;
	const names = await banner(gm).locator('.name').count();
	await go(gm, `${ENTRY}/edit#entry-banner`);
	await section.getByRole('button', { name: 'Use the shared artwork' }).click();
	await section.getByRole('button', { name: 'Save banner' }).click();
	await section.getByText('Banner saved.').waitFor();
	await go(gm, ENTRY);
	return tall === 416 && names === 0 && (await banner(gm).locator('img').count()) === 0 && (await banner(gm).locator('svg').count()) === 1;
});
await check('a file that is not an image is refused by the server', async () => {
	const r = await gm.request.post(`${BASE}${ENTRY}/edit?/banner`, { headers: { origin: BASE }, multipart: { show: 'on', file: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not an image at all') } } });
	return /Use a PNG, JPEG, WebP or GIF image/.test(await r.text());
});
await check('the banner can be turned off for an entry', async () => {
	await go(gm, `${ENTRY}/edit#entry-banner`);
	await section.getByLabel('Show a banner on this entry').uncheck();
	await section.getByRole('button', { name: 'Save banner' }).click();
	await section.getByText('Banner saved.').waitFor();
	await Promise.all([go(gm, ENTRY), go(visitor, '/e/lamplit_quay')]);
	return (await banner(gm).count()) === 0 && (await banner(visitor).count()) === 0 && (await gm.locator('.hero-scene').count()) === 1;
});
await check('no errors in the browser console', async () => {
	if (errors.length) throw new Error(errors.slice(0, 3).join(' | '));
});

await browser.close();
console.log(failures ? `${failures} failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
