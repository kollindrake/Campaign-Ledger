import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { encryptionKeyFile, encryptionKeyText, isProduction } from '../env';

// Encryption for secrets the server must be able to read back (the TOTP
// secret of an authenticator app). AES-256-GCM with a random 96-bit IV and
// associated data that binds each value to its purpose and account, so a
// value copied onto another account or field doesn't decrypt.
//
// The key, in order of preference:
// 1. ENCRYPTION_KEY (older name LEDGER_SECRET_KEY): 32 bytes as base64 or
//    hex, or any string of 32+ characters (hashed to 32 bytes). Required in
//    production (see #lib/server/env validateEnv).
// 2. The key file ENCRYPTION_KEY_FILE / LEDGER_KEY_FILE (default: secret.key
//    next to the ledger data file). Outside production it is created with a
//    random key, mode 0600, the first time it's needed. In production that
//    happens only when the file is named explicitly (the Docker image uses
//    /app/data/encryption.key in its "data" volume, so it survives updates).
//    It is never made again once the database has recorded a key: the store
//    refuses to start instead (see keyAvailable).
//
// The PostgreSQL store also keeps a check value sealed with the key
// (ledger_meta.encryption_key_check) and refuses to start with a different
// key, so a mistyped ENCRYPTION_KEY can't silently lock out two-factor.
//
// Losing the key means authenticator apps stop working for sign-in;
// recovery codes still work (they are hashes, not encrypted) and a Game
// Master can reset two-factor for an account. Back the key up with the
// database. See docs/authentication.md.

const PREFIX = 'v1.';
let cached: { key: Buffer; source: string } | null = null;

function fromEnv(v: string): Buffer {
	const s = v.trim();
	if (/^[0-9a-f]{64}$/i.test(s)) return Buffer.from(s, 'hex');
	const b = Buffer.from(s, 'base64');
	if (b.length === 32 && /^[A-Za-z0-9+/_-]+=*$/.test(s)) return b;
	if (s.length < 32) throw new Error('ENCRYPTION_KEY must be 32 bytes as base64 or hex, or a string of at least 32 characters.');
	return createHash('sha256').update(s, 'utf8').digest();
}

export const keyFilePath = (env: Record<string, string | undefined> = process.env) =>
	encryptionKeyFile(env) || path.join(path.dirname(env.LEDGER_DATA ?? path.resolve('data/ledger.json')), 'secret.key');

function loadKey(): { key: Buffer; source: string } {
	if (cached) return cached;
	const env = encryptionKeyText();
	if (env) return (cached = { key: fromEnv(env), source: 'ENCRYPTION_KEY' });
	const file = keyFilePath();
	try {
		const text = fs.readFileSync(file, 'utf8').trim();
		return (cached = { key: fromEnv(text), source: file });
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
	}
	if (isProduction() && !encryptionKeyFile()) throw new Error('ENCRYPTION_KEY is not set and no key file is configured. Set ENCRYPTION_KEY or ENCRYPTION_KEY_FILE (see DEPLOYMENT.md).');
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const key = randomBytes(32);
	// 'wx': never overwrite a key another process just wrote
	try {
		fs.writeFileSync(file, key.toString('base64') + '\n', { mode: 0o600, flag: 'wx' });
		return (cached = { key, source: file });
	} catch {
		return (cached = { key: fromEnv(fs.readFileSync(file, 'utf8').trim()), source: file });
	}
}

/** Whether a key exists already (set in the environment, or its file present), without making one. */
export function keyAvailable(): boolean {
	if (cached || encryptionKeyText()) return true;
	return fs.existsSync(keyFilePath());
}

/** Where the key comes from, for start-up messages (never the key itself). */
export const keySource = () => loadKey().source;

/** For tests: forget the cached key. */
export const resetKeyCache = () => {
	cached = null;
};

export function seal(plaintext: string, context: string): string {
	const { key } = loadKey();
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', key, iv);
	c.setAAD(Buffer.from(context, 'utf8'));
	const body = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
	return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

/** The plaintext, or null when the value is damaged, for another context, or sealed with another key. */
export function open(sealed: string, context: string): string | null {
	if (!sealed?.startsWith(PREFIX)) return null;
	try {
		const raw = Buffer.from(sealed.slice(PREFIX.length), 'base64url');
		if (raw.length < 29) return null;
		const d = createDecipheriv('aes-256-gcm', loadKey().key, raw.subarray(0, 12));
		d.setAAD(Buffer.from(context, 'utf8'));
		d.setAuthTag(raw.subarray(12, 28));
		return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
	} catch {
		return null;
	}
}

const CHECK_CONTEXT = 'ledger:encryption-key-check';
const CHECK_TEXT = 'campaign-ledger';

/** A value sealed with the current key, stored once so later starts can tell the key changed. */
export const keyCheckValue = () => seal(CHECK_TEXT, CHECK_CONTEXT);

/** True when `check` was sealed with the current key. */
export const keyMatches = (check: string) => open(check, CHECK_CONTEXT) === CHECK_TEXT;
