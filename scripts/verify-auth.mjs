// End-to-end check of accounts and sign-in: administrator setup, sign in,
// User Management (create, invite, search/filter/sort, disable, delete),
// redeeming an invitation, single-use links, player permissions, player
// preview and sign out.
// Usage: start the app on a NEW, empty data file with setup switched on, e.g.
//   LEDGER_DATA=/tmp/auth/ledger.json ADMIN_SETUP_ENABLED=true npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-auth.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/auth.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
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
const signIn = async (page, login, password) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', password);
	await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login') || u.search.includes('done'), { timeout: 15000 }).catch(() => {}), page.click('button.primary')]);
	await page.waitForLoadState('networkidle');
};

const ADMIN_PW = 'a long admin passphrase';
const PIP_PW = 'pips own secret words';

// ---- signed out: everything leads to sign in ----
const admin = await newPage();
await admin.goto(BASE);
await ready(admin);
await check('signed-out visitors land on the sign-in page', () => new URL(admin.url()).pathname === '/login');
await check('the sign-in page links to administrator setup while it is enabled', async () => (await admin.getByRole('link', { name: 'Create Administrator Account' }).count()) === 1);
await check('no public sign-up', async () => !(await admin.getByText(/sign ?up|register/i).count()));
await shot(admin, '1-login-setup-link');

// ---- administrator setup ----
await admin.click('text=Create Administrator Account');
await ready(admin);
await admin.fill('#username', 'ada');
await admin.fill('#email', 'ada@example.test');
await admin.fill('#password', ADMIN_PW);
await admin.fill('#confirm', ADMIN_PW + 'x');
await admin.click('button.primary');
await check('setup refuses passwords that do not match', async () => (await admin.locator('#e-confirm').innerText()).includes("don't match"));
await shot(admin, '2-setup-error');
await admin.fill('#password', ADMIN_PW);
await admin.fill('#confirm', ADMIN_PW);
await Promise.all([admin.waitForURL('**/login?done=setup'), admin.click('button.primary')]);
await check('setup ends on sign in with a confirmation', async () => (await admin.locator('.notice').innerText()).includes('Administrator account created'));
await admin.goto(`${BASE}/setup`);
await ready(admin);
await check('setup closes once an administrator exists', async () => (await admin.locator('.notice').innerText()).includes('already exists'));

// ---- sign in ----
await signIn(admin, 'ada', 'wrong password!!');
await check('a wrong password is refused without saying which part was wrong', async () => (await admin.locator('#login-error').innerText()).includes("don't match"));
await signIn(admin, 'ADA@example.test', ADMIN_PW);
const base = new URL(admin.url()).pathname.match(/^\/c\/[^/]+/)?.[0];
await check('signing in with the email address opens the campaign', () => !!base);
await check('the account box shows who is signed in', async () => (await admin.locator('.account').first().innerText()).includes('Administrator'));

