import type { AuditEvent, LedgerData, User } from '#lib/types';
import { primaryCampaign } from '../instance';
import { campaignRoleFor, runsCampaign, statusOf, systemRoleOf } from './permissions';
import { securityPolicy } from './policy';

/** Display name, falling back to the username. */
export const displayName = (u: User) => u.name?.trim() || u.handle;
import { newId } from './tokens';
import { changed } from '../store';

// Accounts: validation, campaign membership, the audit log and the rules
// that keep an installation manageable (never zero active Game Masters).
// Everything here runs inside mutate(), synchronously, so a
// check and the write that depends on it can't interleave with another request.

/** The viewer for requests without a sign-in: a member of nothing, so every campaign answers 404. */
export const ANONYMOUS: User = Object.freeze({ id: 'u-anonymous', name: 'Signed out', handle: '', status: 'disabled', systemRole: 'player' }) as User;

export function ensureAuthTables(data: LedgerData): LedgerData {
	data.credentials ??= [];
	data.invitations ??= [];
	data.sessions ??= [];
	data.auditLog ??= [];
	data.mfa ??= [];
	data.authThrottles ??= [];
	data.securitySettings ??= [];
	return data;
}

// ---------- validation ----------

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

export const normUsername = (v: unknown) => String(v ?? '').trim().toLowerCase();
export const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();
export const normName = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');

export function findByLogin(data: LedgerData, login: string): User | undefined {
	const l = login.trim().toLowerCase();
	if (!l) return undefined;
	return data.users.find((u) => u.handle.toLowerCase() === l) ?? (l.includes('@') ? data.users.find((u) => u.email && u.email.toLowerCase() === l) : undefined);
}

export interface AccountFields {
	username: string;
	name: string;
	email: string;
}

/** Field errors for account details; `self` is the account being edited (its own values are not "taken"). */
export function accountProblems(data: LedgerData, f: AccountFields, self?: string): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!USERNAME_RE.test(f.username)) errors.username = 'Use 3–32 lowercase letters, numbers, dots, dashes or underscores, starting with a letter or number.';
	else if (data.users.some((u) => u.id !== self && u.handle.toLowerCase() === f.username)) errors.username = 'That username is taken.';
	if (!f.name) errors.name = 'Enter a display name.';
	else if (f.name.length > 80) errors.name = 'Use at most 80 characters.';
	if (!f.email) errors.email = 'Enter an email address.';
	else if (f.email.length > 254 || !EMAIL_RE.test(f.email)) errors.email = "That doesn't look like an email address.";
	else if (data.users.some((u) => u.id !== self && u.email?.toLowerCase() === f.email)) errors.email = 'Another account uses that email address.';
	return errors;
}

// ---------- the Campaign Owner ----------

export const hasPassword = (data: LedgerData, userId: string) => (data.credentials ?? []).some((c) => c.userId === userId);

/** The installation's Campaign Owner (there is at most one), or null before setup. */
export const ownerOf = (data: LedgerData): User | null => data.users.find((u) => systemRoleOf(u) === 'campaign_owner') ?? null;

/**
 * Setup has been done once the Campaign Owner has a password. A game master
 * profile carried over from before accounts existed has none, so it doesn't
 * count: setup takes it over (see setupClaim).
 */
export const ownerExists = (data: LedgerData) => data.users.some((u) => systemRoleOf(u) === 'campaign_owner' && hasPassword(data, u.id));
/** @deprecated the old name: setup is done once the Campaign Owner exists */
export const gameMasterExists = ownerExists;

/** The pre-accounts game master profile that setup takes over, if any. */
export function setupClaim(data: LedgerData): User | null {
	const c = primaryCampaign(data);
	const gmIds = new Set(c?.members.filter((m) => m.role === 'gm').map((m) => m.userId) ?? []);
	const candidates = data.users.filter((u) => ['campaign_owner', 'game_master'].includes(systemRoleOf(u)) && statusOf(u) === 'pending' && !hasPassword(data, u.id));
	return candidates.find((u) => systemRoleOf(u) === 'campaign_owner') ?? candidates.find((u) => gmIds.has(u.id)) ?? candidates[0] ?? null;
}

