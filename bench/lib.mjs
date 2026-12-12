// Shared helpers for the benchmark harness: a cookie-keeping HTTP client
// over plain node:http (no browser, no compression), SvelteKit form actions,
// TOTP codes, and small statistics. Everything here talks to one stack on
// 127.0.0.1 and never to anything else.
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TOTP, Secret } = require('otpauth');

export const OWNER = { username: 'bench-owner', email: 'owner@bench.invalid', password: 'Bench-Owner-pass-2026!' };
export const SETUP_TOKEN = 'bench-setup-token-0000000000000000';
// fixed, so a fixture's sealed TOTP secret opens on every stack made from it
export const ENCRYPTION_KEY = Buffer.alloc(32, 'b').toString('base64');

export class Client {
	constructor(base) {
		this.base = base.replace(/\/$/, '');
		this.cookies = new Map();
		this.agent = new http.Agent({ keepAlive: true, maxSockets: 16 });
	}
	cookieHeader() {
		return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
	}
	/** One request. Returns status, headers, body text, bytes and ms (first byte and total). */
	request(path, { method = 'GET', headers = {}, body = null, accept = 'text/html' } = {}) {
		return new Promise((resolve, reject) => {
			const t0 = performance.now();
			let ttfb = 0;
			const req = http.request(
				this.base + path,
				{ method, agent: this.agent, headers: { accept, 'accept-encoding': 'identity', cookie: this.cookieHeader(), ...headers } },
				(res) => {
					ttfb = performance.now() - t0;
					for (const c of [res.headers['set-cookie'] ?? []].flat()) {
						const [kv] = c.split(';');
						const i = kv.indexOf('=');
						const k = kv.slice(0, i).trim();
						const v = kv.slice(i + 1).trim();
						if (!v || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(k);
						else this.cookies.set(k, v);
					}
					const chunks = [];
					res.on('data', (c) => chunks.push(c));
					res.on('end', () => {
						const buf = Buffer.concat(chunks);
						resolve({ status: res.statusCode, headers: res.headers, text: buf.toString('utf8'), bytes: buf.length, ttfb, ms: performance.now() - t0 });
					});
				}
			);
			req.on('error', reject);
			if (body) req.write(body);
			req.end();
		});
	}
	/** A SvelteKit form action, answered as JSON ({type, status, location|data}). */
	async action(path, fields) {
		const body = new URLSearchParams(fields).toString();
		const r = await this.request(path, {
			method: 'POST',
			accept: 'application/json',
			headers: { 'content-type': 'application/x-www-form-urlencoded', origin: this.base, 'x-sveltekit-action': 'true', 'content-length': Buffer.byteLength(body) },
			body
		});
		let json = null;
		try {
			json = JSON.parse(r.text);
		} catch {}
		return { ...r, json };
	}
}

export function totpFor(base32) {
	return new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(base32) });
}

/** A code for a 30-second step no earlier than `afterStep` (the app refuses a step twice). Waits when needed. */
export async function freshCode(base32, afterStep = -1) {
	for (;;) {
		const step = Math.floor(Date.now() / 30_000);
		if (step > afterStep) return { code: totpFor(base32).generate(), step };
		await sleep(30_000 - (Date.now() % 30_000) + 50);
	}
}

/** Password then TOTP. Returns timings for both steps; the client keeps the session cookie. */
export async function signIn(c, secret, afterStep = -1) {
	c.cookies.clear();
	const pw = await c.action('/login', { login: OWNER.username, password: OWNER.password, next: '/' });
	if (pw.json?.type !== 'redirect' || !String(pw.json.location).startsWith('/login/mfa')) throw new Error(`password step: ${pw.status} ${pw.text.slice(0, 200)}`);
	const { code, step } = await freshCode(secret, afterStep);
	const mfa = await c.action('/login/mfa', { code });
	if (mfa.json?.type !== 'redirect') throw new Error(`TOTP step: ${mfa.status} ${mfa.text.slice(0, 200)}`);
	return { passwordMs: pw.ms, totpMs: mfa.ms, step, location: mfa.json.location };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function stats(samples) {
	const s = [...samples].sort((a, b) => a - b);
	const q = (p) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
	const r = (x) => (x === undefined ? null : Math.round(x * 10) / 10);
	return { n: s.length, median: r(q(0.5)), p95: r(q(0.95)), min: r(s[0]), max: r(s[s.length - 1]) };
}

/** psql inside the stack's db container (native.sh: the PROJECT-db container); returns trimmed stdout. */
export function psql(project, sql) {
	const where = process.env.BENCH_NATIVE ? ['exec', `${project}-db`] : ['compose', '-p', project, 'exec', '-T', 'db'];
	return execFileSync('docker', [...where, 'psql', '-U', 'ledger', '-d', 'campaign_ledger', '-At', '-c', sql], { encoding: 'utf8' }).trim();
}

/** Inserted + updated + deleted rows per table since the server started (pg_stat_user_tables). */
export async function rowOps(project) {
	// an idle backend flushes its counters within 10 s (PGSTAT_IDLE_INTERVAL)
	await sleep(11_000);
	const out = psql(project, 'select relname, n_tup_ins, n_tup_upd, n_tup_del from pg_stat_user_tables');
	const m = {};
	for (const line of out.split('\n').filter(Boolean)) {
		const [t, i, u, d] = line.split('|');
		m[t] = { ins: +i, upd: +u, del: +d };
	}
	return m;
}

export function rowOpsDelta(before, after) {
	const out = {};
	for (const [t, a] of Object.entries(after)) {
		const b = before[t] ?? { ins: 0, upd: 0, del: 0 };
		const d = { ins: a.ins - b.ins, upd: a.upd - b.upd, del: a.del - b.del };
		if (d.ins || d.upd || d.del) out[t] = d;
	}
	return out;
}
