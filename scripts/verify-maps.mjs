// End-to-end check of world maps (phases 1 and 2): map categories, a new map
// with an uploaded image, the viewer (zoom, grid, measuring, layers, legend,
// search, minimap), placing, editing, dragging and deleting markers, linked
// entries, and what players can and can't see.
// Usage: start the app on demo data for The Ninefold Tide where Game Master
// "ines" and player "dana" can sign in with MAP_PASSWORD, e.g.
//   LEDGER_DATA=/tmp/maps/ledger.json npm run dev
// then
//   BASE_URL=http://localhost:5173 MAP_IMAGE=/path/to/map.jpg MAP_PASSWORD=... node scripts/verify-maps.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/maps.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const IMAGE = process.env.MAP_IMAGE;
const PASSWORD = process.env.MAP_PASSWORD;
const SLUG = process.env.MAP_CAMPAIGN ?? 'ninefold-tide';
const OUT = 'test-results/maps';
if (!IMAGE || !PASSWORD) throw new Error('Set MAP_IMAGE and MAP_PASSWORD.');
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
const newPage = async (opts = {}) => {
	const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, ...opts });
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
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }), page.click('button.primary')]);
};
const maps = `${BASE}/c/${SLUG}/maps`;

/** Click the Leaflet map at a fraction of the visible stage. */
const clickStage = async (page, fx, fy) => {
	const box = await page.locator('.leaflet-host').boundingBox();
	await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
};

// ---------- Game Master ----------
const gm = await newPage();
await signIn(gm, 'ines');
await gm.goto(maps);
await ready(gm);
await check('the sidebar has a Maps link', async () => (await gm.locator('.desktop-nav a[href$="/maps"]').count()) === 1);
await check('an empty atlas invites the GM to upload a map', async () => (await gm.getByText('No maps yet').count()) === 1);

// a map category
await gm.locator('details.manage summary', { hasText: 'Map categories' }).click();
await gm.fill('#new-folder', 'The Reach');
await gm.click('button:has-text("Add category")');
await gm.waitForSelector('.folder-name:has-text("The Reach")');
await gm.fill('#new-folder', 'Coast');
await gm.selectOption('#new-folder-parent', { label: 'The Reach' });
await gm.click('button:has-text("Add category")');
await check('categories nest', async () => !!(await gm.waitForSelector('.folder-name:has-text("The Reach / Coast")', { timeout: 5000 })));

// a new map
await gm.click('a:has-text("New map")');
await ready(gm);
await gm.fill('#map-name', 'The Ninefold Reach');
await gm.setInputFiles('#map-image', IMAGE);
await gm.waitForSelector('.image-meta .hint:has-text("pixels")');
await gm.selectOption('#map-folder', { label: 'The Reach' });
await gm.fill('#map-summary', 'The drowned coast and its nine harbours.');
await gm.fill('#map-across', '600');
await gm.selectOption('#grid-type', 'hex');
await shot(gm, '1-new-map');
await Promise.all([gm.waitForURL(/\/maps\/map-[^/]+\?created=1/), gm.click('button:has-text("Create map")')]);
await gm.waitForSelector('.leaflet-host img.leaflet-image-layer');
const mapUrl = gm.url().split('?')[0];
await check('the map opens in the viewer with its image', async () => (await gm.locator('img.leaflet-image-layer').count()) === 1);
await check('the breadcrumb shows the category', async () => (await gm.locator('.crumbs').textContent()).includes('The Reach'));

// place markers
const place = async (fx, fy, fill) => {
	await gm.click('button:has-text("Add marker")');
	await clickStage(gm, fx, fy);
	await gm.waitForSelector('.marker-editor');
	await fill();
	await gm.click('button:has-text("Save marker")');
	await gm.waitForSelector('.preview h2');
};
await place(0.42, 0.45, async () => {
	await gm.selectOption('#mk-entry', 'nt-quay');
	await gm.fill('#mk-desc', 'Lamps that never go out.');
	await gm.fill('#mk-tags', 'port, lamps');
	await gm.click('button:has-text("Add property")');
	await gm.locator('.prop-row input').nth(0).fill('Population');
	await gm.locator('.prop-row input').nth(1).fill('12,000');
});
await check('a marker linked to an entry shows the entry’s name', async () => (await gm.locator('.preview h2').textContent()).trim() === 'The Lamplit Quay');
await check('the preview links to the full page', async () => (await gm.locator('.entry-card').getAttribute('href')).endsWith('/e/nt-quay'));
await shot(gm, '2-marker-preview');
await place(0.6, 0.55, async () => {
	await gm.fill('#mk-name', 'Drowned stair');
	await gm.selectOption('#mk-entry', 'nt-vault');
	await gm.selectOption('#mk-cat', { label: 'Locations' });
});
await place(0.3, 0.6, async () => {
	await gm.fill('#mk-name', 'Smugglers’ cache');
	await gm.selectOption('#mk-vis', 'gm');
	await gm.selectOption('#mk-cat', { label: 'Quests' });
});
await place(0.5, 0.35, async () => {
	await gm.selectOption('#mk-entry', 'nt-vault');
	await gm.selectOption('#mk-cat', { label: 'Encounters' });
});
await check('four markers on the map', async () => (await gm.locator('.ledger-pin').count()) === 4);

