import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Secret, TOTP, URI } from 'otpauth';
import QRCode from 'qrcode';
import type { LedgerData, User, UserMfa } from '#lib/types';
import { open, seal } from './secret-box';
import { changed } from '../store';

// Two-factor sign-in with an authenticator app: TOTP (RFC 6238), SHA-1,
// 6 digits, 30 seconds, the settings every common app supports (Microsoft
// and Google Authenticator, Aegis, Bitwarden, 1Password...). Codes are
// checked with the `otpauth` library; one step either side is accepted for
// clock drift, and a code is never accepted twice (lastUsedStep).
//
// Secrets: 160 random bits, stored encrypted (./secret-box) and bound to
// the account. During setup the new secret travels in the form as a sealed
// value (nothing is stored until the first code is confirmed), valid for
// 30 minutes.
//
// Recovery codes: 10 single-use codes of 80 random bits, shown once; only
// their SHA-256 is stored (with this much entropy a fast hash can't be
// brute-forced).

export const TOTP_PERIOD = 30;
const DIGITS = 6;
const ENROLL_MS = 30 * 60_000;
export const RECOVERY_COUNT = 10;

const secretContext = (userId: string) => `mfa-secret:${userId}`;
const enrollContext = (userId: string) => `mfa-enroll:${userId}`;

export const mfaOf = (data: LedgerData, userId: string): UserMfa | null => (data.mfa ?? []).find((m) => m.userId === userId) ?? null;
export const mfaEnabled = (data: LedgerData, userId: string) => !!mfaOf(data, userId);

function totp(base32: string, user: Pick<User, 'handle'>, issuer: string) {
	return new TOTP({ issuer, label: user.handle, algorithm: 'SHA1', digits: DIGITS, period: TOTP_PERIOD, secret: Secret.fromBase32(base32) });
}

// ---------- setup ----------

export interface Enrollment {
	/** sealed secret for the confirm form */
	token: string;
	/** for typing into an app by hand, in groups of four */
	manualKey: string;
	uri: string;
	qrSvg: string;
}

export async function startEnrollment(user: Pick<User, 'id' | 'handle'>, issuer: string, now = Date.now()): Promise<Enrollment> {
	const base32 = new Secret({ size: 20 }).base32;
	const uri = URI.stringify(totp(base32, user, issuer));
	const qrSvg = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
	return {
		token: seal(JSON.stringify({ s: base32, t: now }), enrollContext(user.id)),
		manualKey: base32.replace(/(.{4})/g, '$1 ').trim(),
		uri,
		qrSvg
	};
}

