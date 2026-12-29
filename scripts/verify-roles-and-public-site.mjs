// End-to-end check of account types, roles, directory permissions and the
// public site, on a fresh installation: the front page before and after setup,
// Master User setup, invitations with a type and roles, the role editor,
// role order, Operator Users, Directory Manager permissions (allow over deny,
// member overrides, synced and customized directories), publishing an entry,
// and what a visitor who isn't signed in can and can't load.
// Usage: start the app on a NEW, empty ledger with the demo campaign, e.g.
//   LEDGER_DATA=/tmp/roles/ledger.json DEMO_MODE=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-roles-and-public-site.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/roles.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = process.env.OUT ?? 'test-results/roles';
fs.mkdirSync(OUT, { recursive: true });

let failures = 0;
const log = (ok, msg) => {
	console.log(`${ok ? '✓' : '✗'} ${msg}`);
	if (!ok) failures++;
};
const check = async (msg, fn) => {
	try {
		log((await fn()) !== false, msg);
	} catch (e) {
		log(false, `${msg} — ${e.message.split('\n')[0]}`);
	}
};
const browser = await chromium.launch();
const newPage = async (opts = {}) => {
	const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', ...opts });
	const page = await ctx.newPage();
	page.setDefaultTimeout(12000);
	page.on('pageerror', (e) => log(false, `page error on ${page.url()}: ${e.message}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const open = async (page, url) => {
	const res = await page.goto(BASE + url);
	await ready(page);
	return res.status();
};
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
const pathOf = (page) => new URL(page.url()).pathname;
const get = async (page, url) => (await page.request.get(BASE + url, { maxRedirects: 0, headers: { accept: 'text/html' } })).status();
/** A form action called directly, the way a script would. `form` may be a list of pairs, for repeated fields. */
const act = async (page, url, form) => {
	const res = await page.request.post(BASE + url, {
		data: new URLSearchParams(form).toString(),
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' },
		maxRedirects: 0
	});
	const text = await res.text();
	try {
		return JSON.parse(text);
	} catch {
		return { type: 'text', text };
	}
};
const refused = (r) => r.type !== 'success' && r.type !== 'redirect';

const visitor = await newPage();
await check('a visitor opens the front page without signing in', async () => (await open(visitor, '/')) === 200 && pathOf(visitor) === '/');
await check('it offers Log in, and Master User setup while there is no Master User', async () => (await visitor.getByRole('link', { name: 'Log in' }).count()) === 1 && (await visitor.locator('a[href="/setup"]').count()) === 1);

// ---- Master User ----
const PW = 'a long owner passphrase';
const ada = await newPage();
await open(ada, `/setup?code=${SETUP_CODE}`);
await ada.fill('#username', 'ada');
await ada.fill('#email', 'ada@example.test');
await ada.fill('#password', PW);
await ada.fill('#confirm', PW);
await Promise.all([ada.waitForURL('**/account/two-factor'), ada.click('button.primary')]);
await ready(ada);
log(true, 'setup makes the Master User and goes straight to two-factor');
await ada.click('text=Type a key instead');
const secret = (await ada.locator('code.key').innerText()).replace(/\s/g, '');
await ada.fill('#code', new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate());
await ada.click('button.primary');
await ada.waitForSelector('text=Save your recovery codes');
await Promise.all([ada.waitForURL((u) => u.pathname !== '/account/two-factor'), ada.click("text=I've saved them, continue")]);
await ada.waitForLoadState('load');
const base = `/c/${pathOf(ada).split('/')[2]}`;
const ACC = `${base}/configuration/users/accounts`;
const ROLES = `${base}/configuration/users/roles`;
await check('the setup link is gone once there is a Master User', async () => {
	await open(visitor, '/');
	return (await visitor.locator('a[href="/setup"]').count()) === 0;
});

// ---- roles, in the editor ----
const makeRole = async (name, labels) => {
	await open(ada, ROLES);
	await ada.getByText('New role', { exact: true }).first().click();
	await ada.waitForSelector('text=Create role');
	await ada.fill('#r-name', name);
	for (const l of labels) await ada.locator('label.perm', { has: ada.locator('strong', { hasText: new RegExp(`^${l}$`) }) }).locator('input').check();
	await ada.click('button:has-text("Create role")');
	await ada.waitForSelector('.callout.ok');
};
await makeRole('Scribe', ['Create Entries', 'Edit Entries']);
await makeRole('Archivist', ['Manage Roles', 'Manage Accounts']);
const roleId = async (name) => {
	await open(ada, ROLES);
	return new URL(await ada.locator('a', { has: ada.locator('.r-name', { hasText: new RegExp(`^${name}$`) }) }).first().evaluate((a) => a.href)).searchParams.get('role');
};
const scribe = await roleId('Scribe');
const archivist = await roleId('Archivist');
await check('new roles start just above @everyone and can be moved up', async () => {
	await open(ada, ROLES);
	const names = () => ada.locator('ol .r-name').allInnerTexts();
	const before = await names();
	await ada.getByRole('button', { name: 'Move Archivist up' }).click();
	await ada.waitForFunction((b) => [...document.querySelectorAll('ol .r-name')].map((x) => x.textContent).join() !== b, before.join());
	const after = await names();
	return before.at(-1) === '@everyone' && after.at(-1) === '@everyone' && after.indexOf('Archivist') === before.indexOf('Archivist') - 1;
});
await check('Administrator asks for an explicit confirmation, and the server insists on it', async () => {
	await ada.locator('label.perm', { hasText: 'Administrator' }).locator('input').check();
	const asks = await ada.getByText('an Operator User.').count();
	return asks === 1 && refused(await act(ada, `${ROLES}?/create`, [['name', 'Sneaky'], ['permissions', 'administrator']]));
});
await shot(ada, 'role-editor-administrator', true);

// ---- people ----
const people = {};
const invite = async (username, name, extra) => {
	const r = await act(ada, `${ACC}?/create`, [['username', username], ['name', name], ['email', `${username}@example.test`], ['hours', '72'], ...extra]);
	const link = JSON.stringify(r).match(/\/invite\/[A-Za-z0-9_-]+/)?.[0];
	const page = await newPage();
	await open(page, link);
	const pw = `${username} long passphrase`;
	await page.fill('#password', pw);
	await page.fill('#confirm', pw);
	await Promise.all([page.waitForURL('**/login?done=activated'), page.click('button.primary')]);
	await ready(page);
	await page.fill('#login', username);
	await page.fill('#password', pw);
	await Promise.all([page.waitForURL((u) => u.pathname !== '/login'), page.click('button.primary')]);
	await page.waitForLoadState('load');
	people[username] = page;
	log(pathOf(page).startsWith(base), `${name} is invited, sets a password and signs in to the campaign`);
};
await invite('sam', 'Sam Quill', [['type', 'standard_user'], ['roles', scribe]]);
await invite('pat', 'Pat Lowe', [['type', 'standard_user']]);
await invite('ari', 'Ari Voss', [['type', 'standard_user'], ['roles', archivist]]);
await invite('opal', 'Opal Reyes', [['type', 'operator_user'], ['confirmOperator', 'on']]);
await invite('otis', 'Otis Grey', [['type', 'operator_user'], ['confirmOperator', 'on']]);
const { sam, pat, ari, opal } = people;
await open(ada, ACC);
const idOf = async (username) => ada.evaluate((h) => { const row = [...document.querySelectorAll('tr')].find((r) => r.textContent.includes('@' + h)); return row?.querySelector('[aria-controls]')?.getAttribute('aria-controls').replace(/^[a-z]+-/, ''); }, username);
const ids = {};
for (const u of ['ada', ...Object.keys(people)]) ids[u] = await idOf(u);
await shot(ada, 'members', true);

await check('a role adds to @everyone: a Scribe reads and writes, someone without a role only reads', async () => (await get(sam, `${base}/new`)) === 200 && (await get(pat, `${base}/new`)) !== 200 && (await get(pat, `${base}/k/character`)) === 200);
await check('Manage Roles stops at your own highest role and at what you hold', async () => {
	const self = await act(ari, `${ROLES}?/update`, [['id', archivist], ['name', 'Archivist'], ['permissions', 'manage_roles'], ['permissions', 'manage_campaign']]);
	const higher = await act(ari, `${ROLES}?/create`, [['name', 'Usurper'], ['permissions', 'manage_campaign']]);
	return refused(self) && refused(higher);
});
await check('an Operator opens every setting but cannot manage another Operator or the Master User', async () => {
	const settings = await get(opal, ROLES);
	const peer = await act(opal, `${ACC}?/suspend`, [['id', ids.otis]]);
	const master = await act(opal, `${ACC}?/suspend`, [['id', ids.ada]]);
	return ids.otis && ids.ada && settings === 200 && refused(peer) && refused(master);
});
await check('the Master User can', async () => !refused(await act(ada, `${ACC}?/suspend`, [['id', ids.otis]])));

// ---- directory permissions ----
await open(ada, `${base}/configuration/structure/directories`);
const dirs = await ada.locator('a.name[href*="/structure/directories/"]').evaluateAll((as) => [...new Map(as.map((a) => [a.getAttribute('href'), a.textContent.trim()])).entries()].map(([href, name]) => ({ href, name })).filter((d) => d.name));
const parent = dirs.find((d) => d.name === 'Characters') ?? dirs[0];
const parentId = parent.href.split('/').pop();
await open(pat, `${base}/k/character`);
const entries = await pat.locator('main a[href*="/e/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
const [first, second] = entries;
const set = (type, id, perms) => act(ada, `${parent.href}?/override`, [['type', type], ['id', id], ...Object.entries(perms).map(([k, v]) => [`p-${k}`, v])]);

await open(ada, parent.href);
await check('denying @everyone View Directory in Directory Manager closes it to members', async () => {
	await ada.locator('label.deny', { has: ada.locator('input[name="p-view_directory"]') }).click();
	await shot(ada, 'directory-permissions', true);
	await ada.click('button:has-text("Save permissions")');
	await ada.waitForSelector('.perms .callout.ok');
	return (await get(pat, first)) === 404 && (await get(sam, first)) === 404 && (await get(sam, `${first}/edit`)) === 404;
});
await check('an Operator still gets in', async () => (await get(opal, first)) === 200);
await set('role', archivist, { view_directory: 'deny' });
await set('role', scribe, { view_directory: 'allow' });
await act(ada, `${ACC}?/roles`, [['id', ids.sam], ['roles', scribe], ['roles', archivist]]);
await check("a lower role's allow beats a higher role's deny", async () => (await get(sam, first)) === 200);
await set('member', ids.sam, { view_directory: 'deny' });
await check("a member's own deny beats a role's allow, and takes editing with it", async () => (await get(sam, first)) === 404 && (await get(sam, `${first}/edit`)) === 404);
await set('member', ids.pat, { view_directory: 'allow' });
await check("a member's own allow beats a deny", async () => (await get(pat, first)) === 200);
// a child directory follows, then keeps its own
const childName = 'Field notes';
await open(ada, `${base}/configuration/structure/directories`);
const made = await act(ada, `${base}/configuration/structure/directories?/create`, [['name', childName], ['parentId', parentId]]);
log(!refused(made), 'a directory inside it is created');
await open(ada, `${base}/configuration/structure/directories`);
const child = await ada.locator(`a:has-text("${childName}")`).first().getAttribute('href');
await open(ada, child);
await check('it is synced with its parent', async () => (await ada.getByText('Synced with parent.').count()) === 1);
await check('and can be customized, then synced again', async () => {
	await ada.click('button:has-text("Customize")');
	await ada.waitForSelector('text=Customized.');
	await shot(ada, 'directory-customized', true);
	await ada.click('button:has-text("Sync with parent")');
	await ada.waitForSelector('text=Synced with parent.');
});
await set('role', 'everyone', { view_directory: 'inherit' });
await set('member', ids.sam, {});
await check('back to Inherit, members see it again', async () => (await get(sam, first)) === 200);

// ---- the public site ----
const png = (() => {
	const chunk = (t, d) => {
		const b = Buffer.concat([Buffer.from(t), d]);
		const len = Buffer.alloc(4);
		len.writeUInt32BE(d.length);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(zlib.crc32(b) >>> 0);
		return Buffer.concat([len, b, crc]);
	};
	return (shade) => {
		const w = 240;
		const h = 180;
		const head = Buffer.alloc(13);
		head.writeUInt32BE(w, 0);
		head.writeUInt32BE(h, 4);
		head.set([8, 2, 0, 0, 0], 8);
		const raw = Buffer.alloc((w * 3 + 1) * h, shade);
		for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
		return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
	};
})();
const picture = async (entry, shade) => {
	await ada.request.post(`${BASE}${entry}/edit?/image`, { multipart: { file: { name: 'p.png', mimeType: 'image/png', buffer: png(shade) } }, headers: { origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' } });
	const html = await (await ada.request.get(BASE + entry)).text();
	return html.match(/theme-assets\/([a-f0-9]{16,64}\.png)/)?.[1];
};
const openFile = await picture(first, 90);
const privateFile = await picture(second, 160);
log(!!openFile && !!privateFile && openFile !== privateFile, 'two entries get a picture');
const key = first.split('/e/')[1];
const privateKey = second.split('/e/')[1];
await check('nothing is public until someone publishes it', async () => (await get(visitor, `/e/${key}`)) === 404 && (await get(visitor, `/media/${openFile}`)) === 404);
await check('someone without the permission cannot publish', async () => refused(await act(pat, `${first}?/publish`, [['on', 'true']])));
await open(ada, first);
await ada.click('button:has-text("Publish to public site")');
await ada.waitForSelector('text=On the public site.');
await check('a published entry opens for visitors, with its picture', async () => (await open(visitor, `/e/${key}`)) === 200 && (await get(visitor, `/media/${openFile}`)) === 200);
await shot(visitor, 'public-entry', true);
await check('a private entry, its picture and the member addresses do not', async () => {
	const statuses = await Promise.all([`/e/${privateKey}`, `/media/${privateFile}`].map((u) => get(visitor, u)));
	const member = await Promise.all([first, second, `${base}/theme-assets/${openFile}`, `${base}/pick.json`, `${base}/sidebar.json`].map(async (u) => (await visitor.request.get(BASE + u, { maxRedirects: 0 })).status()));
	return statuses.every((s) => s === 404) && member.every((s) => s === 401 || s === 303);
});
await check('no private entry is named in the public pages', async () => {
	const name = (await (await ada.request.get(BASE + second)).text()).match(/<h1[^>]*>([^<]+)</)[1].trim();
	const word = name.split(' ').at(-1);
	const pages = await Promise.all(['/', `/e/${key}`, '/k/character', `/search?q=${encodeURIComponent(word)}`, `/e/${key}/__data.json`].map(async (u) => (await visitor.request.get(BASE + u)).text()));
	return pages.every((t, i) => !t.replaceAll(i === 3 ? word : '\0', '').includes(i === 3 ? privateKey : name));
});
await open(visitor, '/');
await shot(visitor, 'public-front', true);
await check('Log in from an entry comes back to it, for someone who may read it', async () => {
	const p = await newPage();
	await open(p, `/e/${key}`);
	await p.getByRole('link', { name: 'Log in' }).click();
	await ready(p);
	await p.fill('#login', 'pat');
	await p.fill('#password', 'pat long passphrase');
	await Promise.all([p.waitForURL((u) => u.pathname !== '/login'), p.click('button.primary')]);
	return pathOf(p) === first;
});
await check('with the public site off, visitors keep only the front page', async () => {
	await open(ada, `${base}/configuration/general/public-site`);
	await shot(ada, 'public-site-settings', true);
	await ada.locator('input[name="enabled"]').uncheck();
	await ada.click('button:has-text("Save")');
	await ada.waitForSelector('text=Saved.');
	const off = (await get(visitor, `/e/${key}`)) === 404 && (await get(visitor, `/media/${openFile}`)) === 404 && (await get(visitor, '/')) === 200;
	await act(ada, `${base}/configuration/general/public-site?/save`, [['enabled', 'on'], ['showTagline', 'on'], ['showIntro', 'on']]);
	return off && (await get(visitor, `/e/${key}`)) === 200;
});
await open(visitor, '/');
await shot(visitor, 'public-front-full', true);

await browser.close();
console.log(failures ? `\n${failures} failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
