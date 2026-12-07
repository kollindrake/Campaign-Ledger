import type { AccountStatus, Campaign, SystemRole, User } from '#lib/types';

// Permission model.
//
// Three layers, checked on the server for every request:
//
// 1. Account: the session must belong to an account whose status is
//    'active' (see ./sessions). Pending and disabled accounts can't sign in,
//    and disabling an account deletes its sessions.
// 2. System role (User.systemRole) -> capabilities. Routes and actions ask
//    for a capability (can(user, 'users.manage')), never for a role name, so
//    a new role or a finer split is one row in SYSTEM_CAPABILITIES.
// 3. Campaign role (Campaign.members[].role, 'gm' | 'player') through
//    #lib/server/access (roleIn, canView): what the account may read and
//    change inside the campaign. Game Masters and Assistant Game Masters are
//    'gm' there (they write content and see GM-only material); players are
//    'player'. syncMembership in ./accounts keeps it in step with layer 2.
//
// Campaign Owner         every capability, security settings included; one per
//                        installation, made by setup, can't be demoted, suspended,
//                        disabled or deleted.
// Game Master            everything else.
// Assistant Game Master  campaign content only: entries, directories, kits,
//                        templates, relationship types, GM-only material.
//                        No configuration, integrations or accounts.
// Player                 what is shared with players, their own character.
//
// Room to grow without a rewrite: explicit grants (subject, resource kind,
// resource id, permission) for character assignments, directory and page
// permissions, consulted by canView / restrictedForPlayers next to the role
// rule. "Access to Game Master content according to assigned permissions"
// for Assistant Game Masters narrows there; today it is all GM content.

export type Capability =
	/** create, edit, invite, disable and delete accounts; assign roles */
	| 'users.manage'
	/** read the audit log */
	| 'audit.read'
	/** dashboard settings, theme, homepage, Foundry, integrations and webhooks */
	| 'system.configure'
	/** create and change campaign content (entries, directories, kits, templates, relationship types) */
	| 'content.manage'
	/** sign-in rules for everyone: Campaign Settings → User Management → Security */
	| 'security.manage';

export const ROLES: readonly SystemRole[] = ['campaign_owner', 'game_master', 'assistant_game_master', 'player'];
/** roles a Game Master can give someone in User Management: never Campaign Owner, which only setup creates */
export const ASSIGNABLE_ROLES: readonly SystemRole[] = ['game_master', 'assistant_game_master', 'player'];

const SYSTEM_CAPABILITIES: Record<SystemRole, readonly Capability[]> = {
	campaign_owner: ['users.manage', 'audit.read', 'system.configure', 'content.manage', 'security.manage'],
	game_master: ['users.manage', 'audit.read', 'system.configure', 'content.manage'],
	assistant_game_master: ['content.manage'],
	player: []
};

/** What a role may do (Campaign Settings → User Management → Permissions shows this). */
export const capabilitiesOf = (role: SystemRole): readonly Capability[] => SYSTEM_CAPABILITIES[role];

export const CAPABILITY_LABEL: Record<Capability, { label: string; detail: string }> = {
	'content.manage': { label: 'Campaign content', detail: 'Write and organise entries, directories, page templates, property kits and relationship types, GM-only material included.' },
	'system.configure': { label: 'Campaign configuration', detail: 'Campaign details, dashboard, theme, homepage, navigation, Foundry VTT, players and webhooks.' },
	'users.manage': { label: 'User management', detail: 'Create, invite, edit, disable and delete accounts, and assign roles.' },
	'audit.read': { label: 'Audit log', detail: 'Read who changed accounts and sign-in settings, and when.' },
	'security.manage': { label: 'Security settings', detail: 'Two-factor rules by role, session limits, link lifetimes and audit retention. Manage Game Master accounts.' }
};

export const ROLE_LABEL: Record<SystemRole, string> = { campaign_owner: 'Campaign Owner', game_master: 'Game Master', assistant_game_master: 'Assistant Game Master', player: 'Player' };
export const ROLE_SHORT: Record<SystemRole, string> = { campaign_owner: 'Owner', game_master: 'GM', assistant_game_master: 'AGM', player: 'Player' };
export const STATUS_LABEL: Record<AccountStatus, string> = { pending: 'Pending', active: 'Active', suspended: 'Suspended', disabled: 'Disabled' };

/** Higher outranks lower. An account manages, and hands out, only roles below its own. */
export const ROLE_RANK: Record<SystemRole, number> = { campaign_owner: 3, game_master: 2, assistant_game_master: 1, player: 0 };

/**
 * May `actor` manage `target` (edit, suspend, disable, delete, reset password
 * or two-factor, require two-factor)? Only accounts of a lower rank: the
 * Campaign Owner manages everyone else, a Game Master manages Assistant Game
 * Masters and Players. Nobody manages the Campaign Owner, and nobody manages
 * their own account here (that's Your account).
 */
export const outranks = (actor: User, target: User) => actor.id !== target.id && ROLE_RANK[systemRoleOf(actor)] > ROLE_RANK[systemRoleOf(target)];

/** Roles `actor` may give an account: assignable roles below their own. */
export const grantableRoles = (actor: User): SystemRole[] => ASSIGNABLE_ROLES.filter((r) => ROLE_RANK[r] < ROLE_RANK[systemRoleOf(actor)]);

/** Signed-in accounts: active only. Suspended and disabled can't sign in. */
export const isBlocked = (u: User) => statusOf(u) === 'suspended' || statusOf(u) === 'disabled';

export const isRole = (v: unknown): v is SystemRole => typeof v === 'string' && (ROLES as readonly string[]).includes(v);
export const statusOf = (u: User): AccountStatus => u.status ?? 'pending';
/** Version 10 stored 'admin': it reads as Game Master until the data upgrade rewrites it. */
export const systemRoleOf = (u: User): SystemRole => ((u.systemRole as string) === 'admin' ? 'game_master' : isRole(u.systemRole) ? u.systemRole : 'player');

export function can(user: User | null | undefined, capability: Capability): boolean {
	if (!user || statusOf(user) !== 'active') return false;
	return SYSTEM_CAPABILITIES[systemRoleOf(user)].includes(capability);
}

/** The campaign role an account of this system role gets in the deployment's campaign. */
export const campaignRoleFor = (role: SystemRole): Campaign['members'][number]['role'] => (role === 'player' ? 'player' : 'gm');

/** Owners and Game Masters run the campaign (world owner or gm in it). */
export const runsCampaign = (role: SystemRole) => role === 'campaign_owner' || role === 'game_master';

/** "Kollin Drake (Game Master)": display name, else username, with the role. */
export const actorLabel = (name: string | null | undefined, role: SystemRole | null | undefined) => `${name || 'Unknown account'}${role ? ` (${ROLE_LABEL[role]})` : ''}`;
