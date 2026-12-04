// Authentication settings, read from the environment on each use so tests
// (and a restarted container) see the current value.

const truthy = (v: string | undefined) => ['true', '1', 'yes', 'on'].includes((v ?? '').trim().toLowerCase());

function num(v: string | undefined, fallback: number, min: number, max: number): number {
	const n = Number(v);
	return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/** ADMIN_SETUP_ENABLED=true opens /setup (create the first administrator). Off unless set. */
export const adminSetupEnabled = (env: Record<string, string | undefined> = process.env) => truthy(env.ADMIN_SETUP_ENABLED);

/** Default lifetime of a new invitation or password-reset link, in hours (INVITE_EXPIRY_HOURS, default 72). */
export const inviteExpiryHours = (env: Record<string, string | undefined> = process.env) => num(env.INVITE_EXPIRY_HOURS, 72, 1, 24 * 90);

/** How long a sign-in lasts, in days (SESSION_DAYS, default 14). */
export const sessionDays = (env: Record<string, string | undefined> = process.env) => num(env.SESSION_DAYS, 14, 1, 365);

/** Invitation lifetimes an administrator can pick, in hours. The configured default is always offered. */
export function expiryChoices(env: Record<string, string | undefined> = process.env): { hours: number; label: string }[] {
	const base = [24, 72, 168, 336];
	const def = inviteExpiryHours(env);
	const all = [...new Set([...base, def])].sort((a, b) => a - b);
	return all.map((h) => ({ hours: h, label: h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}` }));
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 256;
