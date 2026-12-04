import { randomBytes } from 'node:crypto';
import { argon2id, argon2Verify } from 'hash-wasm';
import { PASSWORD_MAX, PASSWORD_MIN } from './config';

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

/** null when acceptable, else a message for the form. */
export function passwordProblem(password: string, confirm: string, username = ''): string | null {
	if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
	if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
	if (username && password.toLowerCase() === username.toLowerCase()) return "Don't use your username as your password.";
	if (password !== confirm) return "The passwords don't match.";
	return null;
}
