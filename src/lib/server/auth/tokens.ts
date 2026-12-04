import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

// Tokens for invitation links and sign-in cookies: 32 random bytes (256 bits)
// from the OS CSPRNG, base64url. Only their SHA-256 is stored; with this much
// entropy a fast hash is the right tool (nothing to brute-force), and a
// leaked database can't be turned back into working links or sessions.

export const newToken = () => randomBytes(32).toString('base64url');

export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

/** Cheap shape check before any lookup. */
export const tokenShape = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

export function sameHash(a: string, b: string): boolean {
	const x = Buffer.from(a, 'hex');
	const y = Buffer.from(b, 'hex');
	return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export const newId = (prefix: string) => `${prefix}-${randomBytes(9).toString('base64url')}`;
