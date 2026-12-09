import type { Cookies, RequestEvent } from '@sveltejs/kit';
import type { LedgerData, User } from '#lib/types';
import { db, mutate } from '../store';
import { audit } from './accounts';
import { mfaEnabled, verifyMfa } from './mfa';
import { verifyPassword } from './password';
import { clientIp } from './request';
import { markAuthenticated, recentlyAuthenticated, SESSION_COOKIE, sessionCookieOptions, startSession } from './sessions';
import { accountKey, clearFailures, ipKey, lockLabel, recordFailure, throttleWait, unknownFailure, unknownWait, waitMessage } from './throttle';
import { hashToken, newToken, tokenShape } from './tokens';

// The steps of signing in that more than one page shares: counting
// failures (with security events), the two-factor challenge between the
// password and the code, starting the session, and confirming who you are
// again before a sensitive change.

type Ev = Pick<RequestEvent, 'getClientAddress' | 'request' | 'cookies' | 'url'>;

// ---------- failures ----------

/**
 * Inside a mutate: count a failed password or code for the account (or the
 * unknown name) and the address, and log it. Returns seconds locked, if this
 * failure started a lock.
 */
export function noteFailure(data: LedgerData, opts: { user: User | null; login?: string; ip: string; what: string }): number {
	const keys = [ipKey(opts.ip), ...(opts.user ? [accountKey(opts.user.id)] : [])];
	const started = recordFailure(data, keys);
	let lock = 0;
	if (opts.user) {
		audit(data, { actor: null, action: 'auth.failed', target: opts.user, detail: opts.what, ip: opts.ip });
		const s = started[accountKey(opts.user.id)];
		if (s) {
			audit(data, { actor: null, action: 'auth.locked', target: opts.user, detail: `sign-in paused for ${lockLabel(s)} after repeated failures`, ip: opts.ip });
			lock = s;
		}
	} else if (opts.login !== undefined) {
		lock = unknownFailure(opts.login);
	}
	const sIp = started[ipKey(opts.ip)];
	if (sIp) {
		audit(data, { actor: null, action: 'auth.address-locked', detail: `sign-in from this address paused for ${lockLabel(sIp)} after repeated failures`, ip: opts.ip });
		lock = Math.max(lock, sIp);
	}
	return lock;
}

/** Seconds the account (or unknown name) or the address must wait, else 0. */
export function signInWait(data: LedgerData, opts: { user: User | null; login?: string; ip: string }, now = Date.now()): number {
	const stored = throttleWait(data, [ipKey(opts.ip), ...(opts.user ? [accountKey(opts.user.id)] : [])], now);
	return Math.max(stored, !opts.user && opts.login !== undefined ? unknownWait(opts.login, now) : 0);
}

// ---------- the two-factor step ----------
// After the right password, an account with two-factor gets a short-lived
// challenge (in memory: a restart just means signing in again) and a cookie
// for /login, then types its code. Five wrong codes end the challenge.

export const MFA_COOKIE = 'ledger_mfa';
const CHALLENGE_MS = 5 * 60_000;
const CHALLENGE_TRIES = 5;

interface Challenge {
	userId: string;
	next: string;
	createdAt: number;
	tries: number;
	staySignedIn: boolean;
}
const challenges = new Map<string, Challenge>();

export function startChallenge(cookies: Cookies, url: URL, userId: string, next: string, now = Date.now()) {
	for (const [k, c] of challenges) if (now - c.createdAt > CHALLENGE_MS) challenges.delete(k);
	const token = newToken();
	challenges.set(hashToken(token), { userId, next, createdAt: now, tries: 0, staySignedIn: true });
	cookies.set(MFA_COOKIE, token, { path: '/login', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: CHALLENGE_MS / 1000 });
}

export function readChallenge(cookies: Cookies, now = Date.now()): (Challenge & { id: string }) | null {
	const token = cookies.get(MFA_COOKIE);
	if (!token || !tokenShape(token)) return null;
	const id = hashToken(token);
	const c = challenges.get(id);
	if (!c || now - c.createdAt > CHALLENGE_MS) {
		challenges.delete(id);
		return null;
	}
	return { ...c, id };
}

/** Count a wrong code; returns false once the challenge is used up. */
export function challengeMiss(id: string): boolean {
	const c = challenges.get(id);
	if (!c) return false;
	c.tries++;
	if (c.tries >= CHALLENGE_TRIES) {
		challenges.delete(id);
		return false;
	}
	return true;
}