/** Why the account can't be suspended, disabled, deleted or given another role, or null. */
export const protectedAccount = (u: User) => (systemRoleOf(u) === 'campaign_owner' ? "The Campaign Owner can't be suspended, disabled, deleted or given another role." : null);

// ---------- membership ----------

/**
 * Give the account the campaign role that matches its system role in the
 * deployment's campaign (Game Master and Assistant Game Master = gm, player = player), and keep an
 * explicit world role from outranking it.
 */
export function syncMembership(data: LedgerData, user: User, opts: { worldOwner?: boolean } = {}) {
	const campaign = primaryCampaign(data);
	if (!campaign) return;
	const role = campaignRoleFor(systemRoleOf(user));
	const m = campaign.members.find((x) => x.userId === user.id);
	if (m) m.role = role;
	else campaign.members.push({ userId: user.id, role });
	const world = data.worlds.find((w) => w.id === campaign.worldId);
	if (!world) return;
	const wm = world.members.find((x) => x.userId === user.id);
	if (role === 'player') {
		if (wm && wm.role !== 'member') world.members = world.members.filter((x) => x.userId !== user.id);
	} else if (!runsCampaign(systemRoleOf(user))) {
		// an Assistant Game Master never owns the world
		if (wm?.role === 'owner') wm.role = 'gm';
	} else if (opts.worldOwner) {
		if (wm) wm.role = 'owner';
		else world.members.push({ userId: user.id, role: 'owner' });
	}
}

/** Remove an account and everything that only belongs to it. Authored content keeps its (now unknown) author id. */
export function removeAccount(data: LedgerData, userId: string) {
	data.users = data.users.filter((u) => u.id !== userId);
	for (const c of data.campaigns) c.members = c.members.filter((m) => m.userId !== userId);
	for (const w of data.worlds) w.members = w.members.filter((m) => m.userId !== userId);
	data.bookmarks = data.bookmarks.filter((b) => b.userId !== userId);
	data.credentials = data.credentials.filter((c) => c.userId !== userId);
	data.invitations = data.invitations.filter((i) => i.userId !== userId);
	data.sessions = data.sessions.filter((s) => s.userId !== userId);
	data.mfa = (data.mfa ?? []).filter((m) => m.userId !== userId);
	data.authThrottles = (data.authThrottles ?? []).filter((t) => t.key !== `acct:${userId}`);
}

// ---------- audit log ----------

/** at most this many events are kept, whatever the retention setting */
export const AUDIT_KEEP = 20_000;

export function audit(data: LedgerData, e: { actor: User | null; action: string; target?: User | string | null; targetName?: string; detail?: string; ip?: string | null }) {
	ensureAuthTables(data);
	const target = typeof e.target === 'string' ? data.users.find((u) => u.id === e.target) : e.target;
	const targetId = typeof e.target === 'string' ? e.target : (e.target?.id ?? null);
	// who did it and in what role, as they were at that moment
	const row: AuditEvent = {
		id: newId('a'),
		at: new Date().toISOString(),
		actorId: e.actor?.id ?? null,
		actorName: e.actor ? displayName(e.actor) : null,
		actorRole: e.actor ? systemRoleOf(e.actor) : null,
		action: e.action,
		targetId,
		targetName: target ? displayName(target) : (e.targetName ?? null),
		detail: e.detail ?? '',
		ip: e.ip ?? null
	};
	data.auditLog.push(row);
	changed('auditLog', row);
	if (data.auditLog.length > AUDIT_KEEP) data.auditLog.splice(0, data.auditLog.length - AUDIT_KEEP);
	// retention (Campaign Settings → User Management → Security): events are in time order
	const cutoff = new Date(Date.now() - securityPolicy(data).auditRetentionDays * 86_400_000).toISOString();
	if (data.auditLog[0] && data.auditLog[0].at < cutoff) {
		const keepFrom = data.auditLog.findIndex((a) => a.at >= cutoff);
		data.auditLog.splice(0, keepFrom < 0 ? data.auditLog.length : keepFrom);
	}
}
