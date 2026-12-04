// Production entry point: `node scripts/start.js` (the Docker image's command,
// and `npm start`). Sets up logging and request limits, then starts the
// SvelteKit server built by adapter-node (build/index.js). That server runs
// the start-up sequence in src/hooks.server.ts (configuration check,
// database, migrations) before it listens, and shuts down gracefully on
// SIGTERM/SIGINT (finishing requests, then saving and disconnecting).
import { format } from 'node:util';

const env = process.env;
const production = env.NODE_ENV === 'production';

// ---- logging: LOG_LEVEL and secret redaction ----
// Levels: error < warn < info (default) < debug. Every line passes through
// redact(), which removes passwords from connection strings and the values of
// secret variables, so they never reach `docker logs` or Portainer.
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
env.PORT ??= '3000';
env.HOST ??= '0.0.0.0';
// SvelteKit's form CSRF check needs ORIGIN to match the URL in the browser.
// Production must set it (checked at start-up); locally default to localhost.
if (!production) env.ORIGIN ??= `http://localhost:${env.PORT}`;
// Largest request body: MAX_UPLOAD_SIZE_MB plus room for the rest of the form
// (adapter-node's own default is only 512K). BODY_SIZE_LIMIT wins if set.
const mb = Number(env.MAX_UPLOAD_SIZE_MB);
env.BODY_SIZE_LIMIT ??= Number.isFinite(mb) && mb >= 1 && mb <= 1024 ? `${Math.ceil(mb) + 1}M` : '32M';
// Give in-flight requests time to finish on `docker stop` (must stay below
// the compose stop_grace_period).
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
