// End-to-end check of account security: Game Master two-factor setup (forced
// by the default settings), sign-in with a code and a recovery code, the
// account tabs, password change rules, sessions, the Security settings tab,
// and the progressive sign-in pause.
// Usage: start the app on a NEW, empty data file with setup switched on, e.g.
//   LEDGER_DATA=/tmp/sec/ledger.json GM_SETUP_ENABLED=true npm run dev
// then
//   BASE_URL=http://localhost:5173 node scripts/verify-security.mjs
// Needs Playwright with Chromium. Writes screenshots to ./test-results/security.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { TOTP, Secret } = require('otpauth');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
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

let secret = '';
let lastStep = -1;
async function code() {
	let step = Math.floor(Date.now() / 30000);
	if (step === lastStep) {
		await new Promise((r) => setTimeout(r, (step + 1) * 30000 - Date.now() + 200));
		step = Math.floor(Date.now() / 30000);
	}
	lastStep = step;
	return new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
}
const submitLogin = async (page, login, password) => {
	await page.goto(`${BASE}/login`);
	await ready(page);
	await page.fill('#login', login);
	await page.fill('#password', password);
	await Promise.all([page.waitForURL((u) => u.pathname !== '/login' || u.search.includes('done'), { timeout: 15000 }).catch(() => {}), page.click('button.primary')]);
	await page.waitForLoadState('load');
};

const PW = 'a long admin passphrase';

// ---- setup with the new password rules ----
const gm = await newPage();
await gm.goto(`${BASE}/setup`);
await ready(gm);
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
await gm.fill('#password', 'short');
await check('the minimum length is 8', async () => (await gm.locator('#password').getAttribute('minlength')) === '8');
await gm.fill('#password', PW);
await gm.fill('#confirm', PW);
await Promise.all([gm.waitForURL('**/login?done=setup'), gm.click('button.primary')]);

// ---- forced two-factor setup ----
await submitLogin(gm, 'ada', PW);
await check('a Game Master is sent to two-factor setup after signing in', () => path(gm) === '/account/two-factor');
await ready(gm);
await check('the setup shows a QR code', async () => (await gm.locator('figure.qr svg').count()) === 1);
await gm.click('text=Type a key instead');
secret = (await gm.locator('code.key').innerText()).replace(/\s/g, '');
await check('the manual key is a base32 secret', () => /^[A-Z2-7]{32}$/.test(secret));
await shot(gm, '1-two-factor-setup', true);
await gm.goto(`${BASE}/`);
await check('nothing else opens until two-factor is set up', () => path(gm) === '/account/two-factor');
await ready(gm);
await gm.click('text=Type a key instead');
secret = (await gm.locator('code.key').innerText()).replace(/\s/g, '');
await gm.fill('#code', '000000');
await gm.click('button.primary');
await check('a wrong code is refused', async () => (await gm.locator('#tf-error').innerText()).includes("isn't right"));
await gm.fill('#code', await code());
await gm.click('button.primary');
await gm.waitForSelector('text=Save your recovery codes');
const recovery = await gm.locator('ol.codes code').allInnerTexts();
await check('ten recovery codes are shown once', () => recovery.length === 10 && recovery.every((c) => /^[0-9a-z]{4}(-[0-9a-z]{4}){3}$/.test(c)));
await shot(gm, '2-recovery-codes', true);
await Promise.all([gm.waitForURL((u) => u.pathname.endsWith('/profile/security')), gm.click("text=I've saved them, continue")]);
await ready(gm);
const base = path(gm).replace(/\/profile\/security$/, '');
await check('the Security tab says two-factor is on, required for the role', async () => (await gm.locator('#mfa-h + p').innerText()).includes('authenticator') && (await gm.getByText("can't be turned off").count()) === 1);
await check('the account page has four tabs', async () => (await gm.locator('nav.tabs a').allInnerTexts()).join('|') === 'Profile|Security|Sessions|Preferences');
await shot(gm, '3-security-tab', true);

// ---- sign in again with a code, then a recovery code ----
await gm.locator('form[action="/logout"] button, button:has-text("Sign out")').first().click().catch(() => {});
const second = await newPage();
await submitLogin(second, 'ada', PW);
await check('signing in asks for a code', () => path(second) === '/login/mfa');
await ready(second);
await second.fill('#code', '123456');
await second.click('button.primary');
await check('a wrong code at sign-in is refused', async () => (await second.locator('#code-error').innerText()).includes("isn't right"));
await second.fill('#code', await code());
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

// ---- password change ----
await second.goto(`${BASE}${base}/profile/security`);
await ready(second);
await second.fill('#pw-current', 'not my password');
await second.fill('#pw-new', 'another long passphrase');
await second.fill('#pw-confirm', 'another long passphrase');
await second.click('text=Change password');
await check('changing the password needs the current one', () => second.waitForSelector('#pw-current-e', { timeout: 10000 }).then(async (e) => (await e.innerText()).includes("isn't your current password")));
await second.fill('#pw-current', PW);
await second.fill('#pw-new', 'qwertyuiop');
await second.fill('#pw-confirm', 'qwertyuiop');
await second.click('text=Change password');
await check('a keyboard run is refused', () => second.waitForSelector('#pw-new-e', { timeout: 10000 }).then(async (e) => (await e.innerText()).includes('sequence')));
await second.fill('#pw-current', PW);
await second.fill('#pw-new', 'another long passphrase');
await second.fill('#pw-confirm', 'another long passphrase');
await second.click('text=Change password');
await check('the password changes', async () => (await second.locator('.flash').innerText()).includes('Password changed'));
await check('recent activity lists the security events', async () => {
	const t = await second.locator('ol.activity').innerText();
	return t.includes('Password changed') && t.includes('Recovery code used') && t.includes('Failed sign-in attempt');
});

// ---- Configuration → Security ----
await second.goto(`${BASE}${base}/configuration/users/security`);
await ready(second);
await check('the Security settings show two-factor required for Game Masters', async () => (await second.locator('select[name="mfa-game_master"]').inputValue()) === 'required');
await second.selectOption('select[name="mfa-player"]', 'required');
await second.fill('#sessionIdleHours', '48');
await second.click('text=Save security settings');
await check('security settings save', async () => (await second.locator('.flash').innerText()).includes('saved'));
await shot(second, '7-security-settings', true);
await second.goto(`${BASE}${base}/configuration/users/audit-log`);
await ready(second);
await check('the audit log names security events', async () => {
	const t = await second.locator('ol.audit').innerText();
	return t.includes('Security settings changed') && t.includes('Two-factor turned on') && t.includes('Signed in');
});
await check('no audit entry holds a password or code', async () => {
	const t = await second.locator('ol.audit').innerText();
	return !t.includes(PW) && !t.includes(recovery[0]) && !t.includes(secret);
});

// ---- progressive pause ----
const brute = await newPage();
let paused = false;
for (let i = 0; i < 6 && !paused; i++) {
	await submitLogin(brute, 'ada', `guess number ${i}!!`);
	paused = (await brute.locator('#login-error').innerText().catch(() => '')).includes('Too many attempts');
}
await check('five wrong passwords pause sign-in for the account', () => paused);
await submitLogin(brute, 'nobody-here', 'whatever it is');
await check('an unknown username gets the generic message', async () => (await brute.locator('#login-error').innerText()).includes("don't match"));

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