// tools
await gm.click('button.tool:has-text("Layers")');
await check('the legend counts markers per category', async () => (await gm.locator('.legend li', { hasText: 'Settlements' }).locator('.count').textContent()) === '1');
await gm.locator('.legend label', { hasText: 'Quests' }).click();
await check('filtering a category hides its markers', async () => (await gm.locator('.ledger-pin').count()) === 3);
await gm.locator('.legend label', { hasText: 'Quests' }).click();
await gm.locator('.layer-list label', { hasText: 'Marker labels' }).click();
await check('the grid overlay is on', async () => (await gm.locator('.leaflet-overlay-pane svg pattern').count()) === 1);
await shot(gm, '3-layers-legend-grid');
await gm.click('.panel-close');
await gm.click('button.tool:has-text("Measure")');
await clickStage(gm, 0.3, 0.5);
await clickStage(gm, 0.6, 0.5);
await check('measuring shows a distance in miles', async () => /miles/.test(await gm.locator('.hint-bar.measure strong').textContent()));
await gm.mouse.move(500, 500);
await check('coordinates follow the pointer', async () => (await gm.locator('.coords').count()) === 1);
await shot(gm, '4-measure');
await gm.click('button:has-text("Done")');
await gm.fill('#map-search', 'smug');
await check('search finds markers by name', async () => (await gm.locator('#map-search-results li button').count()) === 1);
await gm.keyboard.press('Enter');
await gm.waitForSelector('.preview h2:has-text("Smugglers")');
await check('the minimap shows the current view', async () => (await gm.locator('.mini-view').count()) === 1);

// edit and drag
await gm.click('.panel-close');
await gm.click('button[aria-label="Fit the whole map"]');
await gm.waitForTimeout(400);
// adding markers already switched marker editing on
if ((await gm.locator('button.tool:has-text("Edit markers")').getAttribute('aria-pressed')) !== 'true') await gm.click('button.tool:has-text("Edit markers")');
const pin = gm.locator('.ledger-pin').first();
const pb = await pin.boundingBox();
await gm.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
await gm.mouse.down();
await gm.mouse.move(pb.x + 80, pb.y + 40, { steps: 6 });
const moved = gm.waitForResponse((r) => r.url().includes('moveMarker'));
await gm.mouse.up();
await check('dragging a marker saves its new position', async () => (await moved).ok());
await gm.click('button.tool:has-text("Edit markers")');

// a GM-only map
await gm.goto(`${maps}/new`);
await ready(gm);
await gm.fill('#map-name', 'Admiralty war room');
// a different file (same picture, different bytes), so its image is only used by this map
const secretFile = `${OUT}/secret-map${IMAGE.slice(IMAGE.lastIndexOf('.'))}`;
fs.writeFileSync(secretFile, Buffer.concat([fs.readFileSync(IMAGE), Buffer.from('secret')]));
await gm.setInputFiles('#map-image', secretFile);
await gm.waitForSelector('.image-meta .hint:has-text("pixels")');
await gm.locator('label.kind', { hasText: 'Settlement map' }).click();
await gm.selectOption('#map-vis', 'gm');
await Promise.all([gm.waitForURL(/created=1/), gm.click('button:has-text("Create map")')]);
const secretUrl = gm.url().split('?')[0];
const secretImage = await gm.locator('img.leaflet-image-layer').getAttribute('src');
await gm.goto(maps);
await ready(gm);
await shot(gm, '5-maps-index');

// ---------- Player ----------
const player = await newPage();
await signIn(player, 'dana');
await player.goto(maps);
await ready(player);
await check('players see shared maps', async () => (await player.locator('.map-card', { hasText: 'The Ninefold Reach' }).count()) === 1);
await check('players don’t see GM-only maps', async () => (await player.locator('.map-card', { hasText: 'Admiralty' }).count()) === 0);
await check('players get no management controls', async () => (await player.locator('a:has-text("New map")').count()) === 0);
await check('a GM-only map is not found for players', async () => (await player.goto(secretUrl)).status() === 404);
await check('a GM-only map’s image is not served to players', async () => (await player.request.get(new URL(secretImage, BASE).href)).status() === 404);
await player.goto(mapUrl);
await player.waitForSelector('img.leaflet-image-layer');
await check('players see shared markers only', async () => (await player.locator('.ledger-pin').count()) === 3);
await check('players get no marker tools', async () => (await player.locator('button:has-text("Add marker")').count()) === 0);
await player.fill('#map-search', 'drowned');
await player.keyboard.press('Enter');
await player.waitForSelector('.preview h2');
await check('a marker linked to a GM-only entry keeps its own name', async () => (await player.locator('.preview h2').textContent()).trim() === 'Drowned stair');
await check('… without revealing the entry', async () => (await player.locator('.entry-card').count()) === 0 && !(await player.content()).includes('nt-vault'));
await check('a marker with no name of its own shows “Unnamed place”', async () => (await player.locator('.ledger-pin[title="Unnamed place"]').count()) === 1);
await shot(player, '6-player-view');
await check('players cannot save markers', async () => {
	const body = new URLSearchParams({ marker: JSON.stringify({ x: 0.5, y: 0.5, name: 'x' }) });
	const r = await player.request.post(`${mapUrl}?/saveMarker`, { form: Object.fromEntries(body), headers: { 'x-sveltekit-action': 'true', origin: BASE } });
	return r.status() === 404 || (await r.text()).includes('404');
});

// ---------- phone ----------
const phone = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await signIn(phone, 'ines');
await phone.goto(mapUrl);
await phone.waitForSelector('img.leaflet-image-layer');
await phone.locator('.ledger-pin').first().tap();
await phone.waitForSelector('.preview h2');
await shot(phone, '7-phone-preview');
await check('on a phone the marker preview is a bottom sheet', async () => {
	const b = await phone.locator('.map-panel').boundingBox();
	return b.width > 380 && b.y > 300;
});

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll map checks passed');
process.exit(failures ? 1 : 0);
