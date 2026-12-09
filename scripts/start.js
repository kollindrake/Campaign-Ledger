// Production entry point: `node scripts/start.js` (`npm start`, and what
// scripts/codespace.sh runs in GitHub Codespaces). Sets up logging and request limits, then starts the
// SvelteKit server built by adapter-node (build/index.js). That server runs
// the start-up sequence in src/hooks.server.ts (configuration check,
// database, migrations) before it listens, and shuts down gracefully on
// SIGTERM/SIGINT (finishing requests, then saving and disconnecting).
import { format } from 'node:util';
import http from 'node:http';

const env = process.env;
const production = env.NODE_ENV === 'production';

// ---- logging: LOG_LEVEL and secret redaction ----
// Levels: error < warn < info (default) < debug. Every line passes through
// redact(), which removes passwords from connection strings and the values of
// secret variables, so they never reach the log file.
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const level = LEVELS[(env.LOG_LEVEL ?? '').trim().toLowerCase()] ?? LEVELS.info;
const SECRET_VARS = ['POSTGRES_PASSWORD', 'ENCRYPTION_KEY', 'LEDGER_SECRET_KEY', 'DATABASE_URL', 'SESSION_SECRET'];
const secrets = SECRET_VARS.map((n) => (env[n] ?? '').trim()).filter((v) => v.length >= 6);
for (const v of [...secrets]) {
	try {
		const p = new URL(v).password;
		if (p) secrets.push(p, decodeURIComponent(p));
	} catch {
		// not a URL
	}
}
const redact = (text) => {
	let out = text.replace(/(postgres(?:ql)?:\/\/[^:/@\s]+:)[^@\s]+@/gi, '$1***@');
	for (const s of secrets) if (s.length >= 6) out = out.split(s).join('***');
	return out;
};
const methods = { error: 0, warn: 1, info: 2, log: 2, debug: 3 };
for (const [name, min] of Object.entries(methods)) {
	const original = console[name].bind(console);
	console[name] = level >= min ? (...args) => original(redact(format(...args))) : () => {};
}

// ---- server settings ----
// Unset optional variables sometimes arrive as empty strings; adapter-node
// treats an empty ORIGIN as invalid, so drop blanks.
for (const k of ['ORIGIN', 'ADDRESS_HEADER', 'XFF_DEPTH', 'PROTOCOL_HEADER', 'HOST_HEADER', 'BODY_SIZE_LIMIT', 'SHUTDOWN_TIMEOUT', 'PORT', 'HOST']) {
	if (env[k] !== undefined && env[k].trim() === '') delete env[k];
}
env.PORT ??= '3000';
env.HOST ??= '0.0.0.0';
// SvelteKit's form CSRF check needs ORIGIN to match the URL in the browser.
// Unset in production: each request's own address is used (fine for direct
// http:// access; set ORIGIN behind a proxy). Locally default to localhost.
if (!production && !env.CODESPACE_NAME) env.ORIGIN ??= `http://localhost:${env.PORT}`;
// Without ORIGIN, adapter-node builds each request's address from its Host
// header but assumes https://, which breaks forms and sign-in over plain
// http://SERVER-IP:3000. So when ORIGIN is unset, this server works out each
// request's scheme and host itself and hands them to adapter-node through
// private headers that are always overwritten (a visitor can't fake them):
// - GitHub Codespaces: the forwarded-port proxy calls the app with
//   Host: localhost:3000 and the public address in X-Forwarded-Host. A request
//   whose X-Forwarded-Host is exactly this codespace's own forwarded address
//   (https://CODESPACE_NAME-PORT.app.github.dev) gets that address, https and
//   the visitor's address from X-Forwarded-For; anything else (VS Code's
//   localhost forwarding, curl inside the codespace) is plain http.
// - Anywhere else: plain http with the request's own Host header.
// Behind another HTTPS proxy set ORIGIN (or PROTOCOL_HEADER).
if (!env.ORIGIN && !env.PROTOCOL_HEADER) {
	const PROTO = 'x-campaign-ledger-proto';
	const HOST = 'x-campaign-ledger-host';
	const ADDR = 'x-campaign-ledger-addr';
	const codespace = env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
		? `${env.CODESPACE_NAME}-${env.PORT}.${env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`.toLowerCase()
		: null;
	env.PROTOCOL_HEADER = PROTO;
	if (codespace && !env.HOST_HEADER) env.HOST_HEADER = HOST;
	if (codespace && !env.ADDRESS_HEADER) env.ADDRESS_HEADER = ADDR;
	const first = (v) => String(Array.isArray(v) ? v[0] : (v ?? '')).split(',')[0].trim().toLowerCase();
	const emit = http.Server.prototype.emit;
	http.Server.prototype.emit = function (event, req, ...rest) {
		if (event === 'request' && req?.headers) {
			const h = req.headers;
			const viaProxy = codespace !== null && first(h['x-forwarded-host']) === codespace;
			h[PROTO] = viaProxy ? 'https' : 'http';
			if (codespace) {
				h[HOST] = viaProxy ? codespace : String(h.host ?? `localhost:${env.PORT}`);
				// the proxy appends the visitor's address last
				const xff = viaProxy ? String(h['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean).pop() : '';
				h[ADDR] = xff || req.socket?.remoteAddress || 'unknown';
			}
		}
		return emit.call(this, event, req, ...rest);
	};
	if (codespace) console.log(`[startup] GitHub Codespaces: public address https://${codespace}`);
}
// Largest request body: MAX_UPLOAD_SIZE_MB plus room for the rest of the form
// (adapter-node's own default is only 512K). BODY_SIZE_LIMIT wins if set.
const mb = Number(env.MAX_UPLOAD_SIZE_MB);
env.BODY_SIZE_LIMIT ??= Number.isFinite(mb) && mb >= 1 && mb <= 1024 ? `${Math.ceil(mb) + 1}M` : '32M';
// Give in-flight requests time to finish when the process is told to stop.
env.SHUTDOWN_TIMEOUT ??= '25';

process.on('unhandledRejection', (e) => {
	console.error('[startup] failed:', e instanceof Error ? e.message : e);
	process.exit(1);
});

try {
	await import('../build/index.js');
} catch (e) {
	console.error('[startup] failed:', e instanceof Error ? e.message : e);
	process.exit(1);
}
