import type { Cookies } from '@sveltejs/kit';
import type { AuthSession, LedgerData, User } from '#lib/types';
import { db, mutate } from '../store';
import { ensureAuthTables } from './accounts';
import { sessionDays } from './config';
import { statusOf } from './permissions';
import { hashToken, newToken, tokenShape } from './tokens';

// Server-side sessions. The cookie holds a random token; the ledger stores
// only its SHA-256 (the session id), so a copy of the database can't be used
// to sign in. Each request looks the session up and re-reads the account, so
// disabling an account, changing its role or deleting it takes effect on the
// very next request. Disabling or deleting also deletes its sessions.

export const SESSION_COOKIE = 'ledger_session';
/** lastSeenAt is written at most this often, so browsing doesn't write to the database on every click */
const TOUCH_MS = 60 * 60_000;

export function sessionCookieOptions(url: URL, maxAgeSeconds?: number) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		// SvelteKit treats http://localhost as secure too; elsewhere follow the scheme
		secure: url.protocol === 'https:',
		...(maxAgeSeconds ? { maxAge: maxAgeSeconds } : {})
	};
}

export function startSession(user: User, meta: { ip: string | null; userAgent: string | null }, now = Date.now()): { token: string; maxAge: number } {
	const token = newToken();
	const days = sessionDays();
	const at = new Date(now).toISOString();
	mutate((data) => {
		ensureAuthTables(data);
		// drop this account's expired sessions while we're here
		data.sessions = data.sessions.filter((s) => Date.parse(s.expiresAt) > now);
		const s: AuthSession = {
			id: hashToken(token),
			userId: user.id,
			createdAt: at,
			expiresAt: new Date(now + days * 86_400_000).toISOString(),
			lastSeenAt: at,
			ip: meta.ip,
			userAgent: meta.userAgent?.slice(0, 200) ?? null
		};
		data.sessions.push(s);
		const u = data.users.find((x) => x.id === user.id);
		if (u) u.lastLoginAt = at;
	});
	return { token, maxAge: days * 86_400 };
}

/** The signed-in account for a cookie value, or null (unknown, expired, or the account isn't active). */
export function resolveSession(token: string | undefined, now = Date.now()): { user: User; session: AuthSession } | null {
	if (!token || !tokenShape(token)) return null;
	const data = db();
	const id = hashToken(token);
	const session = (data.sessions ?? []).find((s) => s.id === id);
	if (!session || Date.parse(session.expiresAt) <= now) return null;
	const user = data.users.find((u) => u.id === session.userId);
	if (!user || statusOf(user) !== 'active') return null;
	if (now - Date.parse(session.lastSeenAt) > TOUCH_MS) {
		mutate((d) => {
			const s = (d.sessions ?? []).find((x) => x.id === id);
			if (s) s.lastSeenAt = new Date(now).toISOString();
		});
	}
	return { user, session };
}

export function endSession(token: string | undefined) {
	if (!token || !tokenShape(token)) return;
	const id = hashToken(token);
	if (!(db().sessions ?? []).some((s) => s.id === id)) return;
	mutate((data) => {
		data.sessions = data.sessions.filter((s) => s.id !== id);
	});
}

/** Inside a mutate: sign the account out everywhere. Returns how many sessions ended. */
export function revokeSessions(data: LedgerData, userId: string): number {
	ensureAuthTables(data);
	const before = data.sessions.length;
	data.sessions = data.sessions.filter((s) => s.userId !== userId);
	return before - data.sessions.length;
}

export function clearSessionCookie(cookies: Cookies, url: URL) {
	cookies.delete(SESSION_COOKIE, sessionCookieOptions(url));
}
