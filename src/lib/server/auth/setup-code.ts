import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { pick } from '../env';

// The one-time setup code that protects /setup.
//
// While initial setup is switched on and no Master User exists, creating
// the Master User needs this code as well as the setting. Without it, anyone who
// reached the server first (a port left open, a proxy published early) could
// claim the Master User account. The code is:
// - INITIAL_SETUP_TOKEN when set (useful for scripted installs), otherwise
// - random (100 bits), made when the server starts and printed once in the
//   server log, where only someone with access to the container can read it.
// It lives only in memory: a restart makes a new one, and it stops working
// for good once the Master User exists (setup closes).

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

let random: string | null = null;

function makeRandom(): string {
	const bytes = randomBytes(20);
	let out = '';
	for (const b of bytes) out += ALPHABET[b % 32];
	return out.match(/.{4}/g)!.join('-');
}

/** Letters and digits only, upper case: "abcd-efgh" and "ABCDEFGH" match. */
export const normalizeCode = (v: string) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/** The current setup code, as shown to whoever runs the server. */
export function setupCode(env: Record<string, string | undefined> = process.env): string {
	const fixed = pick(env, 'INITIAL_SETUP_TOKEN');
	if (fixed) return fixed;
	return (random ??= makeRandom());
}

/** Whether `given` is the setup code (constant-time). */
export function setupCodeMatches(given: unknown, env: Record<string, string | undefined> = process.env): boolean {
	if (typeof given !== 'string' || !given.trim()) return false;
	const digest = (s: string) => createHash('sha256').update(normalizeCode(s)).digest();
	return timingSafeEqual(digest(given), digest(setupCode(env)));
}

/** Forget the random code (after the Master User is created, and in tests). */
export function retireSetupCode() {
	random = null;
}
