// Create the throwaway Campaign Owner on a fresh demo stack and enrol TOTP,
// all over HTTP. Writes the authenticator secret to OUT (the fixtures carry
// the sealed copy, which opens with the harness's fixed ENCRYPTION_KEY).
// Usage: node bench/seed.mjs http://127.0.0.1:PORT OUT.json
import fs from 'node:fs';
import { Client, OWNER, SETUP_TOKEN, freshCode } from './lib.mjs';

const [base, out] = process.argv.slice(2);
if (!base || !out) throw new Error('usage: seed.mjs BASE OUT');
const c = new Client(base);
const setup = await c.action('/setup', { code: SETUP_TOKEN, username: OWNER.username, email: OWNER.email, password: OWNER.password, confirm: OWNER.password });
if (setup.json?.type !== 'redirect') throw new Error(`setup: ${setup.status} ${setup.text.slice(0, 300)}`);

const page = await c.request('/account/two-factor');
const token = page.text.match(/name="token" value="([^"]+)"/)?.[1];
const key = page.text.match(/[?&]secret=([A-Z2-7]+)/)?.[1];
if (!token || !key) throw new Error('two-factor page: no enrolment token or key found');
const { code, step } = await freshCode(key);
const done = await c.action('/account/two-factor', { token, code });
if (done.json?.type !== 'success') throw new Error(`enrol: ${done.status} ${done.text.slice(0, 300)}`);
fs.writeFileSync(out, JSON.stringify({ username: OWNER.username, secret: key, lastStep: step }, null, 2));
console.log(`Owner ${OWNER.username} set up with TOTP; secret saved to ${out}`);
