// Authentication settings, read from the environment on each use so tests
// (and a restarted container) see the current value.

const truthy = (v: string | undefined) => ['true', '1', 'yes', 'on'].includes((v ?? '').trim().toLowerCase());

function num(v: string | undefined, fallback: number, min: number, max: number): number {
	const n = Number(v);
	return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/**
 * GM_SETUP_ENABLED=true opens /setup (create the first Game Master). Off
 * unless set. ADMIN_SETUP_ENABLED, its name before the Game Master roles, is
 * still read when GM_SETUP_ENABLED is not set at all.
 */
export const gmSetupEnabled = (env: Record<string, string | undefined> = process.env) =>
	truthy(env.GM_SETUP_ENABLED !== undefined && env.GM_SETUP_ENABLED !== '' ? env.GM_SETUP_ENABLED : env.ADMIN_SETUP_ENABLED);

/** True when only the old variable name is set (for a start-up notice). */
export const usesLegacySetupVar = (env: Record<string, string | undefined> = process.env) => !env.GM_SETUP_ENABLED && !!env.ADMIN_SETUP_ENABLED;

/** Default lifetime of a new invitation or password-reset link, in hours (INVITE_EXPIRY_HOURS, default 72). */
export const inviteExpiryHours = (env: Record<string, string | undefined> = process.env) => num(env.INVITE_EXPIRY_HOURS, 72, 1, 24 * 90);

/** How long a sign-in lasts, in days (SESSION_DAYS, default 14). */
export const sessionDays = (env: Record<string, string | undefined> = process.env) => num(env.SESSION_DAYS, 14, 1, 365);

/** Invitation lifetimes a Game Master can pick, in hours. The configured default is always offered. */
export function expiryChoices(env: Record<string, string | undefined> = process.env, extra: number[] = []): { hours: number; label: string }[] {
	const base = [24, 72, 168, 336];
	const def = inviteExpiryHours(env);
	const all = [...new Set([...base, def, ...extra])].sort((a, b) => a - b);
	return all.map((h) => ({ hours: h, label: h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}` }));
}

/** Minimum length for every account (Kollin's choice, 2026-12-04; NIST SP 800-63B-4's floor with blocklist checks). */
export const PASSWORD_MIN = 8;
/** Minimum length when the account also uses two-factor sign-in (the same today). */
export const PASSWORD_MIN_MFA = 8;
export const PASSWORD_MAX = 256;