export function endChallenge(cookies: Cookies, id?: string) {
	if (id) challenges.delete(id);
	cookies.delete(MFA_COOKIE, { path: '/login' });
}

// ---------- finishing ----------

/** How many failed sign-ins since the last successful one (for the sign-in alert). */
function failuresSinceLastLogin(data: LedgerData, user: User): number {
	const since = user.lastLoginAt ?? '';
	let n = 0;
	for (let i = (data.auditLog ?? []).length - 1; i >= 0; i--) {
		const a = data.auditLog[i];
		if (a.at <= since) break;
		if (a.targetId === user.id && a.action === 'auth.failed') n++;
	}
	return n;
}

/** Start the session after every factor passed, and log it. */
export function completeSignIn(event: Ev, user: User, method: 'password' | 'totp' | 'recovery') {
	const ip = clientIp(event);
	const data = db();
	const prefs = data.users.find((u) => u.id === user.id)?.preferences ?? {};
	const failed = prefs.signInAlerts === false ? 0 : failuresSinceLastLogin(data, user);
	mutate((d) => {
		clearFailures(d, accountKey(user.id));
		audit(d, { actor: user, action: 'auth.signed-in', target: user, detail: method === 'password' ? 'password' : method === 'totp' ? 'password and authenticator code' : 'password and recovery code', ip });
	}, { tracked: 'sign-in' });
	const notice = failed ? `${failed} failed sign-in attempt${failed === 1 ? ' was' : 's were'} made on your account since you last signed in. If that wasn't you, change your password.` : null;
	const { token, maxAge } = startSession(user, { ip, userAgent: event.request.headers.get('user-agent'), mfa: method !== 'password', notice });
	// "Stay signed in" off: a browser-session cookie (the server-side limits still apply)
	event.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(event.url, prefs.staySignedIn === false ? undefined : maxAge));
}

// ---------- confirming again before a sensitive change ----------

export type Confirm = { ok: true } | { ok: false; field: 'current' | 'code'; error: string };

/**
 * Before a sensitive change (password, two-factor, recovery codes): the
 * current password, unless it was confirmed in this session in the last ten
 * minutes, and with `code` the authenticator or recovery code as well when
 * the account has two-factor. Wrong answers count towards the sign-in limits.
 */
export async function confirmIdentity(event: Ev & { locals: App.Locals }, form: FormData, opts: { alwaysPassword?: boolean; code?: boolean } = {}): Promise<Confirm> {
	const user = event.locals.user!;
	const ip = clientIp(event);
	const data = db();
	const sessionId = event.locals.sessionId;
	const session = (data.sessions ?? []).find((s) => s.id === sessionId);
	const wait = signInWait(data, { user, ip });
	if (wait) return { ok: false, field: 'current', error: waitMessage(wait) };

	const needPassword = opts.alwaysPassword || !recentlyAuthenticated(session);
	if (needPassword) {
		const password = String(form.get('current') ?? '');
		const cred = (data.credentials ?? []).find((c) => c.userId === user.id);
		if (!password) return { ok: false, field: 'current', error: 'Enter your current password.' };
		// never truncated: an over-long password is simply wrong
		if (!cred || password.length > 1024 || !(await verifyPassword(password, cred.passwordHash))) {
			mutate((d) => noteFailure(d, { user, ip, what: 'wrong current password' }), { tracked: 'confirm identity' });
			return { ok: false, field: 'current', error: "That isn't your current password." };
		}
	}
	const needCode = opts.code && mfaEnabled(data, user.id);
	if (needCode) {
		const code = String(form.get('code') ?? '');
		if (!code.trim()) return { ok: false, field: 'code', error: 'Enter a code from your authenticator app.' };
		const res = mutate(
			(d) => {
				const r = verifyMfa(d, user, code);
				if (!r.ok) noteFailure(d, { user, ip, what: 'wrong two-factor code' });
				return r;
			},
			{ tracked: 'confirm identity' }
		);
		if (!res.ok) return { ok: false, field: 'code', error: res.reason === 'replay' ? 'That code was just used. Wait for the next one.' : "That code isn't right. Check your authenticator app and try again." };
	}
	if (needPassword || needCode) mutate((d) => markAuthenticated(d, sessionId ?? null), { tracked: 'confirm identity' });
	return { ok: true };
}

/** Does the next sensitive change need the current password? (For showing the field.) */
export function needsPassword(locals: App.Locals): boolean {
	const s = (db().sessions ?? []).find((x) => x.id === locals.sessionId);
	return !recentlyAuthenticated(s);
}
