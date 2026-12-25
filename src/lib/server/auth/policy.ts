import type { LedgerData, MfaRequirement, SecuritySettings, User, AccountType } from '#lib/types';
import { inviteExpiryHours, sessionDays } from './config';
import { accountType, assignedRoles } from './roles';

// Security settings (Campaign Settings → Accounts & Roles → Security). Stored as
// one row in `securitySettings`; anything not set there falls back to the
// defaults below, and the environment variables (INVITE_EXPIRY_HOURS,
// SESSION_DAYS, SESSION_IDLE_HOURS) give the defaults for their settings.

export interface SecurityPolicy {
	mfa: Record<AccountType, MfaRequirement>;
	/** sign out after this many hours without a request */
	sessionIdleHours: number;
	/** sign out this many days after signing in, however active */
	sessionDays: number;
	/** default lifetime of an invitation link */
	inviteHours: number;
	/** default lifetime of a password-reset link */
	resetHours: number;
	/** audit events older than this are removed */
	auditRetentionDays: number;
}

export const LIMITS = {
	sessionIdleHours: { min: 1, max: 24 * 90 },
	sessionDays: { min: 1, max: 365 },
	inviteHours: { min: 1, max: 24 * 90 },
	resetHours: { min: 1, max: 24 * 14 },
	auditRetentionDays: { min: 30, max: 3650 }
} as const;

const num = (v: string | undefined, fallback: number, min: number, max: number) => {
	const n = Number(v);
	return v !== undefined && v !== '' && Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

export function defaultPolicy(env: Record<string, string | undefined> = process.env): SecurityPolicy {
	const invite = inviteExpiryHours(env);
	return {
		// the Master User always; the others may, unless their type, a role or their own account requires it
		mfa: { master_user: 'required', operator_user: 'optional', standard_user: 'optional' },
		sessionIdleHours: num(env.SESSION_IDLE_HOURS, 24 * 7, LIMITS.sessionIdleHours.min, LIMITS.sessionIdleHours.max),
		sessionDays: sessionDays(env),
		inviteHours: invite,
		resetHours: Math.min(invite, 24),
		auditRetentionDays: 365
	};
}

const clamp = (v: unknown, k: keyof typeof LIMITS, fallback: number) => {
	const n = Number(v);
	return Number.isFinite(n) && n >= LIMITS[k].min && n <= LIMITS[k].max ? Math.round(n) : fallback;
};

export function securityPolicy(data: LedgerData, env: Record<string, string | undefined> = process.env): SecurityPolicy {
	const d = defaultPolicy(env);
	const s = (data.securitySettings ?? []).find((x) => x.id === 'security');
	if (!s) return d;
	const req = (r: AccountType): MfaRequirement => (s.mfa?.[r] === 'required' || s.mfa?.[r] === 'optional' ? s.mfa[r]! : d.mfa[r]);
	return {
		mfa: { master_user: 'required', operator_user: req('operator_user'), standard_user: req('standard_user') },
		sessionIdleHours: clamp(s.sessionIdleHours, 'sessionIdleHours', d.sessionIdleHours),
		sessionDays: clamp(s.sessionDays, 'sessionDays', d.sessionDays),
		inviteHours: clamp(s.inviteHours, 'inviteHours', d.inviteHours),
		resetHours: clamp(s.resetHours, 'resetHours', d.resetHours),
		auditRetentionDays: clamp(s.auditRetentionDays, 'auditRetentionDays', d.auditRetentionDays)
	};
}

/** Inside a mutate: store the settings row. */
export function saveSecuritySettings(data: LedgerData, next: Omit<SecuritySettings, 'id'>) {
	data.securitySettings ??= [];
	const row: SecuritySettings = { id: 'security', ...next };
	const i = data.securitySettings.findIndex((x) => x.id === 'security');
	if (i >= 0) data.securitySettings[i] = row;
	else data.securitySettings.push(row);
}

/** Why this account must use two-factor sign-in, or null when it's optional. */
export function mfaRequirementOf(data: LedgerData, user: User): 'master' | 'type' | 'role' | 'account' | null {
	const type = accountType(data, user);
	if (type === 'master_user') return 'master';
	const policy = securityPolicy(data).mfa;
	// "Standard User" covers everyone: someone who becomes an Operator User doesn't get out of it
	if (policy[type] === 'required' || policy.standard_user === 'required') return 'type';
	if (assignedRoles(data, user).some((r) => r.requireMfa)) return 'role';
	if (user.mfaRequired) return 'account';
	return null;
}

/** Must this account use two-factor sign-in? The Master User always; others by account type, by a role they hold, or by their own Require 2FA switch. */
export const mfaRequiredFor = (data: LedgerData, user: User) => mfaRequirementOf(data, user) !== null;
