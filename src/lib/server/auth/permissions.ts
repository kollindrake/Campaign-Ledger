import type { AccountStatus, Campaign, SystemRole, User } from '#lib/types';

// Permission model.
//
// Three layers, checked on the server for every request:
//
// 1. Account: the session must belong to an account whose status is
//    'active' (see ./sessions). Pending and disabled accounts can't sign in,
//    and disabling an account deletes its sessions.
// 2. System role (User.systemRole): what the account may do to the
//    installation itself. Expressed as capabilities, so a new system role is a
//    new row in SYSTEM_CAPABILITIES rather than new checks in routes.
// 3. Campaign role (Campaign.members[].role, 'gm' | 'player'): what the
//    account may read and change inside a campaign. Every read goes through
//    #lib/server/access (canView, roleIn). A system administrator is made GM of
//    the campaign when the account is created or promoted (see
//    syncMembership in ./accounts).
//
// Room to grow without a rewrite:
// - campaign-specific roles: add values to Role and to campaign membership;
//   roleIn() stays the single source.
// - character assignments: already modelled by Foundry links / character
//   entries owned by a user; a `grants` collection keyed by
//   (subject userId, resource kind, resource id, permission) can hold explicit
//   assignments and be consulted by canView next to the role rule.
// - directory and per-entry permissions: the same grants, checked in
//   restrictedForPlayers / canView, which already walk directories and parents.
// Capabilities below are the seam for routes; they never test role strings.

export type Capability =
	/** create, edit, invite, disable and delete accounts; assign roles */
	| 'users.manage'
	/** read the administrative audit log */
	| 'audit.read'
	/** change installation-wide settings */
	| 'system.configure';

const SYSTEM_CAPABILITIES: Record<SystemRole, readonly Capability[]> = {
	admin: ['users.manage', 'audit.read', 'system.configure'],
	player: []
};

export const ROLE_LABEL: Record<SystemRole, string> = { admin: 'Administrator', player: 'Player' };
export const STATUS_LABEL: Record<AccountStatus, string> = { pending: 'Pending', active: 'Active', disabled: 'Disabled' };

export const statusOf = (u: User): AccountStatus => u.status ?? 'pending';
export const systemRoleOf = (u: User): SystemRole => u.systemRole ?? 'player';

export function can(user: User | null | undefined, capability: Capability): boolean {
	if (!user || statusOf(user) !== 'active') return false;
	return SYSTEM_CAPABILITIES[systemRoleOf(user)].includes(capability);
}

/** The campaign role an account of this system role gets in the deployment's campaign. */
export const campaignRoleFor = (role: SystemRole): Campaign['members'][number]['role'] => (role === 'admin' ? 'gm' : 'player');
