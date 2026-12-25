// End-to-end check of account security: Master User setup with mandatory
// two-factor, sign-in with a code and a recovery code, the account tabs,
// password rules (8 characters, no silent truncation), sessions, replacing the
// authenticator, the Security settings tab, invitations for each role,
// optional and enforced two-factor (per account and per role), an admin
// two-factor reset, suspension, refusing privilege escalation and two-factor
// bypass through direct requests, and the progressive sign-in pause.
// Usage: start the app on a NEW, empty data file with setup switched on, e.g.
//   LEDGER_DATA=/tmp/sec/ledger.json INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=verify-setup-code-0000 npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-security.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/security.
// Takes a few minutes: a code is accepted once, so some steps wait for the
// next 30-second step.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
// the server must be started with the same INITIAL_SETUP_TOKEN (the /setup code)
const SETUP_CODE = process.env.INITIAL_SETUP_TOKEN ?? 'verify-setup-code-0000';
const OUT = 'test-results/security';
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
	const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, ...opts });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => log(false, `page error: ${e.message}`));
	return page;
};
const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.hydrated === 'true');
const shot = (page, name, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
const path = (page) => new URL(page.url()).pathname;

// One authenticator secret per account; a code is accepted once, so wait for
// the next 30-second step when this account already used the current one.
const secrets = new Map();
const lastStep = new Map();
async function code(who) {
	let step = Math.floor(Date.now() / 30000);
	if (lastStep.get(who) === step) {
		await new Promise((r) => setTimeout(r, (step + 1) * 30000 - Date.now() + 200));
		step = Math.floor(Date.now() / 30000);
	}
	lastStep.set(who, step);
	return new TOTP({ secret: Secret.fromBase32(secrets.get(who)), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
}
const submitLogin = async (page, login, password) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', password);
	await Promise.all([page.waitForURL((u) => u.pathname !== '/login' || u.search.includes('done'), { timeout: 15000 }).catch(() => {}), page.click('button.primary')]);
	await page.waitForLoadState('load');
};
/** On /account/two-factor: read the key, confirm a code, return the recovery codes. */
const enroll = async (page, who) => {
	await ready(page);
	await page.click('text=Type a key instead');
	secrets.set(who, (await page.locator('code.key').innerText()).replace(/\s/g, ''));
	lastStep.delete(who);
	await page.fill('#code', await code(who));
	await page.click('button.primary');
	await page.waitForSelector('text=Save your recovery codes');
	const codes = await page.locator('ol.codes code').allInnerTexts();
	await Promise.all([page.waitForURL((u) => u.pathname !== '/account/two-factor'), page.click("text=I've saved them, continue")]);
	await page.waitForLoadState('load');
	return codes;
};
/** Sign in, answering the code step and the forced setup when they come. */
const signIn = async (page, who, password) => {
	await submitLogin(page, who, password);
	if (path(page) === '/login/mfa') {
		await ready(page);
		await page.fill('#code', await code(who));
		await Promise.all([page.waitForURL((u) => u.pathname !== '/login/mfa', { timeout: 15000 }).catch(() => {}), page.click('button.primary')]);
		await page.waitForLoadState('load');
	}
};
// A form action called directly, the way a script would: JSON in and out.
const act = async (page, url, form) => {
	const res = await page.request.post(url, { form, headers: { origin: BASE, 'x-sveltekit-action': 'true', accept: 'application/json' }, maxRedirects: 0 });
	const text = await res.text();
	try {
		return { status: res.status(), ...JSON.parse(text) };
	} catch {
		return { status: res.status(), type: 'text', text };
	}
};
const refused = (r) => r.type !== 'success' && r.type !== 'redirect';

const PW = 'a long owner passphrase';

// ---- Master User setup with the password rules ----
const gm = await newPage();
await gm.goto(`${BASE}/setup?code=${SETUP_CODE}`);
await ready(gm);
await check('setup is for the Master User', async () => (await gm.locator('h1').innerText()).includes('Master User'));
await gm.fill('#username', 'ada');
await gm.fill('#email', 'ada@example.test');
await gm.fill('#password', 'password123');
await gm.fill('#confirm', 'password123');
await gm.click('button.primary');
await check('setup refuses a common password', async () => (await gm.locator('#e-password').innerText()).includes('too common'));
await check('the password field has a Show button that reveals it', async () => {
	await gm.locator('#password + .toggle').click();
	return (await gm.locator('#password').getAttribute('type')) === 'text' && (await gm.locator('#password').getAttribute('autocomplete')) === 'new-password';
});
await gm.fill('#password', 'seven77');
await check('the minimum length is 8, and the page counts what is missing', async () =>
	(await gm.locator('#password').getAttribute('minlength')) === '8' && (await gm.locator('p.live').innerText()).includes('1 more character needed (at least 8)')
);
await check('the server refuses 7 characters too', async () => {
	const r = await act(gm, `${BASE}/setup`, { code: SETUP_CODE, username: 'ada', email: 'ada@example.test', password: 'Zq7!wb3', confirm: 'Zq7!wb3' });
	return refused(r) && JSON.stringify(r).includes('at least 8');
});
await check('a long password is not cut short: no maxlength on the field', async () => (await gm.locator('#password').getAttribute('maxlength')) === null);
await gm.fill('#password', PW);
await gm.fill('#confirm', PW);
await Promise.all([gm.waitForURL('**/account/two-factor'), gm.click('button.primary')]);

// ---- mandatory two-factor for the Owner, straight after setup ----
await check('setup signs the Owner in and goes straight to two-factor setup', () => path(gm) === '/account/two-factor');
await ready(gm);
await check('the setup shows a QR code', async () => (await gm.locator('figure.qr svg').count()) === 1);
await gm.click('text=Type a key instead');
secrets.set('ada', (await gm.locator('code.key').innerText()).replace(/\s/g, ''));
await check('the manual key is a base32 secret', () => /^[A-Z2-7]{32}$/.test(secrets.get('ada')));
await shot(gm, '1-two-factor-setup', true);
await gm.goto(`${BASE}/c/anything`);
await check('nothing else opens until two-factor is set up', () => path(gm) === '/account/two-factor');
await check('there is no way to skip it', async () => !(await gm.getByText(/skip|later/i).count()));
const bypass = await gm.request.get(`${BASE}/c/anything`, { maxRedirects: 0, headers: { accept: 'application/json' } });
await check('a direct request without two-factor set up is refused', () => bypass.status() === 403);
await ready(gm);
await gm.click('text=Type a key instead');
secrets.set('ada', (await gm.locator('code.key').innerText()).replace(/\s/g, ''));
await gm.fill('#code', '000000');
await gm.click('button.primary');
await check('a wrong code is refused', async () => (await gm.locator('#tf-error').innerText()).includes("isn't right"));
await gm.fill('#code', await code('ada'));
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
const recovery = await gm.locator('ol.codes code').allInnerTexts();
await check('ten recovery codes are shown once', () => recovery.length === 10 && recovery.every((c) => /^[0-9a-z]{4}(-[0-9a-z]{4}){3}$/.test(c)));
await shot(gm, '2-recovery-codes', true);
await Promise.all([gm.waitForURL((u) => u.pathname.startsWith('/c/')), gm.click("text=I've saved them, continue")]);
const base = path(gm).match(/^\/c\/[^/]+/)[0];
await gm.goto(`${BASE}${base}/profile/security`);
await ready(gm);
await check('the Security tab says the Owner always uses two-factor', async () => (await gm.getByText('The Master User always uses two-factor sign-in').count()) === 1 && !(await gm.getByText('Turn off two-factor sign-in').count()));
await check('the account page has four tabs', async () => (await gm.locator('nav.tabs a').allInnerTexts()).join('|') === 'Profile|Security|Sessions|Preferences');
await check('turning it off directly is refused for the Owner', async () => {
	const r = await act(gm, `${BASE}${base}/profile/security?/disableMfa`, { current: PW, code: '000000' });
	return refused(r) && JSON.stringify(r).includes('required');
});
await shot(gm, '3-security-tab', true);

// ---- sign in again with a code, then a recovery code ----
const second = await newPage();
await submitLogin(second, 'ada', PW);
await check('signing in asks for a code', () => path(second) === '/login/mfa');
await ready(second);
await second.fill('#code', '123456');
await second.click('button.primary');
await check('a wrong code at sign-in is refused', async () => (await second.locator('#code-error').innerText()).includes("isn't right"));
await second.fill('#code', await code('ada'));
await Promise.all([second.waitForURL((u) => u.pathname.startsWith('/c/')), second.click('button.primary')]);
await check('the right code signs in', () => path(second).startsWith('/c/'));
await check('a failed-attempt notice is shown after signing in', async () => (await second.locator('.signin-notice').innerText()).includes('failed sign-in'));
await shot(second, '4-signin-notice');

const third = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' });
await submitLogin(third, 'ada', PW);
await ready(third);
await third.click('text=Use a recovery code');
await third.fill('#code', recovery[0].toUpperCase());
await Promise.all([third.waitForURL((u) => u.pathname.startsWith('/c/')), third.click('button.primary')]);
await check('a recovery code signs in', () => path(third).startsWith('/c/'));
const reuse = await newPage();
await submitLogin(reuse, 'ada', PW);
await ready(reuse);
await reuse.click('text=Use a recovery code');
await reuse.fill('#code', recovery[0]);
await reuse.click('button.primary');
await check('a recovery code works only once', async () => path(reuse) === '/login/mfa' && (await reuse.locator('#code-error').innerText()).length > 0);
await reuse.close();
await third.goto(`${BASE}${base}/profile/sessions`);
await ready(third);
await check('no horizontal page scroll on a phone', () => third.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await shot(third, '5-phone-sessions', true);

// ---- sessions ----
await second.goto(`${BASE}${base}/profile/sessions`);
await ready(second);
const rows = () => second.locator('tbody tr');
await check('the Sessions tab lists device, address, times and marks this session', async () => {
	const head = (await second.locator('thead th').allInnerTexts()).slice(0, 6).join('|');
	return head === 'Device|IP address|Signed in|Last active|Expires|Status' && (await rows().count()) >= 2 && (await second.locator('tr.current').innerText()).includes('This session');
});
await check('the phone session is recognised', async () => (await second.locator('tbody').innerText()).includes('Safari on iOS'));
await shot(second, '6-sessions', true);
await second.click('text=Sign out all other sessions');
await second.waitForSelector('text=/Signed out \\d+ other session/');
await check('sign out all others leaves only this session', async () => (await rows().count()) === 1);
await third.reload();
await check('the signed-out phone is sent to sign in', () => path(third) === '/login');

// ---- password change: password and code ----
await second.goto(`${BASE}${base}/profile/security`);
await ready(second);
await check('changing the password asks for a code as well', async () => (await second.locator('#password-code').count()) === 1);
await second.fill('#pw-current', PW);
await second.fill('#pw-new', 'qwertyuiop');
await second.fill('#pw-confirm', 'qwertyuiop');
await second.fill('#password-code', '000000');
await second.click('text=Change password');
await check('a keyboard run is refused', () => second.waitForSelector('#pw-new-e', { timeout: 10000 }).then(async (e) => (await e.innerText()).includes('sequence')));
await second.fill('#pw-current', 'not my password');
await second.fill('#pw-new', 'another long passphrase');
await second.fill('#pw-confirm', 'another long passphrase');
await second.fill('#password-code', await code('ada'));
await second.click('text=Change password');
await check('changing the password needs the current one', () => second.waitForSelector('#pw-current-e', { timeout: 10000 }).then(async (e) => (await e.innerText()).includes("isn't your current password")));
await second.fill('#pw-current', PW);
await second.fill('#pw-new', 'another long passphrase');
await second.fill('#pw-confirm', 'another long passphrase');
await second.fill('#password-code', '000000');
await second.click('text=Change password');
await check('changing the password needs a right code', () => second.waitForSelector('#password-code-e', { timeout: 10000 }).then(async (e) => (await e.innerText()).includes("isn't right")));
await second.fill('#pw-current', PW);
await second.fill('#pw-new', 'another long passphrase');
await second.fill('#pw-confirm', 'another long passphrase');
await second.fill('#password-code', await code('ada'));
await second.click('text=Change password');
await check('the password changes with the password and a code', async () => (await second.locator('.flash').innerText()).includes('Password changed'));
const PW2 = 'another long passphrase';
await check('recent activity lists the security events', async () => {
	const t = await second.locator('ol.activity').innerText();
	return t.includes('Password changed') && t.includes('Recovery code used') && t.includes('Failed sign-in attempt');
});

// ---- replace the authenticator ----
await second.click('text=Replace authenticator app');
await second.waitForURL('**/account/two-factor?replace=1**');
await ready(second);
await check('replacing asks for the password and a code from the current app', async () => (await second.locator('#current').count()) === 1 && (await second.locator('#oldCode').count()) === 1);
const oldSecret = secrets.get('ada');
await second.click('text=Type a key instead');
const newSecret = (await second.locator('code.key').innerText()).replace(/\s/g, '');
await second.fill('#current', PW2);
await second.fill('#oldCode', await code('ada'));
secrets.set('ada-new', newSecret);
await second.fill('#code', await code('ada-new'));
await second.click('button.primary');
await second.waitForSelector('text=Save your recovery codes');
const recovery2 = await second.locator('ol.codes code').allInnerTexts();
await check('the new app is set up with new recovery codes', async () => recovery2.length === 10 && (await second.locator('.notice').innerText()).includes('old one'));
await Promise.all([second.waitForURL((u) => !u.pathname.startsWith('/account/two-factor')), second.click("text=I've saved them, continue")]);
secrets.set('ada', newSecret);
lastStep.set('ada', lastStep.get('ada-new'));
const oldApp = await newPage();
await submitLogin(oldApp, 'ada', PW2);
await ready(oldApp);
await oldApp.fill('#code', new TOTP({ secret: Secret.fromBase32(oldSecret), digits: 6, period: 30, algorithm: 'SHA1' }).generate());
await oldApp.click('button.primary');
await check('the old app no longer signs in', async () => path(oldApp) === '/login/mfa');
await oldApp.click('text=Use a recovery code');
await oldApp.fill('#code', recovery[1]);
await oldApp.click('button.primary');
await check('the old recovery codes no longer sign in', async () => path(oldApp) === '/login/mfa');
await oldApp.close();

// ---- Campaign Settings → Security ----
await second.goto(`${BASE}${base}/configuration/users/security`);
await ready(second);
await check('the Security settings lock two-factor on for the Owner', async () => (await second.locator('text=Required (always)').count()) === 1 && !(await second.locator('select[name="mfa-campaign_owner"]').count()));
await check('two-factor is optional for the other roles by default', async () => {
	for (const s of await second.locator('select[name^="mfa-"], select[name^="role-"]').all()) if ((await s.inputValue()) !== 'optional') return false;
	return true;
});
await second.fill('#sessionIdleHours', '48');
await second.click('text=Save security settings');
// the wrong codes above (six for this account) paused it for a minute: saving waits too
if (await second.getByText('Too many attempts').waitFor({ timeout: 3000 }).then(() => true, () => false)) {
	log(true, 'the pause after repeated wrong codes covers sensitive changes too');
	await second.waitForTimeout(61000);
	await second.fill('#sessionIdleHours', '48');
	await second.click('text=Save security settings');
}
await check('security settings save', async () => (await second.locator('.flash').innerText()).includes('saved'));
await shot(second, '7-security-settings', true);

// ---- invitations for each role ----
const owner = second;
await owner.goto(`${BASE}${base}/configuration/users/accounts`);
await ready(owner);
// roles are picked by name; Player means a Standard User without a role
const createAccount = async (username, name, role) => {
	await owner.click('text=New account');
	await owner.fill('#new-username', username);
	await owner.fill('#new-name', name);
	await owner.fill('#new-email', `${username}@example.test`);
	if (role) await owner.locator('.panel, form', { has: owner.locator('#new-username') }).last().getByLabel(role, { exact: true }).check();
	await owner.click('text=Create and get invitation link');
	await owner.locator('.panel.link', { hasText: `Created ${name}` }).waitFor();
	return owner.locator('.panel.link input.value').inputValue();
};
const roleIds = {};
await check('the Master User can choose Operator User or Standard User, never Master User, and any role', async () => {
	await owner.click('text=New account');
	const opts = (await owner.locator('#new-type option').evaluateAll((os) => os.map((o) => o.value))).join('|');
	for (const r of ['Game Master', 'Assistant Game Master']) roleIds[r] = await owner.getByLabel(r, { exact: true }).inputValue();
	await owner.click('text=Cancel').catch(() => {});
	return opts.split('|').sort().join('|') === 'operator_user|standard_user' && !!roleIds['Game Master'];
});
await owner.reload();
await ready(owner);
const links = {
	gwen: await createAccount('gwen', 'Gwen Hale', 'Game Master'),
	gil: await createAccount('gil', 'Gil Ashby', 'Assistant Game Master'),
	pip: await createAccount('pip', 'Pip Tallow'),
	bea: await createAccount('bea', 'Bea Marsh')
};
const PWS = { gwen: 'gwens game master words', gil: 'gils assistant words', pip: 'pips own secret words', bea: 'beas quiet marsh words' };
const pages = {};
for (const who of Object.keys(links)) {
	const p = (pages[who] = await newPage());
	await p.goto(links[who]);
	await ready(p);
	if (who === 'gwen') {
		await check('an invitation refuses 7 characters on the server', async () => {
			const r = await act(p, links[who], { password: 'Zq7!wb3', confirm: 'Zq7!wb3' });
			return refused(r) && JSON.stringify(r).includes('at least 8');
		});
		await p.reload();
		await ready(p);
	}
	await p.fill('#password', PWS[who]);
	await p.fill('#confirm', PWS[who]);
	await Promise.all([p.waitForURL('**/login?done=activated'), p.click('button.primary')]);
	await signIn(p, who, PWS[who]);
	await check(`the invited ${who === 'gwen' ? 'Game Master' : who === 'gil' ? 'Assistant Game Master' : 'Player'} signs in without two-factor (optional)`, () => path(p).startsWith(base));
}
await owner.reload();
await ready(owner);
await check('Accounts & Roles shows 2FA Required and 2FA Status for each account', async () => {
	const t = await owner.locator('tr', { hasText: 'Gwen Hale' }).innerText();
	return t.includes('Game Master') && t.includes('Active') && t.includes('Standard User') && t.includes('Disabled') && !t.includes('Required');
});
await shot(owner, '8-user-management', true);
const idOf = async (page, name) => (await page.locator('tr', { hasText: name }).first().locator('button[aria-controls]').getAttribute('aria-controls')).replace(/^manage-/, '');
const ids = { ada: await idOf(owner, 'ada@example.test').catch(() => null) };
for (const [who, name] of [['gwen', 'Gwen Hale'], ['gil', 'Gil Ashby'], ['pip', 'Pip Tallow'], ['bea', 'Bea Marsh']]) ids[who] = await idOf(owner, name);
if (!ids.ada) ids.ada = await idOf(owner, 'You');

// ---- a Game Master cannot escalate ----
const gwen = pages.gwen;
const URL_ACC = `${BASE}${base}/configuration/users/accounts`;
await gwen.goto(URL_ACC);
await ready(gwen);
await check('a Game Master can grant only the Assistant Game Master role, and no account type', async () => {
	await gwen.click('text=New account');
	return !(await gwen.locator('#new-type').count()) && (await gwen.getByLabel('Assistant Game Master', { exact: true }).isEnabled()) && !(await gwen.locator('input[name=roles][value="' + roleIds['Game Master'] + '"]:enabled').count());
});
await check("a Game Master can't open the Owner's account", async () => gwen.locator('tr', { hasText: 'ada' }).first().locator('button[aria-controls]').isDisabled());
await check('a Game Master cannot create another Game Master through the API', async () => refused(await act(gwen, `${URL_ACC}?/create`, { username: 'evil', name: 'Evil', email: 'evil@example.test', roles: roleIds['Game Master'] })));
await check('nor an Operator User or a second Master User', async () => refused(await act(gwen, `${URL_ACC}?/create`, { username: 'evil2', name: 'Evil', email: 'evil2@example.test', type: 'operator_user', confirmOperator: 'on' })) && refused(await act(gwen, `${URL_ACC}?/create`, { username: 'evil3', name: 'Evil', email: 'evil3@example.test', type: 'master_user' })));
await check('nor promote a Player to Game Master', async () => refused(await act(gwen, `${URL_ACC}?/roles`, { id: ids.pip, roles: roleIds['Game Master'] })));
await check('nor promote themselves', async () => refused(await act(gwen, `${URL_ACC}?/type`, { id: ids.gwen, type: 'operator_user', confirmOperator: 'on' })));
for (const a of ['update', 'roles', 'type', 'suspend', 'disable', 'delete', 'resetMfa', 'requireMfa', 'reset']) {
	await check(`nor ${a} the Owner`, async () => refused(await act(gwen, `${URL_ACC}?/${a}`, { id: ids.ada, username: 'ada', name: 'x', email: 'x@example.test', type: 'standard_user', confirm: 'ada', current: PWS.gwen })));
}
await check('nor manage another Game Master', async () => refused(await act(gwen, `${URL_ACC}?/suspend`, { id: ids.gwen })));
const secPage = await gwen.goto(`${BASE}${base}/configuration/users/security`);
await check('the Security settings answer 404 to a Game Master', () => secPage.status() === 404);
await check('nor can a Game Master save them through the API', async () => refused(await act(gwen, `${BASE}${base}/configuration/users/security`, { 'mfa-standard_user': 'optional' })));
const pipEsc = await act(pages.pip, `${URL_ACC}?/requireMfa`, { id: ids.pip });
await check('a Player posting to the account actions is refused', () => refused(pipEsc));

// ---- a Game Master requires two-factor for a Player ----
await gwen.goto(URL_ACC);
await ready(gwen);
await gwen.locator('tr', { hasText: 'Pip Tallow' }).getByRole('button', { name: 'Manage' }).click();
await Promise.all([gwen.waitForResponse((r) => r.url().includes('requireMfa')), gwen.locator('.manage-row input[name=required]').check()]);
await gwen.locator('.panel.ok').waitFor();
await check('requiring two-factor says they set it up at their next sign-in', async () => (await gwen.locator('.panel.ok').innerText()).includes('next sign-in'));
const pip = pages.pip;
await pip.goto(`${BASE}${base}`);
await check('the Player is signed out when two-factor becomes required', () => path(pip) === '/login');
await signIn(pip, 'pip', PWS.pip);
await check('their next sign-in goes to two-factor setup', () => path(pip) === '/account/two-factor');
const api = await pip.request.get(`${BASE}${base}/__data.json`, { maxRedirects: 0 });
const form = await act(pip, `${BASE}${base}/profile?/name`, { name: 'Pip' });
await check('direct requests cannot skip the setup', async () => api.status() !== 200 || (await api.text()).includes('two-factor') ? form.status === 403 || refused(form) : false);
const pipCodes = await enroll(pip, 'pip');
await check('after setting it up the Player opens the campaign', () => path(pip).startsWith(base));
await pip.goto(`${BASE}${base}/profile/security`);
await ready(pip);
await check("they can't turn it off", async () => (await pip.getByText("can't be turned off").count()) === 1);

// ---- an admin two-factor reset ----
await gwen.goto(URL_ACC);
await ready(gwen);
await check('Accounts & Roles shows it as required and enabled', async () => {
	const t = await gwen.locator('tr', { hasText: 'Pip Tallow' }).innerText();
	return t.includes('Required') && t.includes('Enabled');
});
await gwen.locator('tr', { hasText: 'Pip Tallow' }).getByRole('button', { name: 'Manage' }).click();
const gmpw = gwen.locator('.manage-row input[name=current]');
if (await gmpw.count()) await gmpw.fill(PWS.gwen);
await gwen.getByRole('button', { name: 'Reset 2FA' }).click();
await gwen.locator('.panel.ok').waitFor();
await check('resetting two-factor says the recovery codes stop working', async () => (await gwen.locator('.panel.ok').innerText()).includes('recovery codes no longer work'));
await pip.goto(`${BASE}${base}`);
await check('the reset signs the Player out', () => path(pip) === '/login');
await signIn(pip, 'pip', PWS.pip);
await check('and, being required, they set it up again at sign-in', () => path(pip) === '/account/two-factor');
await enroll(pip, 'pip');
const pipOld = await newPage();
await submitLogin(pipOld, 'pip', PWS.pip);
await ready(pipOld);
await pipOld.click('text=Use a recovery code');
await pipOld.fill('#code', pipCodes[0]);
await pipOld.click('button.primary');
await check('recovery codes from before the reset no longer work', () => path(pipOld) === '/login/mfa');
await pipOld.close();

// ---- the Owner requires two-factor for a role ----
await owner.goto(`${BASE}${base}/configuration/users/security`);
await ready(owner);
await owner.selectOption('select[name="role-' + roleIds['Assistant Game Master'] + '"]', 'required');
await owner.click('text=Save security settings');
await owner.locator('.flash').waitFor();
const gil = pages.gil;
await gil.goto(`${BASE}${base}`);
await check('an Assistant Game Master without two-factor is signed out when the role requires it', () => path(gil) === '/login');
await signIn(gil, 'gil', PWS.gil);
await check('and sets it up at the next sign-in', () => path(gil) === '/account/two-factor');
await enroll(gil, 'gil');

// ---- optional two-factor a Player turns on and off ----
const bea = pages.bea;
await bea.goto(`${BASE}${base}/profile/security`);
await ready(bea);
await Promise.all([bea.waitForURL('**/account/two-factor**'), bea.click('text=Set up two-factor sign-in')]);
const beaNeedsPw = await bea.locator('#current').count();
if (beaNeedsPw) await bea.fill('#current', PWS.bea);
await enroll(bea, 'bea');
await bea.goto(`${BASE}${base}/profile/security`);
await ready(bea);
await check('a Player can turn on two-factor themselves', async () => (await bea.locator('.badge.on').count()) === 1);
await bea.click('text=Turn off two-factor sign-in');
await bea.fill('#disable-current', PWS.bea);
await bea.fill('#disable-code', await code('bea'));
await bea.click('button:has-text("Turn off")');
await check('and turn it off with their password and a code', async () => (await bea.locator('.flash').innerText()).toLowerCase().includes('off'));

// ---- suspend ----
await owner.goto(URL_ACC);
await ready(owner);
await owner.locator('tr', { hasText: 'Gil Ashby' }).getByRole('button', { name: 'Manage' }).click();
await owner.getByRole('button', { name: 'Suspend' }).click();
await owner.locator('.panel.ok').waitFor();
await check('suspending signs the account out everywhere', async () => (await owner.locator('.panel.ok').innerText()).includes('signed out everywhere'));
await check('the table says Suspended', async () => (await owner.locator('tr', { hasText: 'Gil Ashby' }).locator('.status').innerText()) === 'Suspended');
await gil.goto(`${BASE}${base}`);
await check('a suspended account is signed out', () => path(gil) === '/login');
await signIn(gil, 'gil', PWS.gil);
await check('and cannot sign in', async () => (await gil.locator('#login-error').innerText()).includes('suspended'));
await owner.locator('tr', { hasText: 'Gil Ashby' }).getByRole('button', { name: /Manage|Close/ }).click().catch(() => {});
if (!(await owner.getByRole('button', { name: 'Reactivate' }).count())) await owner.locator('tr', { hasText: 'Gil Ashby' }).getByRole('button', { name: 'Manage' }).click();
await owner.getByRole('button', { name: 'Reactivate' }).click();
await owner.locator('.panel.ok').waitFor();
await signIn(gil, 'gil', PWS.gil);
await check('reactivating lets them sign in again', () => path(gil).startsWith(base));

// ---- the Owner's own account ----
await check("nobody can suspend or delete the Owner, the Owner included", async () => {
	const a = await act(owner, `${URL_ACC}?/suspend`, { id: ids.ada });
	const b = await act(owner, `${URL_ACC}?/delete`, { id: ids.ada, confirm: 'ada' });
	return refused(a) && refused(b);
});

// ---- the audit log ----
await owner.goto(`${BASE}${base}/configuration/users/audit-log`);
await ready(owner);
await check('the audit log names the security events', async () => {
	const t = await owner.locator('ol.audit').innerText();
	return ['Security settings changed', 'Two-factor turned on', 'Signed in', 'Master User account initialized', 'Account suspended', 'Two-factor reset', 'Two-factor made mandatory', 'Authenticator app replaced'].every((s) => {
		if (!t.includes(s)) console.log(`  missing: ${s}`);
		return t.includes(s);
	});
});
await check('no audit entry holds a password, secret or code', async () => {
	const t = await owner.locator('ol.audit').innerText();
	return ![PW, PW2, ...Object.values(PWS), recovery[2], recovery2[0], pipCodes[1], oldSecret, newSecret, secrets.get('pip')].some((s) => t.includes(s));
});
await check('the accounts page sends no secrets or codes to the browser', async () => {
	const r = await owner.request.get(`${URL_ACC}/__data.json`);
	const t = await r.text();
	return r.status() === 200 && ![newSecret, secrets.get('pip'), secrets.get('gil'), recovery2[0], pipCodes[1]].some((s) => t.includes(s)) && !/passwordHash|"secret"|recoveryCodes|lastUsedStep/i.test(t);
});

// ---- progressive pause ----
const brute = await newPage();
let paused = false;
for (let i = 0; i < 6 && !paused; i++) {
	await submitLogin(brute, 'bea', `guess number ${i}!!`);
	paused = (await brute.locator('#login-error').innerText().catch(() => '')).includes('Too many attempts');
}
await check('five wrong passwords pause sign-in for the account', () => paused);
await submitLogin(brute, 'nobody-here', 'whatever it is');
await check('an unknown username gets the generic message', async () => (await brute.locator('#login-error').innerText()).includes("don't match"));

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
