import { bit, EVERYONE_ID, type Permission } from '#lib/permissions';
import type { AccountStatus, AccountType, LedgerData, LegacyRole, User } from '#lib/types';
import { accountType, isMaster, serverMask } from './roles';
import { db } from '../store';

// Labels, and the server-wide permission check for code that has no campaign
// at hand. The rules themselves are in ./roles, and ../access applies them
// per directory and per entry. See docs/accounts-and-roles.md.

export const TYPE_LABEL: Record<AccountType, string> = { master_user: 'Master User', operator_user: 'Operator User', standard_user: 'Standard User' };
/** Names from before version 19, for the history that still carries them. */
const LEGACY_LABEL: Record<LegacyRole, string> = { campaign_owner: 'Campaign Owner', game_master: 'Game Master', assistant_game_master: 'Assistant Game Master', player: 'Player' };
export const STATUS_LABEL: Record<AccountStatus, string> = { pending: 'Pending', active: 'Active', suspended: 'Suspended', disabled: 'Disabled' };

/** Signed-in accounts: active only. Suspended and disabled can't sign in. */
export const isBlocked = (u: User) => statusOf(u) === 'suspended' || statusOf(u) === 'disabled';
export const statusOf = (u: User): AccountStatus => u.status ?? 'pending';

/** An active account holding a permission server-wide. Ignores Player preview; pages use may() from ../access. */
export function can(user: User | null | undefined, permission: Permission, data: LedgerData = db()): boolean {
	return !!user && statusOf(user) === 'active' && (serverMask(data, user) & bit(permission)) !== 0;
}

/** Security settings are an ownership control: the Master User only, never a permission. */
export const canManageSecurity = (user: User | null | undefined) => !!user && statusOf(user) === 'active' && isMaster(user);

/** What to call an account in the interface: its type, or its highest role's name when it is a Standard User with one. */
export function accountLabel(data: LedgerData, user: User): string {
	const type = accountType(data, user);
	if (type !== 'standard_user') return TYPE_LABEL[type];
	const top = (data.roles ?? []).filter((r) => r.id !== EVERYONE_ID && user.roleIds?.includes(r.id)).sort((a, b) => b.position - a.position)[0];
	return top?.name ?? TYPE_LABEL[type];
}

export const roleLabel = (role: AccountType | LegacyRole | null | undefined): string | null => (role ? (TYPE_LABEL[role as AccountType] ?? LEGACY_LABEL[role as LegacyRole] ?? null) : null);

/** "Kollin Drake (Master User)": display name, else username, with what the account was at the time. */
export const actorLabel = (name: string | null | undefined, role: AccountType | LegacyRole | null | undefined) => `${name || 'Unknown account'}${roleLabel(role) ? ` (${roleLabel(role)})` : ''}`;
