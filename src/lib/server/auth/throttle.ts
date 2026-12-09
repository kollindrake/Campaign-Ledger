import type { AuthThrottle, LedgerData } from '#lib/types';
import { changed } from '../store';

// Sign-in throttling that survives restarts (stored with the ledger, so in
// PostgreSQL in production). Failed attempts are counted per account and per
// address; past a threshold the key is locked for a while, and each further
// round of failures locks it for longer, up to an hour. Locks always expire
// on their own (no permanent lockouts), a successful sign-in clears the
// account's counter, and a quiet day clears any counter.
//
// What counts as a failure: a wrong password, a wrong authenticator or
// recovery code, and a wrong current password before a sensitive change.
//
// Account counters are stored only for accounts that exist; names that don't
// match an account are counted in memory with the same rule, so a lock looks
// the same either way and nobody can fill the table with made-up usernames.
// The message is always the same generic "Too many attempts".

export interface ThrottleRule {
	/** failures before the first lock */
	every: number;
	/** lock lengths in seconds for the 1st, 2nd, ... lock; the last one repeats */
	locks: number[];
}

export const RULES = {
	/** per account: 5 failures → 1 min, 10 → 5 min, 15 → 15 min, then 1 h per 5 more */
	account: { every: 5, locks: [60, 300, 900, 3600] },
	/** per address: 20 failures → 1 min, 40 → 5 min, 60 → 15 min, then 1 h per 20 more */
	ip: { every: 20, locks: [60, 300, 900, 3600] }
} satisfies Record<string, ThrottleRule>;

const QUIET_MS = 24 * 3_600_000;
/** stored rows at most; the oldest unlocked address rows go first */
const MAX_ROWS = 5000;

export const accountKey = (userId: string) => `acct:${userId}`;
export const ipKey = (ip: string) => `ip:${ip}`;

const ruleFor = (key: string): ThrottleRule => (key.startsWith('ip:') ? RULES.ip : RULES.account);

/** Seconds left on a lock, else 0. */
export function lockLeft(t: AuthThrottle | undefined | null, now = Date.now()): number {
	if (!t?.lockedUntil) return 0;
	const left = Date.parse(t.lockedUntil) - now;
	return left > 0 ? Math.ceil(left / 1000) : 0;
}

/** Count one failure on a row (new or existing). Returns the lock it started, in seconds, else 0. */
export function countFailure(t: AuthThrottle, rule: ThrottleRule, now = Date.now()): number {
	const at = new Date(now).toISOString();
	if (now - Date.parse(t.lastAt) > QUIET_MS && !lockLeft(t, now)) Object.assign(t, { failures: 0, firstAt: at, lockedUntil: null });
	t.failures++;
	t.lastAt = at;
	if (t.failures % rule.every !== 0) return 0;
	const n = t.failures / rule.every;
	const seconds = rule.locks[Math.min(n, rule.locks.length) - 1];
	t.lockedUntil = new Date(now + seconds * 1000).toISOString();
	return seconds;
}

const fresh = (key: string, now: number): AuthThrottle => {
	const at = new Date(now).toISOString();
	return { key, failures: 0, firstAt: at, lastAt: at, lockedUntil: null };
};

// ---------- stored (accounts that exist, addresses) ----------

export function throttleWait(data: LedgerData, keys: string[], now = Date.now()): number {
	const rows = data.authThrottles ?? [];
	return Math.max(0, ...keys.map((k) => lockLeft(rows.find((t) => t.key === k), now)));
}

/** Inside a mutate: count a failure for each key. Returns the locks that started, by key. */
export function recordFailure(data: LedgerData, keys: string[], now = Date.now()): Record<string, number> {
	data.authThrottles ??= [];
	changed('authThrottles');
	prune(data, now);
	const started: Record<string, number> = {};
	for (const key of keys) {
		let t = data.authThrottles.find((x) => x.key === key);
		if (!t) data.authThrottles.push((t = fresh(key, now)));
		const s = countFailure(t, ruleFor(key), now);
		if (s) started[key] = s;
	}
	if (data.authThrottles.length > MAX_ROWS) {
		const drop = new Set(
			data.authThrottles
				.filter((t) => t.key.startsWith('ip:') && !lockLeft(t, now))
				.sort((a, b) => a.lastAt.localeCompare(b.lastAt))
				.slice(0, data.authThrottles.length - MAX_ROWS)
				.map((t) => t.key)
		);
		data.authThrottles = data.authThrottles.filter((t) => !drop.has(t.key));
	}
	return started;
}

/** Inside a mutate: forget the key's failures (after a successful sign-in). */
export function clearFailures(data: LedgerData, key: string) {
	if ((data.authThrottles ?? []).some((t) => t.key === key)) data.authThrottles = data.authThrottles.filter((t) => t.key !== key);
	changed('authThrottles');
}

/** Drop rows that are unlocked and have been quiet for a day. */
export function prune(data: LedgerData, now = Date.now()) {
	const rows = data.authThrottles ?? [];
	if (rows.some((t) => !lockLeft(t, now) && now - Date.parse(t.lastAt) > QUIET_MS)) {
		data.authThrottles = rows.filter((t) => lockLeft(t, now) || now - Date.parse(t.lastAt) <= QUIET_MS);
	}
}

// ---------- in memory (names that match no account) ----------

const unknown = new Map<string, AuthThrottle>();

export function unknownWait(login: string, now = Date.now()): number {
	return lockLeft(unknown.get(login), now);
}

export function unknownFailure(login: string, now = Date.now()): number {
	if (unknown.size > 10_000) {
		for (const [k, t] of unknown) if (!lockLeft(t, now) && now - Date.parse(t.lastAt) > QUIET_MS) unknown.delete(k);
		if (unknown.size > 10_000) unknown.clear();
	}
	let t = unknown.get(login);
	if (!t) unknown.set(login, (t = fresh(`acct:?${login}`, now)));
	return countFailure(t, RULES.account, now);
}

/** For tests. */
export const resetUnknown = () => unknown.clear();

export function waitMessage(seconds: number): string {
	const m = Math.ceil(seconds / 60);
	return `Too many attempts. Try again in ${m} minute${m === 1 ? '' : 's'}.`;
}

export const lockLabel = (seconds: number) => (seconds >= 3600 ? `${seconds / 3600} hour${seconds === 3600 ? '' : 's'}` : `${Math.round(seconds / 60)} minute${seconds === 60 ? '' : 's'}`);
