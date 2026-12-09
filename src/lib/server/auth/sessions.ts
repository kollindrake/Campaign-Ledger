import type { Cookies } from '@sveltejs/kit';
import type { AuthSession, LedgerData, User } from '#lib/types';
import { changed, db, mutate } from '../store';
import { ensureAuthTables } from './accounts';
import { securityPolicy } from './policy';
import { statusOf } from './permissions';
import { hashToken, newToken, tokenShape } from './tokens';

// Server-side sessions. The cookie holds a random token; the ledger stores
// only its SHA-256 (the session id), so a copy of the database can't be used
// to sign in. Each request looks the session up and re-reads the account, so
// disabling an account, changing its role or deleting it takes effect on the
// very next request. Disabling or deleting also deletes its sessions.
//
// Two limits from the security settings: an absolute lifetime (sessionDays,
// from sign-in) and an inactivity timeout (sessionIdleHours since the last
// request). Either one ends the session.

export const SESSION_COOKIE = 'ledger_session';
/** lastSeenAt is written at most this often, so browsing doesn't write to the database on every click */
const TOUCH_MS = 5 * 60_000;
/** a password confirmed this recently covers sensitive changes without asking again */
export const RECENT_AUTH_MS = 10 * 60_000;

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

/** Why a stored session no longer works, or null while it does. */
export function sessionEnded(data: LedgerData, s: AuthSession, now = Date.now()): 'expired' | 'idle' | null {
	if (Date.parse(s.expiresAt) <= now) return 'expired';
	const idle = securityPolicy(data).sessionIdleHours * 3_600_000;
	if (now - Date.parse(s.lastSeenAt) > idle) return 'idle';
	return null;
}

export function startSession(
	user: User,
	meta: { ip: string | null; userAgent: string | null; mfa?: boolean; notice?: string | null },
	now = Date.now()
): { token: string; maxAge: number } {
	const token = newToken();
	const at = new Date(now).toISOString();
	let days = 14;
	mutate((data) => {
		ensureAuthTables(data);
		days = securityPolicy(data).sessionDays;
		// drop sessions that have ended while we're here
		data.sessions = data.sessions.filter((s) => !sessionEnded(data, s, now));
		const s: AuthSession = {
			id: hashToken(token),
			userId: user.id,
			createdAt: at,
			expiresAt: new Date(now + days * 86_400_000).toISOString(),
			lastSeenAt: at,
			ip: meta.ip,
			userAgent: meta.userAgent?.slice(0, 300) ?? null,
			mfa: !!meta.mfa,
			authAt: at,
			notice: meta.notice ?? null
		};
		data.sessions.push(s);
		changed('sessions', s);
		const u = data.users.find((x) => x.id === user.id);
		if (u) {
			u.lastLoginAt = at;
			changed('users', u);
		}
	}, { tracked: 'start session' });
	return { token, maxAge: days * 86_400 };
}

/** The signed-in account for a cookie value, or null (unknown, expired, idle too long, or the account isn't active). */
export function resolveSession(token: string | undefined, now = Date.now()): { user: User; session: AuthSession } | null {
	if (!token || !tokenShape(token)) return null;
	const data = db();
	const id = hashToken(token);
	const session = (data.sessions ?? []).find((s) => s.id === id);
	if (!session) return null;
	if (sessionEnded(data, session, now)) {
		mutate((d) => {
			d.sessions = d.sessions.filter((s) => s.id !== id);
		}, { tracked: 'end expired session' });
		return null;
	}
	const user = data.users.find((u) => u.id === session.userId);
	if (!user || statusOf(user) !== 'active') return null;
	if (now - Date.parse(session.lastSeenAt) > TOUCH_MS) {
		mutate((d) => {
			const s = (d.sessions ?? []).find((x) => x.id === id);
			if (s) {
				s.lastSeenAt = new Date(now).toISOString();
				changed('sessions', s);
			}
		}, { tracked: 'session seen' });
	}
	return { user, session };
}