/** Re-render a setup from its sealed token (after a wrong code), or null when it is invalid or older than 30 minutes. */
export async function resumeEnrollment(token: string, user: Pick<User, 'id' | 'handle'>, issuer: string, now = Date.now()): Promise<Enrollment | null> {
	const base32 = enrollSecret(token, user.id, now);
	if (!base32) return null;
	const uri = URI.stringify(totp(base32, user, issuer));
	return { token, manualKey: base32.replace(/(.{4})/g, '$1 ').trim(), uri, qrSvg: await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
}

function enrollSecret(token: string, userId: string, now: number): string | null {
	const raw = open(token, enrollContext(userId));
	if (!raw) return null;
	try {
		const { s, t } = JSON.parse(raw) as { s: string; t: number };
		return typeof s === 'string' && typeof t === 'number' && now - t >= -60_000 && now - t < ENROLL_MS ? s : null;
	} catch {
		return null;
	}
}

export const normCode = (v: unknown) => String(v ?? '').replace(/[\s-]/g, '').toLowerCase();

/** The 30-second step a 6-digit code matches, or null. */
function matchStep(base32: string, user: Pick<User, 'handle'>, code: string, now: number): number | null {
	if (!/^\d{6}$/.test(code)) return null;
	const delta = totp(base32, user, 'x').validate({ token: code, timestamp: now, window: 1 });
	return delta === null ? null : Math.floor(now / 1000 / TOTP_PERIOD) + delta;
}

/**
 * Inside a mutate: finish setup if `code` is right for the sealed secret.
 * Returns the recovery codes (shown once) or an error.
 */
export function confirmEnrollment(
	data: LedgerData,
	user: User,
	token: string,
	code: string,
	now = Date.now()
): { ok: true; recoveryCodes: string[] } | { ok: false; error: 'expired' | 'code' | 'enabled' } {
	if (mfaEnabled(data, user.id)) return { ok: false, error: 'enabled' };
	const base32 = enrollSecret(token, user.id, now);
	if (!base32) return { ok: false, error: 'expired' };
	const step = matchStep(base32, user, normCode(code), now);
	if (step === null) return { ok: false, error: 'code' };
	const codes = newRecoveryCodes();
	const at = new Date(now).toISOString();
	data.mfa ??= [];
	data.mfa.push({
		userId: user.id,
		secret: seal(base32, secretContext(user.id)),
		enabledAt: at,
		lastUsedStep: step,
		recoveryCodes: codes.map((c) => ({ hash: hashCode(c), usedAt: null })),
		recoveryCreatedAt: at
	});
	return { ok: true, recoveryCodes: codes };
}

// ---------- sign-in ----------

export type MfaCheck = { ok: true; method: 'totp' | 'recovery'; remaining: number } | { ok: false; reason: 'code' | 'replay' | 'unreadable' };

/**
 * Inside a mutate: check a code typed at sign-in (or before a sensitive
 * change). Accepts a 6-digit authenticator code or an unused recovery code;
 * a recovery code is used up.
 */
export function verifyMfa(data: LedgerData, user: User, input: string, now = Date.now()): MfaCheck {
	const m = mfaOf(data, user.id);
	if (!m) return { ok: false, reason: 'code' };
	changed('mfa', m);
	const code = normCode(input);
	const remaining = () => m.recoveryCodes.filter((r) => !r.usedAt).length;
	if (/^\d{6}$/.test(code)) {
		const base32 = open(m.secret, secretContext(user.id));
		if (!base32) return { ok: false, reason: 'unreadable' };
		const step = matchStep(base32, user, code, now);
		if (step === null) return { ok: false, reason: 'code' };
		if (m.lastUsedStep !== null && step <= m.lastUsedStep) return { ok: false, reason: 'replay' };
		m.lastUsedStep = step;
		return { ok: true, method: 'totp', remaining: remaining() };
	}
	if (code.length === 16) {
		const h = hashCode(code);
		const hit = m.recoveryCodes.find((r) => !r.usedAt && same(r.hash, h));
		if (hit) {
			hit.usedAt = new Date(now).toISOString();
			return { ok: true, method: 'recovery', remaining: remaining() };
		}
	}
	return { ok: false, reason: 'code' };
}

// ---------- recovery codes ----------

// Crockford's base32 alphabet: no i, l, o or u, so codes are easy to read back
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

/** 16 characters from a 32-letter alphabet (80 bits), shown as xxxx-xxxx-xxxx-xxxx. */
function recoveryCode(): string {
	const b = randomBytes(16);
	let s = '';
	for (let i = 0; i < 16; i++) s += ALPHABET[b[i] & 31];
	return s.replace(/(.{4})(?=.)/g, '$1-');
}

export const newRecoveryCodes = () => Array.from({ length: RECOVERY_COUNT }, recoveryCode);

export const hashCode = (code: string) => createHash('sha256').update(normCode(code), 'utf8').digest('hex');

function same(a: string, b: string) {
	const x = Buffer.from(a, 'hex');
	const y = Buffer.from(b, 'hex');
	return x.length === y.length && timingSafeEqual(x, y);
}

/** Inside a mutate: replace the account's recovery codes. Returns the new ones (shown once). */
export function regenerateRecoveryCodes(data: LedgerData, userId: string, now = Date.now()): string[] | null {
	const m = mfaOf(data, userId);
	if (!m) return null;
	const codes = newRecoveryCodes();
	m.recoveryCodes = codes.map((c) => ({ hash: hashCode(c), usedAt: null }));
	m.recoveryCreatedAt = new Date(now).toISOString();
	return codes;
}

/** Inside a mutate: turn two-factor off for the account. */
export function removeMfa(data: LedgerData, userId: string): boolean {
	const before = (data.mfa ?? []).length;
	data.mfa = (data.mfa ?? []).filter((m) => m.userId !== userId);
	return data.mfa.length < before;
}

export const recoveryLeft = (m: UserMfa) => m.recoveryCodes.filter((r) => !r.usedAt).length;
