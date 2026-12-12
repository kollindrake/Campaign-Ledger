import fs from 'node:fs';

// Runtime configuration from environment variables: one place that knows
// every name, its older aliases and its default, plus the start-up check
// (validateEnv) that refuses to start a production server with missing or
// unsafe settings. Values are read on each call so tests (and a restarted
// server) see the current environment. See .env.example and DEPLOYMENT.md.
//
// Aliases: the first non-empty name wins.
//   INITIAL_SETUP_ENABLED > GM_SETUP_ENABLED > ADMIN_SETUP_ENABLED
//   ENCRYPTION_KEY > LEDGER_SECRET_KEY        (ENCRYPTION_KEY_FILE > LEDGER_KEY_FILE)
//   DEMO_MODE > LEDGER_DEMO                   (LEDGER_DEMO_SEED=true still means the default demo)
//   UPLOAD_DIR > LEDGER_UPLOADS
//
// Database: DATABASE_URL wins. Without it, POSTGRES_HOST (plus POSTGRES_PORT,
// POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD or POSTGRES_PASSWORD_FILE,
// POSTGRES_SSLMODE) builds the connection string. With neither, there is no
// database: allowed only outside production (the local JSON development store).

export type Env = Record<string, string | undefined>;

/** The first variable among `names` that is set to something other than blanks. */
export function pick(env: Env, ...names: string[]): string | undefined {
	for (const n of names) {
		const v = env[n];
		if (v !== undefined && v.trim() !== '') return v.trim();
	}
	return undefined;
}

const TRUE = ['true', '1', 'yes', 'on'];
const FALSE = ['false', '0', 'no', 'off'];
export const truthy = (v: string | undefined) => TRUE.includes((v ?? '').trim().toLowerCase());

export const isProduction = (env: Env = process.env) => (env.NODE_ENV ?? '').trim() === 'production';

/** Read a *_FILE variable (a secret kept in a file): the file's contents, trimmed. */
function fromFile(env: Env, name: string): string | undefined {
	const file = pick(env, name);
	if (!file) return undefined;
	try {
		return fs.readFileSync(file, 'utf8').trim() || undefined;
	} catch (e) {
		throw new Error(`${name} points to ${file}, which can't be read (${(e as NodeJS.ErrnoException).code ?? 'error'}).`);
	}
}

// ---------- database ----------

export interface DbSource {
	url: string;
	/** which variables it came from, for start-up messages (never the URL itself) */
	from: 'DATABASE_URL' | 'POSTGRES_*';
}

/** The PostgreSQL connection string, or null when no database is configured. */
export function databaseSource(env: Env = process.env): DbSource | null {
	const url = pick(env, 'DATABASE_URL');
	if (url) return { url, from: 'DATABASE_URL' };
	const host = pick(env, 'POSTGRES_HOST');
	if (!host) return null;
	const user = pick(env, 'POSTGRES_USER') ?? 'ledger';
	const password = pick(env, 'POSTGRES_PASSWORD') ?? fromFile(env, 'POSTGRES_PASSWORD_FILE') ?? '';
	const port = pick(env, 'POSTGRES_PORT') ?? '5432';
	const name = pick(env, 'POSTGRES_DB') ?? 'campaign_ledger';
	const ssl = pick(env, 'POSTGRES_SSLMODE');
	const auth = encodeURIComponent(user) + (password ? ':' + encodeURIComponent(password) : '');
	const hostPart = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host; // IPv6 literal
	return { url: `postgres://${auth}@${hostPart}:${port}/${encodeURIComponent(name)}${ssl ? `?sslmode=${encodeURIComponent(ssl)}` : ''}`, from: 'POSTGRES_*' };
}

export const databaseUrl = (env: Env = process.env) => databaseSource(env)?.url ?? null;

// ---------- GitHub Codespaces ----------

/**
 * The public address of the app's forwarded port when it runs in a GitHub
 * Codespace (https://CODESPACE_NAME-PORT.app.github.dev), else null.
 * scripts/start.js uses the same rule to trust the forwarding proxy.
 */
