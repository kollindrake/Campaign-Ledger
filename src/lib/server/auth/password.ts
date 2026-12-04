import { randomBytes } from 'node:crypto';
import { argon2id, argon2Verify } from 'hash-wasm';
import fs from 'node:fs';
import { PASSWORD_MAX, PASSWORD_MIN, PASSWORD_MIN_MFA } from './config';
import commonPasswords from './common-passwords.txt?raw';

// Argon2id password hashing (WebAssembly build: no native binaries, see
// .npmrc). Parameters follow the OWASP Password Storage Cheat Sheet's first
// recommended configuration: 19 MiB memory, 2 iterations, 1 lane. They are
// stored in each hash (PHC string), so raising them later only affects new
// hashes; needsRehash() lets sign-in upgrade old ones.

export const ARGON2 = { memorySize: 19456, iterations: 2, parallelism: 1, hashLength: 32 } as const;

export async function hashPassword(password: string): Promise<string> {
	return argon2id({ password, salt: randomBytes(16), ...ARGON2, outputType: 'encoded' });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
	if (!hash.startsWith('$argon2id$')) return false;
	try {
		return await argon2Verify({ password, hash });
	} catch {
		return false;
	}
}

export function needsRehash(hash: string): boolean {
	const m = hash.match(/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/);
	return !m || Number(m[1]) < ARGON2.memorySize || Number(m[2]) < ARGON2.iterations;
}

// Verified against when the username doesn't exist, so a failed sign-in takes
// the same time either way and doesn't reveal which usernames exist.
let dummy: Promise<string> | null = null;
export async function burnVerify(password: string): Promise<void> {
	dummy ??= hashPassword(randomBytes(18).toString('base64'));
	await verifyPassword(password, await dummy);
}

// ---------- policy (NIST SP 800-63B-4) ----------
// Length over complexity: at least 8 characters, up to 256, any characters (spaces and
// passphrases welcome, no composition rules, no forced periodic changes).
// Rejected: the 20,000 most common passwords of 8+ characters, the
// username, name or email, one repeated character, and keyboard or alphabet
// runs. Existing passwords are not re-checked; the rules apply when a
// password is chosen. Extra words can be blocked with PASSWORD_BLOCKLIST_FILE
// (one per line).

let blocklist: Set<string> | null = null;
function blocked(): Set<string> {
	if (blocklist) return blocklist;
	const words = commonPasswords.split('\n');
	const extra = process.env.PASSWORD_BLOCKLIST_FILE;
	if (extra) {
		try {
			words.push(...fs.readFileSync(extra, 'utf8').split('\n'));
		} catch {
			console.warn(`[auth] PASSWORD_BLOCKLIST_FILE ${extra} could not be read; using the built-in list only.`);
		}
	}
	blocklist = new Set(words.map((w) => w.trim().toLowerCase()).filter((w) => w && !w.startsWith('#')));
	return blocklist;
}

const RUNS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiopasdfghjklzxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm', 'qwertzuiopasdfghjklyxcvbnm', 'azertyuiopqsdfghjklmwxcvbn'];

export interface PasswordContext {
	username?: string;
	name?: string;
	email?: string | null;
	/** the account uses two-factor sign-in (shorter minimum) */
	mfa?: boolean;
}

export const minLength = (mfa = false) => (mfa ? PASSWORD_MIN_MFA : PASSWORD_MIN);

/** Why a new password is not acceptable (null when it is). `confirm` null skips the match check. */
export function passwordProblem(password: string, confirm: string | null, ctx: PasswordContext | string = {}): string | null {
	const c: PasswordContext = typeof ctx === 'string' ? { username: ctx } : ctx;
	const min = minLength(c.mfa);
	if ([...password].length < min) return `Use at least ${min} characters. A few unrelated words make a good passphrase.`;
	if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
	const lower = password.toLowerCase();
	const squashed = lower.replace(/[\s._-]+/g, '');
	if (c.username && (lower === c.username.toLowerCase() || squashed === c.username.toLowerCase().replace(/[._-]+/g, ''))) return "Don't use your username as your password.";
	const local = c.email?.split('@')[0]?.toLowerCase();
	if (local && local.length >= 4 && squashed === local.replace(/[._-]+/g, '')) return "Don't use your email address as your password.";
	if (c.email && lower === c.email.toLowerCase()) return "Don't use your email address as your password.";
	const name = c.name?.toLowerCase().replace(/[\s._-]+/g, '');
	if (name && name.length >= 4 && squashed.replace(/\d+$/, '') === name) return "Don't use your name as your password.";
	if (new Set(lower).size <= 2) return 'That password is too repetitive. Try a few unrelated words.';
	const bare = squashed.replace(/[^a-z0-9]/g, '');
	if (bare.length >= 6 && RUNS.some((r) => r.includes(bare) || [...r].reverse().join('').includes(bare))) return 'That is a keyboard or alphabet sequence. Try a few unrelated words.';
	const list = blocked();
	if (list.has(lower) || list.has(squashed) || list.has(lower.replace(/[\d!@#$%^&*?.]+$/, '')) || /^(password|passw0rd|letmein|qwerty|campaign ?ledger)/.test(squashed) && squashed.length < 20)
		return 'That password is too common and is on lists attackers try first. Choose something else.';
	if (confirm !== null && password !== confirm) return "The passwords don't match.";
	return null;
}