export function endSession(token: string | undefined): AuthSession | null {
	if (!token || !tokenShape(token)) return null;
	const id = hashToken(token);
	const s = (db().sessions ?? []).find((x) => x.id === id);
	if (!s) return null;
	mutate((data) => {
		data.sessions = data.sessions.filter((x) => x.id !== id);
	}, { tracked: 'sign out' });
	return s;
}

/** Inside a mutate: sign the account out everywhere, or everywhere but `keep`. Returns how many sessions ended. */
export function revokeSessions(data: LedgerData, userId: string, keep: string | null = null): number {
	ensureAuthTables(data);
	const before = data.sessions.length;
	data.sessions = data.sessions.filter((s) => s.userId !== userId || s.id === keep);
	return before - data.sessions.length;
}

/** Inside a mutate: mark the session as having just confirmed the password (and code). */
export function markAuthenticated(data: LedgerData, sessionId: string | null, opts: { mfa?: boolean } = {}, now = Date.now()) {
	const s = sessionId ? (data.sessions ?? []).find((x) => x.id === sessionId) : undefined;
	if (!s) return;
	s.authAt = new Date(now).toISOString();
	if (opts.mfa) s.mfa = true;
	changed('sessions', s);
}

export const recentlyAuthenticated = (s: AuthSession | null | undefined, now = Date.now()) => !!s?.authAt && now - Date.parse(s.authAt) < RECENT_AUTH_MS;

export function clearSessionCookie(cookies: Cookies, url: URL) {
	cookies.delete(SESSION_COOKIE, sessionCookieOptions(url));
}

// ---------- listing (Your account → Sessions) ----------

/** "Firefox on Windows" from a User-Agent header; good enough to recognise a device, never used for security decisions. */
export function deviceLabel(ua: string | null | undefined): string {
	if (!ua) return 'Unknown device';
	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /OPR\/|Opera/.test(ua)
			? 'Opera'
			: /Firefox\//.test(ua)
				? 'Firefox'
				: /Chrome\/|CriOS\//.test(ua)
					? 'Chrome'
					: /Safari\//.test(ua)
						? 'Safari'
						: /curl|wget|node|python|playwright/i.test(ua)
							? 'Script'
							: 'Browser';
	const os = /iPhone|iPad|iPod/.test(ua)
		? 'iOS'
		: /Android/.test(ua)
			? 'Android'
			: /Windows/.test(ua)
				? 'Windows'
				: /Mac OS X|Macintosh/.test(ua)
					? 'macOS'
					: /CrOS/.test(ua)
						? 'ChromeOS'
						: /Linux/.test(ua)
							? 'Linux'
							: null;
	return os ? `${browser} on ${os}` : browser;
}

export interface SessionRow {
	/** a short public handle for the revoke form: never the stored id (a hash of the cookie) itself */
	ref: string;
	device: string;
	ip: string | null;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
	/** idle timeout: when it ends if not used before */
	idleEndsAt: string;
	mfa: boolean;
	current: boolean;
}

/** A stable reference for a session that can go in a form without exposing its id. */
export const sessionRef = (id: string) => hashToken(`ref:${id}`).slice(0, 24);

export function sessionsOf(data: LedgerData, userId: string, currentId: string | null, now = Date.now()): SessionRow[] {
	const idle = securityPolicy(data).sessionIdleHours * 3_600_000;
	return (data.sessions ?? [])
		.filter((s) => s.userId === userId && !sessionEnded(data, s, now))
		.sort((a, b) => (a.id === currentId ? -1 : b.id === currentId ? 1 : b.lastSeenAt.localeCompare(a.lastSeenAt)))
		.map((s) => ({
			ref: sessionRef(s.id),
			device: deviceLabel(s.userAgent),
			ip: s.ip,
			createdAt: s.createdAt,
			lastSeenAt: s.lastSeenAt,
			expiresAt: s.expiresAt,
			idleEndsAt: new Date(Math.min(Date.parse(s.expiresAt), Date.parse(s.lastSeenAt) + idle)).toISOString(),
			mfa: !!s.mfa,
			current: s.id === currentId
		}));
}