export function codespaceAddress(env: Env = process.env): string | null {
	const name = pick(env, 'CODESPACE_NAME');
	const domain = pick(env, 'GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN');
	if (!name || !domain) return null;
	return `https://${name}-${pick(env, 'PORT') ?? '3000'}.${domain}`.toLowerCase();
}

// ---------- secrets, setup, demo, uploads ----------

/** The encryption key text (ENCRYPTION_KEY or the older LEDGER_SECRET_KEY), if set in the environment. */
export const encryptionKeyText = (env: Env = process.env) => pick(env, 'ENCRYPTION_KEY', 'LEDGER_SECRET_KEY');

/** A key file named explicitly (ENCRYPTION_KEY_FILE or LEDGER_KEY_FILE). */
export const encryptionKeyFile = (env: Env = process.env) => pick(env, 'ENCRYPTION_KEY_FILE', 'LEDGER_KEY_FILE');

/** INITIAL_SETUP_ENABLED (or GM_SETUP_ENABLED, or ADMIN_SETUP_ENABLED): /setup may create the Campaign Owner. */
export const setupEnabled = (env: Env = process.env) => truthy(pick(env, 'INITIAL_SETUP_ENABLED', 'GM_SETUP_ENABLED', 'ADMIN_SETUP_ENABLED'));

/** The variable that switched setup on, for messages. */
export const setupVarName = (env: Env = process.env) =>
	(['INITIAL_SETUP_ENABLED', 'GM_SETUP_ENABLED', 'ADMIN_SETUP_ENABLED'] as const).find((n) => pick(env, n) !== undefined) ?? 'INITIAL_SETUP_ENABLED';

/** LEDGER_VERIFY_WRITES: check every tracked save against a full comparison (slower; troubleshooting). */
export const verifyWritesSetting = (env: Env = process.env) => truthy(pick(env, 'LEDGER_VERIFY_WRITES'));
/** LEDGER_WRITE_STATS: log how each save was prepared, its rows and time. */
export const writeStatsSetting = (env: Env = process.env) => truthy(pick(env, 'LEDGER_WRITE_STATS'));

/** COMPRESS_RESPONSES: gzip pages and data the app renders (default on; see ./compress). */
export const compressSetting = (env: Env = process.env) => !FALSE.includes((pick(env, 'COMPRESS_RESPONSES') ?? '').trim().toLowerCase());

/** DEMO_MODE (or LEDGER_DEMO): false, true, or the slug of one demo campaign. */
export const demoSetting = (env: Env = process.env) => pick(env, 'DEMO_MODE', 'LEDGER_DEMO');

/** UPLOAD_DIR (or LEDGER_UPLOADS), if set. */
export const uploadDirSetting = (env: Env = process.env) => pick(env, 'UPLOAD_DIR', 'LEDGER_UPLOADS');

/** MAX_UPLOAD_SIZE_MB in bytes, or null when unset. Between 1 and 1024 MB. */
export function maxUploadBytes(env: Env = process.env): number | null {
	const v = pick(env, 'MAX_UPLOAD_SIZE_MB');
	if (v === undefined) return null;
	const n = Number(v);
	return Number.isFinite(n) && n >= 1 && n <= 1024 ? Math.floor(n * 1024 * 1024) : null;
}

// ---------- start-up validation ----------

export interface EnvReport {
	errors: string[];
	warnings: string[];
}

const LOG_LEVELS = ['error', 'warn', 'info', 'debug'];

/**
 * Check the configuration before anything connects or listens. In
 * production (NODE_ENV=production) the database, the public ORIGIN and the
 * encryption key are required; elsewhere they are optional so `npm run dev`
 * keeps working with the local JSON store.
 */
