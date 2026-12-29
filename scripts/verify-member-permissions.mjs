// End-to-end check of permissions for one member, in the order staff would do
// it: a role opens a directory to two members; a Deny set from Members shuts
// one of them out (page, address, search, sidebar data, pictures); an Allow on
// a restricted child lets them back into that one alone, without naming what
// surrounds it; clearing both returns them to the role. Then campaign-wide
// overrides, several roles, a synced child, accounts that may not manage
// access, and the audit log.
// Usage: start the app on a NEW, empty ledger, e.g.
//   LEDGER_DATA=/tmp/members/ledger.json DEMO_MODE=false INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-member-permissions.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/member-permissions.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = process.env.OUT ?? 'test-results/member-permissions';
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
const DIRS = `${base}/configuration/structure/directories`;

// ---- a role, three directories, an entry in each ----
await act(ada, `${ROLES}?/update`, [['id', 'everyone'], ['name', '@everyone']]);
const makeRole = async (name, permissions) => JSON.stringify(await act(ada, `${ROLES}?/create`, [['name', name], ...permissions.map((p) => ['permissions', p])])).match(/role-[\w-]+/)?.[0];
const general = await makeRole('General', []);
const scribe = await makeRole('Scribe', ['view_directory', 'edit_entries']);
const makeDir = async (name, parentId = '') => JSON.stringify(await act(ada, `${DIRS}?/create`, [['name', name], ['parentId', parentId], ['showIndex', 'on']])).match(/d-[a-f0-9]{8}/)?.[0];
const settlements = await makeDir('Settlements');
const vaults = await makeDir('Vaults', settlements);
const inns = await makeDir('Inns', settlements);
const deep = await makeDir('Deepworks', vaults);
const makeEntry = async (name, directoryId, body) => {
	const r = await act(ada, `${base}/new?/create`, [['kind', 'article'], ['name', name], ['summary', ''], ['body', body], ['visibility', 'members'], ['directoryId', directoryId]]);
	return r.location?.split('?')[0];
};
const inn = await makeEntry('Copper Kettle', inns, 'Serves lanternfish.');
const harbor = await makeEntry('Harbor Town', settlements, 'A quiet port. ((Copper Kettle)) is on the quay.');
const vault = await makeEntry('Vault Nine', vaults, 'Behind the third door.');
const abyss = await makeEntry('Lowest Stair', deep, 'Nobody comes back.');
log([general, scribe, settlements, vaults, inns, deep, inn, harbor, vault, abyss].every(Boolean), 'roles, directories and entries are created');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await ada.request.post(`${BASE}${harbor}/edit?/image`, { multipart: { file: { name: 'p.png', mimeType: 'image/png', buffer: png } }, headers: { origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' } });
const picture = (await (await ada.request.get(BASE + harbor)).text()).match(/theme-assets\/([a-f0-9]{16,64}\.(?:png|webp))/)?.[1];
log(!!picture, 'the entry in Settlements has a picture');

const override = (page, dir, type, id, perms) => act(page, `${DIRS}/${dir}?/override`, [['type', type], ['id', id], ...Object.entries(perms).map(([k, v]) => [`p-${k}`, v])]);
await override(ada, settlements, 'role', general, { view_directory: 'allow' });
await act(ada, `${DIRS}/${vaults}?/customize`, []);
await override(ada, vaults, 'role', general, { view_directory: 'deny' });
await act(ada, `${DIRS}/${deep}?/customize`, []);

// ---- people ----
const people = {};
const invite = async (username, name, roles) => {
	const r = await act(ada, `${ACC}?/create`, [['username', username], ['name', name], ['email', `${username}@example.test`], ['hours', '72'], ['type', 'standard_user'], ...roles.map((x) => ['roles', x])]);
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
};
const warden = await makeRole('Warden', ['manage_roles', 'view_directory']);
await invite('ann', 'Ann Reed', [general]);
await invite('ben', 'Ben Cole', [general]);
await invite('wes', 'Wes Hart', [warden]);
const { ann, ben, wes } = people;
await open(ada, ACC);
const ids = {};
for (const u of ['ada', 'ann', 'ben', 'wes']) ids[u] = await ada.evaluate((h) => [...document.querySelectorAll('tr')].find((r) => r.textContent.includes('@' + h))?.querySelector('[aria-controls]')?.getAttribute('aria-controls').replace(/^manage-/, ''), u);

/** Everything a member can reach, asked the way a browser and a script would. */
const world = async (page) => {
	const text = async (u) => (await page.request.get(BASE + u)).text();
	return {
		entries: Object.fromEntries(await Promise.all(Object.entries({ harbor, inn, vault, abyss }).map(async ([k, u]) => [k, (await get(page, u)) === 200]))),
		dirs: Object.fromEntries(await Promise.all(Object.entries({ settlements, inns, vaults, deep }).map(async ([k, d]) => [k, (await get(page, `${base}/w/${d}`)) === 200]))),
		search: (await Promise.all(['Harbor', 'lanternfish', 'Vault', 'Lowest'].map(async (q) => JSON.parse(await text(`${base}/search.json?q=${q}`)).hits.map((h) => h.ref.name)))).flat().sort().join(),
		sidebar: await text(`${base}/sidebar.json?dirs=${settlements},${inns},${vaults},${deep}`),
		pages: (await Promise.all([base, `${base}/w`, `${base}/k/article`, `${base}/search?q=e`, `${base}/relations`].map(text))).join('\n')
	};
};
const same = (a, b) => JSON.stringify([a.entries, a.dirs, a.search, a.sidebar]) === JSON.stringify([b.entries, b.dirs, b.search, b.sidebar]);
const fromRole = await world(ann);
await check('1. General opens Settlements (and the synced Inns) to both members, not the restricted Vaults', async () => {
	const b = await world(ben);
	return same(fromRole, b) && fromRole.entries.harbor && fromRole.entries.inn && !fromRole.entries.vault && !fromRole.entries.abyss;
});

// ---- 2. Deny for Ben, from Members ----
await ada.locator('tr', { hasText: '@ben' }).getByRole('button', { name: 'Manage' }).click();
await ada.getByRole('button', { name: 'View and edit permissions' }).click();
await ada.waitForSelector('#permissions');
await check('Members shows the result, the reason and the scope', async () => {
	const t = (await ada.locator('#permissions').innerText()).replace(/\s+/g, ' ');
	return /Can view — granted by General in Settlements/.test(t) && /Synced: uses the permissions of Settlements/.test(t) && /Campaign-wide/i.test(t) && /By directory/i.test(t);
});
await shot(ada, '1-members-permissions', true);
await ada.getByRole('link', { name: 'Set permissions for Ben Cole in Settlements' }).click();
await ada.waitForURL(`**/directories/${settlements}?member=*`);
await ready(ada);
await check('the link opens Directory Manager with that member picked', async () => (await ada.locator('.target[aria-pressed="true"]').innerText()).includes('Ben Cole') && (await ada.locator('.follow').innerText()).includes('Inns'));
await ada.locator('.perms label.deny', { has: ada.locator('input[name="p-view_directory"]') }).click();
await ada.click('button:has-text("Save permissions")');
await ada.waitForSelector('.perms .callout.ok');
await shot(ada, '2-directory-member-deny', true);
await check('Directory Manager says why', async () => (await ada.locator('.perms').innerText()).replace(/\s+/g, ' ').includes('Cannot view — denied by member override in Settlements'));
const denied = await world(ben);
await check('2. only Ben loses it: page, address, listing, search, sidebar data and names', async () => !Object.values(denied.entries).some(Boolean) && !Object.values(denied.dirs).some(Boolean) && denied.search === '' && denied.sidebar === '{"folders":{}}' && !/Settlements|Harbor Town|Copper Kettle|Inns|Vaults/.test(denied.pages) && same(await world(ann), fromRole));
await check('   and the picture on the entry', async () => (await get(ben, `${base}/theme-assets/${picture}`)) === 404 && (await get(ann, `${base}/theme-assets/${picture}`)) === 200);
await check('   and by posting to the entry directly', async () => refused(await act(ben, `${harbor}?/bookmark`, [])) && refused(await act(ben, `${harbor}?/text`, [['body', 'x']])));

// ---- 3. Allow for Ben on the restricted child ----
await override(ada, vaults, 'member', ids.ben, { view_directory: 'allow' });
const child = await world(ben);
await check('3. Allow on the restricted child opens that one alone', async () => child.entries.vault && child.dirs.vaults && !child.entries.harbor && !child.entries.abyss && !child.dirs.settlements && !child.dirs.deep && same(await world(ann), fromRole));
await check('   it is in the menu, one click away, and nothing around it is named', async () => {
	await open(ben, base);
	await ben.locator('nav a, aside a').filter({ hasText: 'Vaults' }).first().click();
	await ben.waitForURL(`**/w/**`);
	await ready(ben);
	const ok = await ben.getByRole('link', { name: /Vault Nine/ }).count();
	await shot(ben, '3-member-child-only');
	const html = await (await ben.request.get(BASE + vault)).text();
	return ok > 0 && !/Settlements|Harbor Town|Copper Kettle|Inns|Deepworks|Lowest Stair/.test(child.pages + html + (await ben.content()));
});

// ---- 4. clear, from Members ----
await open(ada, `${ACC}?member=${ids.ben}`);
await shot(ada, '4-members-exceptions', true);
await ada.getByRole('button', { name: 'Clear Ben Cole’s permissions in Settlements' }).click();
await ada.waitForSelector('text=Cleared Ben Cole’s permissions in Settlements.');
await ada.getByRole('button', { name: 'Clear Ben Cole’s permissions in Vaults' }).click();
await ada.waitForSelector('text=Cleared Ben Cole’s permissions in Vaults.');
await check('4. cleared, Ben is back to what the role gives', async () => same(await world(ben), fromRole));

// ---- campaign-wide, in the panel ----
const pick = (v, p) => ada.locator(`#permissions label.${v}`, { has: ada.locator(`input[name="p-${p}"]`) });
await pick('deny', 'view_directory').click();
await ada.locator('#permissions').getByRole('button', { name: 'Save permissions' }).click();
await ada.waitForSelector('text=Saved Ben Cole’s campaign-wide permissions.');
await check('a campaign-wide Deny closes every directory to Ben alone, and says so', async () => !Object.values((await world(ben)).dirs).some(Boolean) && same(await world(ann), fromRole) && (await ada.locator('#permissions').innerText()).replace(/\s+/g, ' ').includes('Cannot view — denied by member override, campaign-wide'));
await shot(ada, '5-campaign-wide-deny', true);
await override(ada, settlements, 'member', ids.ben, { view_directory: 'allow' });
await check('a directory Allow wins over the campaign-wide Deny', async () => { const w = await world(ben); return w.entries.harbor && w.entries.inn && !w.entries.vault; });
await override(ada, settlements, 'member', ids.ben, {});
await ada.getByRole('button', { name: 'Set all to Inherit' }).click();
await ada.waitForSelector('text=Cleared Ben Cole’s campaign-wide permissions');
await check('Set all to Inherit undoes it', async () => same(await world(ben), fromRole));

// ---- 5. several roles, a synced child, someone who can't manage access ----
await act(ada, `${ACC}?/roles`, [['id', ids.ben], ['roles', general], ['roles', scribe]]);
await check('5. two roles add up: Scribe can edit where General opens', async () => (await get(ben, `${harbor}/edit`)) === 200 && (await get(ann, `${harbor}/edit`)) !== 200);
await act(ada, `${ACC}?/permissions`, [['id', ids.ben], ['p-edit_entries', 'deny']]);
await check('   a Deny takes one permission from Ben, whichever role grants it', async () => (await get(ben, `${harbor}/edit`)) !== 200 && (await get(ben, harbor)) === 200);
await act(ada, `${ACC}?/permissions`, [['id', ids.ben], ['clear', '1']]);
await check('   a synced child refuses a setting of its own until it is customized', async () => {
	const no = await override(ada, inns, 'member', ids.ben, { view_directory: 'deny' });
	await open(ada, `${DIRS}/${inns}?member=${ids.ben}`);
	await shot(ada, '6-synced-child', true);
	await act(ada, `${DIRS}/${inns}?/customize`, []);
	const yes = await override(ada, inns, 'member', ids.ben, { view_directory: 'deny' });
	const w = await world(ben);
	return refused(no) && !refused(yes) && w.entries.harbor && !w.entries.inn;
});
await check('   an account without Manage Roles gets nowhere', async () => {
	const pages = await Promise.all([ACC, `${ACC}?member=${ids.ben}`, ROLES, DIRS, `${DIRS}/${settlements}`].map((u) => get(ann, u)));
	const posts = await Promise.all([act(ann, `${ACC}?/permissions`, [['id', ids.ann], ['p-edit_entries', 'allow']]), act(ann, `${ACC}?/clearDirectory`, [['id', ids.ben], ['directory', inns]]), override(ann, settlements, 'member', ids.ann, { edit_entries: 'allow' })]);
	return pages.every((s) => s === 404) && posts.every(refused);
});
await check('   someone with Manage Roles can’t raise themselves, touch the Master User, or give what they lack', async () => {
	const r = await Promise.all([
		act(wes, `${ACC}?/permissions`, [['id', ids.wes], ['p-delete_entries', 'allow']]),
		act(wes, `${ACC}?/permissions`, [['id', ids.ada], ['p-view_directory', 'deny']]),
		act(wes, `${ACC}?/permissions`, [['id', ids.ann], ['p-delete_entries', 'allow']]),
		// Administrator is never set for one member, whoever asks
		act(ada, `${ACC}?/permissions`, [['id', ids.ann], ['p-administrator', 'allow']])
	]);
	return r.every(refused);
});
await check('every change is in the audit log', async () => {
	await open(ada, `${base}/configuration/users/audit-log`);
	const t = await ada.locator('main').innerText();
	await shot(ada, '7-audit-log');
	return /Member permissions changed/.test(t) && /View Directory: inherit → deny/.test(t) && /Settlements: Ben Cole: deny View Directory/.test(t) && /Settlements: Ben Cole: inherit everything/.test(t);
});
await open(ada, `${ROLES}?role=${general}`);
await check('a role lists where it can go', async () => (await ada.locator('.dirs').innerText()).replace(/\s+/g, ' ').includes('Can view — granted by General in Settlements'));
await shot(ada, '8-role-directories', true);
const phone = await newPage({ viewport: { width: 390, height: 844 }, storageState: await ada.context().storageState() });
await open(phone, `${ACC}?member=${ids.ben}`);
await check('on a phone the section fits the screen', async () => phone.evaluate(() => [...document.querySelectorAll('#permissions, #permissions *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
await phone.locator('#permissions').scrollIntoViewIfNeeded();
await shot(phone, '9-phone-permissions');

await browser.close();
console.log(failures ? `\n${failures} failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