// ---- User Management ----
await check('Configuration lists User Management for administrators', async () => (await admin.getByRole('link', { name: /User Management/ }).count()) > 0);
await admin.goto(`${BASE}${base}/settings/users`);
await ready(admin);
await check('the settings tabs include User Management', async () => (await admin.locator('.admin-tabs a').allInnerTexts()).includes('User Management'));
await check('the table has the eight columns', async () =>
	(await admin.locator('table.users thead th').allInnerTexts()).map((t) => t.replace(/[▲▼]/g, '').trim().toLowerCase()).join('|') === 'username|display name|email|role|status|created|last login|actions'
);
const createAccount = async (username, name, email, role = 'player') => {
	await admin.click('text=New account');
	await admin.fill('#new-username', username);
	await admin.fill('#new-name', name);
	await admin.fill('#new-email', email);
	await admin.selectOption('#new-role', role);
	await admin.click('text=Create and get invitation link');
	await admin.locator('.panel.link').waitFor();
	return admin.locator('.panel.link input.value').inputValue();
};
const pipLink = await createAccount('pip', 'Pip Tallow', 'pip@example.test');
await check('creating an account gives a one-time invitation link', () => /\/invite\/[A-Za-z0-9_-]{43}$/.test(pipLink));
await shot(admin, '3-user-management-link');
await createAccount('bea', 'Bea Marsh', 'bea@example.test');
await check('new accounts are Pending', async () => (await admin.locator('tr', { hasText: 'Pip Tallow' }).locator('.status').innerText()) === 'Pending');
await admin.fill('input[aria-label="Search accounts"]', 'marsh');
await admin.waitForTimeout(200);
await check('search narrows the table', async () => { const t = await admin.locator('table.users tbody tr').allInnerTexts(); if (t.length !== 1) console.log(t); return t.length === 1; });
await admin.fill('input[aria-label="Search accounts"]', '');
await admin.selectOption('.filters label:has-text("Role") select', 'admin');
await check('the role filter shows only administrators', async () => (await admin.locator('table.users tbody tr').allInnerTexts()).every((t) => t.includes('Administrator')));
await admin.selectOption('.filters label:has-text("Role") select', '');
await admin.click('th button:has-text("Username")');
await check('sorting by username flips the order', async () => (await admin.locator('table.users tbody tr td:first-child').first().innerText()).startsWith('pip'));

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
	return t.includes('pip') && t.includes('Pip Tallow') && t.includes('pip@example.test') && t.includes('Player');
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
await check('players have no User Management', async () => !(await pip.getByRole('link', { name: /User Management/ }).count()));
const r = await pip.goto(`${BASE}${base}/settings/users`);
await check('the User Management page answers 404 to players', () => r.status() === 404);
const post = await pip.request.post(`${BASE}${base}/settings/users?/create`, { form: { username: 'evil', name: 'Evil', email: 'e@example.test', role: 'admin' }, headers: { origin: BASE } });
await check('a player posting to the admin actions is refused', async () => post.status() === 404 || (await post.text()).includes('"status":404'));

// ---- admin sees the activation; disables Pip; Pip is signed out ----
await admin.goto(`${BASE}${base}/settings/users`);
await ready(admin);
await check('Pip is now Active with a last login', async () => {
	const row = admin.locator('tr', { hasText: 'Pip Tallow' });
	return (await row.locator('.status').innerText()) === 'Active' && !(await row.innerText()).includes('Never');
});
await check('the audit log records the invitation being redeemed', async () => (await admin.locator('.audit').innerText()).includes('Invitation redeemed: Pip Tallow'));
await check('you cannot disable or delete your own account', async () => {
	await admin.locator('tr', { hasText: 'ada@example.test' }).getByRole('button', { name: 'Manage' }).click();
	const panel = admin.locator('.manage-row');
	const ok = !(await panel.getByRole('button', { name: 'Disable' }).count()) && !(await panel.getByRole('button', { name: /Delete/ }).count()) && (await panel.locator('select[name=role]').isDisabled());
	await admin.locator('tr', { hasText: 'ada@example.test' }).getByRole('button', { name: 'Close' }).click();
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

await admin.goto(`${BASE}${base}/settings/users`);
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
const pr = await admin.goto(`${BASE}${base}/settings/users`);
await check('User Management is closed while previewing as a player', () => pr.status() === 404);
await admin.goto(`${BASE}${base}`);
await admin.getByRole('button', { name: 'Exit player preview' }).first().click();
await admin.waitForLoadState('networkidle');
await admin.getByRole('button', { name: 'Sign out' }).first().click();
await admin.waitForURL('**/login?done=signedout');
await check('signing out ends the session', async () => {
	await admin.goto(`${BASE}${base}`);
	return new URL(admin.url()).pathname === '/login';
});

// ---- phone ----
const phone = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await signIn(phone, 'ada', ADMIN_PW);
await phone.goto(`${BASE}${base}/settings/users`);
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