export function validateEnv(env: Env = process.env): EnvReport {
	const errors: string[] = [];
	const warnings: string[] = [];
	const prod = isProduction(env);

	let db: DbSource | null = null;
	try {
		db = databaseSource(env);
	} catch (e) {
		errors.push((e as Error).message);
	}
	if (db) {
		try {
			const u = new URL(db.url);
			if (!/^postgres(ql)?:$/.test(u.protocol)) errors.push('DATABASE_URL must start with postgres:// or postgresql://.');
			else if (!u.hostname) errors.push('The database address has no host name.');
		} catch {
			errors.push(db.from === 'DATABASE_URL' ? 'DATABASE_URL is not a valid connection string.' : 'POSTGRES_HOST/POSTGRES_PORT/POSTGRES_DB do not form a valid address.');
		}
		if (db.from === 'POSTGRES_*' && !pick(env, 'POSTGRES_PASSWORD') && !pick(env, 'POSTGRES_PASSWORD_FILE')) warnings.push('POSTGRES_PASSWORD is not set; connecting without a password.');
		const port = pick(env, 'POSTGRES_PORT');
		if (db.from === 'POSTGRES_*' && port && !/^\d{1,5}$/.test(port)) errors.push('POSTGRES_PORT must be a port number.');
	} else if (prod) {
		errors.push('No database configured. Set DATABASE_URL, or POSTGRES_HOST with POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB. Production never uses the JSON file store.');
	}

	const origin = pick(env, 'ORIGIN');
	if (origin) {
		try {
			const u = new URL(origin);
			if (u.protocol !== 'http:' && u.protocol !== 'https:') errors.push('ORIGIN must start with http:// or https://.');
			else if (u.pathname !== '/' || u.search || u.hash || origin.endsWith('/')) errors.push('ORIGIN must be only the scheme, host and port, with no path or trailing slash (for example https://ledger.example.com).');
		} catch {
			errors.push('ORIGIN is not a valid URL (for example https://ledger.example.com).');
		}
	} else if (prod && !codespaceAddress(env)) {
		// Fine for direct access (http://SERVER-IP:3000): each request's own
		// address is used. Behind an HTTPS proxy it must be set.
		warnings.push('ORIGIN is not set: using the address of each request (fine for direct http:// access). Behind a reverse proxy or HTTPS, set ORIGIN to the public address, e.g. https://ledger.example.com.');
	}

	const key = encryptionKeyText(env);
	if (key) {
		if (!/^[0-9a-f]{64}$/i.test(key) && !(Buffer.from(key, 'base64').length === 32 && /^[A-Za-z0-9+/_-]+=*$/.test(key)) && key.length < 32)
			errors.push('ENCRYPTION_KEY must be 32 random bytes as base64 or hex (openssl rand -base64 32), or at least 32 characters.');
	} else if (prod && !encryptionKeyFile(env)) {
		errors.push('Set ENCRYPTION_KEY (openssl rand -base64 32), or ENCRYPTION_KEY_FILE pointing into a persistent volume where the key is generated once. scripts/codespace.sh sets ENCRYPTION_KEY_FILE=.ledger/encryption.key.');
	}

	const demo = demoSetting(env);
	if (demo && !FALSE.includes(demo.toLowerCase()) && prod) warnings.push('DEMO_MODE is on: an empty database is filled with the demonstration campaign. Demo people have no passwords and cannot sign in.');

	const maxMb = pick(env, 'MAX_UPLOAD_SIZE_MB');
	if (maxMb !== undefined && maxUploadBytes(env) === null) errors.push('MAX_UPLOAD_SIZE_MB must be a number of megabytes between 1 and 1024.');

	const level = pick(env, 'LOG_LEVEL');
	if (level && !LOG_LEVELS.includes(level.toLowerCase())) warnings.push(`LOG_LEVEL "${level}" is not one of ${LOG_LEVELS.join(', ')}; using info.`);

	const port = pick(env, 'PORT');
	if (port && !/^\d{1,5}$/.test(port)) errors.push('PORT must be a port number.');

	const token = pick(env, 'INITIAL_SETUP_TOKEN');
	if (token && token.replace(/[^A-Za-z0-9]/g, '').length < 16) errors.push('INITIAL_SETUP_TOKEN must have at least 16 letters or digits (or leave it unset to get a random one in the log).');

	if (pick(env, 'ADMIN_SETUP_ENABLED') && !pick(env, 'INITIAL_SETUP_ENABLED', 'GM_SETUP_ENABLED')) warnings.push('ADMIN_SETUP_ENABLED is now INITIAL_SETUP_ENABLED. The old name still works; please rename it.');

	return { errors, warnings };
}
