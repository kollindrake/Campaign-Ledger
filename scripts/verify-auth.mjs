// End-to-end check of accounts and sign-in: Master User setup, sign in,
// Accounts & Roles (create, invite, search/filter/sort, disable, delete),
// redeeming an invitation, single-use links, player permissions, player
// preview and sign out.
// Usage: start the app on a NEW, empty data file with setup switched on, e.g.
//   LEDGER_DATA=/tmp/auth/ledger.json INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-auth.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/auth.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
// the server must be started with the same INITIAL_SETUP_TOKEN (the /setup code)
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = 'test-results/auth';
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
	const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, ...opts });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
// Two-factor: the Master User always has it; it sets it up right after setup.
// Secrets are kept per username so later sign-ins can make codes; a code is
// accepted once, so wait for the next 30-second step when needed.
const secrets = new Map();
const lastStep = new Map();
async function totpCode(who) {
	let step = Math.floor(Date.now() / 30000);
	if (lastStep.get(who) === step) {
		await new Promise((r) => setTimeout(r, (step + 1) * 30000 - Date.now() + 200));
		step = Math.floor(Date.now() / 30000);
	}
	lastStep.set(who, step);
	return new TOTP({ secret: Secret.fromBase32(secrets.get(who)), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
}
const after = (page) => page.waitForURL((u) => !u.pathname.startsWith('/login') || u.search.includes('done'), { timeout: 15000 }).catch(() => {});
const enroll = async (page, who) => {
	await ready(page);
	await page.click('text=Type a key instead');
	secrets.set(who, (await page.locator('code.key').innerText()).replace(/\s/g, ''));
	await page.fill('#code', await totpCode(who));
	await page.click('button.primary');
	await page.waitForSelector('text=Save your recovery codes');
	await Promise.all([page.waitForURL((u) => u.pathname !== '/account/two-factor'), page.click("text=I've saved them, continue")]);
	await page.waitForLoadState('networkidle');
};
const signIn = async (page, login, password) => {
	const who = login.toLowerCase().split('@')[0];
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', password);
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login') || u.search.includes('done') || u.pathname === '/login/mfa', { timeout: 15000 }).catch(() => {}), page.click('button.primary')]);
	await page.waitForLoadState('networkidle');
	if (new URL(page.url()).pathname === '/login/mfa') {
		await ready(page);
		await page.fill('#code', await totpCode(who));
		await Promise.all([after(page), page.click('button.primary')]);
		await page.waitForLoadState('networkidle');
	}
	if (new URL(page.url()).pathname === '/account/two-factor') await enroll(page, who);
};

const ADMIN_PW = 'a long admin passphrase';
const PIP_PW = 'pips own secret words';

// ---- signed out: everything leads to sign in ----
const admin = await newPage();
await admin.goto(BASE);
await ready(admin);
await check('signed-out visitors land on the public front page', () => new URL(admin.url()).pathname === '/');
await admin.goto(`${BASE}/c/anything`);
await ready(admin);
await check('campaign pages lead to the sign-in page', () => new URL(admin.url()).pathname === '/login');
await check('the sign-in page links to Master User setup while it is enabled', async () => (await admin.getByRole('link', { name: 'Create Master User Account' }).count()) === 1);
await check('no public sign-up', async () => !(await admin.getByText(/sign ?up|register/i).count()));
await shot(admin, '1-login-setup-link');

// ---- Master User setup ----
await admin.click('text=Create Master User Account');
await ready(admin);
await admin.waitForURL('**/setup');
await check('setup asks for the one-time code from the server log', async () => (await admin.locator('#code').inputValue({ timeout: 5000 })) === '');
await admin.fill('#code', 'WRONG-CODE-0000-0000-0000');
await admin.fill('#username', 'ada');
await admin.fill('#email', 'ada@example.test');
await admin.fill('#password', ADMIN_PW);
await admin.fill('#confirm', ADMIN_PW);
await admin.click('button.primary');
await check('setup refuses a wrong setup code', async () => (await admin.locator('#e-code').innerText()).includes("isn't right"));
await admin.fill('#code', SETUP_CODE);
await admin.fill('#username', 'ada');
await admin.fill('#email', 'ada@example.test');
await admin.fill('#password', ADMIN_PW);
await admin.fill('#confirm', ADMIN_PW + 'x');
await admin.click('button.primary');
await check('setup refuses passwords that do not match', async () => (await admin.locator('#e-confirm').innerText()).includes("don't match"));
await shot(admin, '2-setup-error');
await admin.fill('#password', ADMIN_PW);
await admin.fill('#confirm', ADMIN_PW);
await Promise.all([admin.waitForURL('**/account/two-factor'), admin.click('button.primary')]);
await ready(admin);
await check('setup signs the Owner in and goes straight to two-factor setup', async () => (await admin.locator('h1').innerText()).toLowerCase().includes('two-factor'));
await admin.goto(`${BASE}/c/anything`);
await check('the Owner cannot skip two-factor setup', () => new URL(admin.url()).pathname === '/account/two-factor');
await enroll(admin, 'ada');
await check('after two-factor setup the Owner opens the campaign', () => /^\/c\//.test(new URL(admin.url()).pathname));
await admin.getByRole('button', { name: 'Sign out' }).first().click();
await admin.waitForURL('**/login?done=signedout');
await ready(admin);
await check('the setup link is gone once the Owner exists', async () => !(await admin.getByRole('link', { name: 'Create Master User Account' }).count()));
await admin.goto(`${BASE}/setup?code=${SETUP_CODE}`);
await ready(admin);
await check('setup closes once the Owner exists', async () => (await admin.locator('.notice').innerText()).includes('already exists'));

// ---- sign in ----
await signIn(admin, 'ada', 'wrong password!!');
await check('a wrong password is refused without saying which part was wrong', async () => (await admin.locator('#login-error').innerText()).includes("don't match"));
await signIn(admin, 'ADA@example.test', ADMIN_PW);
const base = new URL(admin.url()).pathname.match(/^\/c\/[^/]+/)?.[0];
await check('signing in with the email address opens the campaign', () => !!base);
await check('the account box shows who is signed in', async () => (await admin.locator('.account').first().innerText()).includes('Master User'));

// ---- Accounts & Roles ----
await check('the sidebar has one Campaign Settings entry for the Owner', async () => (await admin.locator('aside').getByRole('link', { name: 'Campaign Settings' }).count()) === 1);
await admin.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(admin);
await check('Campaign Settings has an Accounts & Roles category with Members, Roles, Security and Audit Log', async () =>
	(await admin.locator('nav.cats a').allInnerTexts()).includes('Accounts & Roles') && (await admin.locator('nav.tabs a').allInnerTexts()).join('|') === 'Members|Roles|Security|Audit Log'
);
await check('the table has the columns the spec lists', async () =>
	(await admin.locator('table.users thead th').allInnerTexts()).map((t) => t.replace(/[▲▼]/g, '').trim().toLowerCase()).join('|') === 'member|account type|roles|status|2fa|last login|actions'
);
const createAccount = async (username, name, email, role = null) => {
	await admin.click('text=New account');
	await admin.fill('#new-username', username);
	await admin.fill('#new-name', name);
	await admin.fill('#new-email', email);
	if (role) await admin.getByLabel(role, { exact: true }).check();
	await admin.click('text=Create and get invitation link');
	await admin.locator('.panel.link', { hasText: `Created ${name}` }).waitFor();
	return admin.locator('.panel.link input.value').inputValue();
};
const pipLink = await createAccount('pip', 'Pip Tallow', 'pip@example.test');
await check('creating an account gives a one-time invitation link', () => /\/invite\/[A-Za-z0-9_-]{43}$/.test(pipLink));
await shot(admin, '3-user-management-link');
await createAccount('bea', 'Bea Marsh', 'bea@example.test');
const gilLink = await createAccount('gil', 'Gil Ashby', 'gil@example.test', 'Assistant Game Master');
await check('roles show by name', async () => (await admin.locator('tr', { hasText: 'Gil Ashby' }).innerText()).includes('Assistant Game Master'));
await check('the Master User row says so, with 2FA required and enabled', async () => { const t = await admin.locator('tr', { hasText: 'ada' }).first().innerText(); return t.includes('Master User') && t.includes('Enabled'); });
await check('new accounts are Pending', async () => (await admin.locator('tr', { hasText: 'Pip Tallow' }).locator('.status').innerText()) === 'Pending');
await admin.fill('input[aria-label="Search accounts"]', 'marsh');
await admin.waitForTimeout(200);
await check('search narrows the table', async () => { const t = await admin.locator('table.users tbody tr').allInnerTexts(); if (t.length !== 1) console.log(t); return t.length === 1; });
await admin.fill('input[aria-label="Search accounts"]', '');
await admin.selectOption('.filters label:has-text("Type") select', 'master_user');
await check('the type filter shows only the Master User', async () => {
	const rows = await admin.locator('table.users tbody tr').allInnerTexts();
	return rows.length === 1 && rows[0].includes('ada');
});
await admin.selectOption('.filters label:has-text("Type") select', '');
await admin.click('th button:has-text("Member")');
await check('sorting by member flips the order', async () => (await admin.locator('table.users tbody:last-of-type tr:not(.group-row) td:first-child').first().innerText()).includes('Pip Tallow'));

// ---- regenerate: the first link for Bea stops working ----
await admin.locator('tr', { hasText: 'Bea Marsh' }).getByRole('button', { name: 'Manage' }).click();
await admin.getByRole('button', { name: 'Regenerate invitation' }).click();
await admin.getByText('previous link no longer works').waitFor({ timeout: 10000 }).catch(() => {});
await check('regenerating says the previous link no longer works', async () => (await admin.locator('.panel.link').innerText()).includes('previous link no longer works'));

// ---- the player redeems their invitation ----
const pip = await newPage();
await pip.goto(pipLink);
await ready(pip);
await check('the invitation shows the account it is for', async () => {
	const t = await pip.locator('.facts').innerText();
	return t.includes('pip') && t.includes('Pip Tallow') && t.includes('pip@example.test') && t.includes('Standard User');
});
await shot(pip, '4-invite');
await pip.fill('#password', 'short');
await pip.fill('#confirm', 'short');
await check('the invitation page enforces the password rules', () => pip.locator('#password').evaluate((el) => el.validity.tooShort));
await pip.fill('#password', PIP_PW);
await pip.fill('#confirm', PIP_PW);
await Promise.all([pip.waitForURL('**/login?done=activated'), pip.click('button.primary')]);
await check('activation ends on sign in', async () => (await pip.locator('.notice').innerText()).includes('Your account is ready'));
await pip.goto(pipLink);
await ready(pip);
await check('the invitation link works only once', async () => (await pip.locator('.notice.bad').innerText()).includes('already been used'));
await signIn(pip, 'pip', PIP_PW);
await check('the player can sign in and opens the campaign', () => new URL(pip.url()).pathname.startsWith(base));
await check('players have no Accounts & Roles', async () => !(await pip.getByRole('link', { name: /Accounts & Roles/ }).count()));
const r = await pip.goto(`${BASE}${base}/configuration/users/accounts`);
await check('the Accounts & Roles page answers 404 to players', () => r.status() === 404);
const post = await pip.request.post(`${BASE}${base}/configuration/users/accounts?/create`, { form: { username: 'evil', name: 'Evil', email: 'e@example.test', type: 'operator_user', confirmOperator: 'on' }, headers: { origin: BASE } });
await check('a player posting to the admin actions is refused', async () => post.status() === 404 || (await post.text()).includes('"status":404'));

// ---- admin sees the activation; disables Pip; Pip is signed out ----
await admin.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(admin);
await check('Pip is now Active with a last login', async () => {
	const row = admin.locator('tr', { hasText: 'Pip Tallow' });
	return (await row.locator('.status').innerText()) === 'Active' && !(await row.innerText()).includes('Never');
});
await admin.goto(`${BASE}${base}/configuration/users/audit-log`);
await ready(admin);
await check('the audit log records the invitation being redeemed', async () => (await admin.locator('.audit').innerText()).includes('Invitation redeemed: Pip Tallow'));
await check('the audit log names who did it, with their role', async () => {
	const t = await admin.locator('.audit').innerText();
	return t.includes('by Pip Tallow (Standard User)') && t.includes('by ada (Master User)') && t.includes('Master User account');
});
await admin.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(admin);
await check('you cannot change the role of, suspend, disable or delete your own account', async () => {
	await admin.locator('tr', { hasText: 'ada' }).first().getByRole('button', { name: /Manage|View/ }).click();
	const panel = admin.locator('.manage-row');
	const ok = !(await panel.getByRole('button', { name: 'Disable' }).count()) && !(await panel.getByRole('button', { name: /Delete/ }).count()) && !(await panel.locator('select[name=type]').count()) && !(await panel.getByRole('button', { name: 'Suspend' }).count());
	await admin.locator('tr', { hasText: 'ada' }).first().getByRole('button', { name: 'Close' }).click();
	return ok;
});
await admin.locator('tr', { hasText: 'Pip Tallow' }).getByRole('button', { name: 'Manage' }).click();
await shot(admin, '5-manage-panel');
await admin.getByRole('button', { name: 'Disable' }).click();
await admin.locator('.panel.ok').waitFor();
await check('disabling says the player was signed out everywhere', async () => (await admin.locator('.panel.ok').innerText()).includes('signed out everywhere'));
await pip.goto(`${BASE}${base}`);
await check('a disabled player is signed out on their next request', () => new URL(pip.url()).pathname === '/login');
await signIn(pip, 'pip', PIP_PW);
await check('a disabled player cannot sign in', async () => (await pip.locator('#login-error').innerText()).includes('disabled'));

// ---- reactivate, reset password, delete ----
await admin.getByRole('button', { name: 'Reactivate' }).click();
await admin.locator('.panel.ok').waitFor();
await admin.locator('tr', { hasText: 'Pip Tallow' }).getByRole('button', { name: 'Manage' }).click().catch(() => {});
if (!(await admin.getByRole('button', { name: 'Reset password' }).count())) await admin.locator('tr', { hasText: 'Pip Tallow' }).getByRole('button', { name: 'Manage' }).click();
await admin.getByRole('button', { name: 'Reset password' }).click();
await admin.locator('.panel.link').waitFor();
const resetLink = await admin.locator('.panel.link input.value').inputValue();
await pip.goto(resetLink);
await ready(pip);
await check('a reset link asks for a new password', async () => (await pip.locator('h1').innerText()).includes('new password'));
await pip.fill('#password', PIP_PW + ' two');
await pip.fill('#confirm', PIP_PW + ' two');
await Promise.all([pip.waitForURL('**/login?done=reset'), pip.click('button.primary')]);
await signIn(pip, 'pip', PIP_PW + ' two');
await check('the new password works', () => new URL(pip.url()).pathname.startsWith(base));

await admin.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(admin);
await admin.locator('tr', { hasText: 'Bea Marsh' }).getByRole('button', { name: 'Manage' }).click();
await admin.getByRole('button', { name: 'Delete' }).click();
await admin.fill('input[name=confirm]', 'bea');
await admin.getByRole('button', { name: 'Delete account' }).click();
await admin.locator('.panel.ok').waitFor();
await check('deleting removes the account', async () => !(await admin.locator('tr', { hasText: 'Bea Marsh' }).count()));

// ---- player preview and sign out ----
await admin.goto(`${BASE}${base}`);
await ready(admin);
await admin.getByRole('button', { name: 'Preview as player' }).first().click();
await admin.waitForLoadState('networkidle');
await check('Preview as player shows the campaign with player permissions', async () => (await admin.locator('.player-preview').count()) === 1);
const pr = await admin.goto(`${BASE}${base}/configuration/users/accounts`);
await check('Accounts & Roles is closed while previewing as a player', () => pr.status() === 404);
await admin.goto(`${BASE}${base}`);
await admin.getByRole('button', { name: 'Exit player preview' }).first().click();
await admin.waitForLoadState('networkidle');
await admin.getByRole('button', { name: 'Sign out' }).first().click();
await admin.waitForURL('**/login?done=signedout');
await check('signing out ends the session', async () => {
	await admin.goto(`${BASE}${base}`);
	return new URL(admin.url()).pathname === '/login';
});

// ---- an Assistant Game Master: content yes, configuration and accounts no ----
const gil = await newPage();
await gil.goto(gilLink);
await ready(gil);
await gil.fill('#password', 'gils assistant words');
await gil.fill('#confirm', 'gils assistant words');
await Promise.all([gil.waitForURL('**/login?done=activated'), gil.click('button.primary')]);
await signIn(gil, 'gil', 'gils assistant words');
await check('an Assistant Game Master signs in to the campaign', () => new URL(gil.url()).pathname.startsWith(base));
await check('they see Campaign Settings in the sidebar, and only its Structure category', async () => {
	const side = await gil.locator('aside').innerText();
	if (!side.includes('Campaign Settings') || side.includes('Accounts & Roles') || side.includes('Integrations')) return false;
	await gil.goto(`${BASE}${base}/configuration`);
	await ready(gil);
	return (await gil.locator('nav.cats a').allInnerTexts()).join('|') === 'Structure' && new URL(gil.url()).pathname.endsWith('/configuration/structure/directories');
});
for (const p of [
	'settings',
	'settings/integrations',
	'appearance',
	'appearance/homepage',
	'foundry',
	'settings/users',
	'configuration/general/campaign',
	'configuration/general/dashboard',
	'configuration/appearance/theme',
	'configuration/appearance/navigation',
	'configuration/users/permissions',
	'configuration/users/roles',
	'configuration/general/public-site',
	'configuration/users/audit-log',
	'configuration/integrations/players',
	'configuration/integrations/webhooks'
]) {
	const res = await gil.goto(`${BASE}${base}/${p}`);
	await check(`/${p} answers 404 to an Assistant Game Master`, () => res.status() === 404);
}
const dm = await gil.goto(`${BASE}${base}/configuration/structure/directories`);
await check('Directory Manager opens for an Assistant Game Master', () => dm.status() === 200);
const nw = await gil.goto(`${BASE}${base}/new`);
await check('an Assistant Game Master can write entries', () => nw.status() === 200);
const esc = await gil.request.post(`${BASE}${base}/configuration/users/accounts?/update`, { form: { id: 'x', username: 'gil', name: 'Gil', email: 'gil@example.test', type: 'operator_user', confirmOperator: 'on' }, headers: { origin: BASE } });
await check('an Assistant Game Master cannot promote anyone through the API', async () => esc.status() === 404 || (await esc.text()).includes('"status":404'));
await shot(gil, '7-assistant-gm');

// ---- phone ----
const phone = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await signIn(phone, 'ada', ADMIN_PW);
await phone.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(phone);
await check('no horizontal scrolling on a phone', () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await shot(phone, '6-phone-users', true);

// ---- rate limiting (last: it locks the account for a while) ----
const brute = await newPage();
let limited = false;
for (let i = 0; i < 10 && !limited; i++) {
	await signIn(brute, 'pip', `guess number ${i}!!`);
	limited = (await brute.locator('#login-error').innerText().catch(() => '')).includes('Too many attempts');
}
await check('repeated wrong passwords are rate limited', () => limited);

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
