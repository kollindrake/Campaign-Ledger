import { EVERYONE_ID, type Permission } from '#lib/permissions';
import type { AccountType, DirectoryPermissions, MemberRole, SecuritySettings, User } from '#lib/types';

// No imports from the rest of the server: the data migrations load this.

// ---------- the built-in starting roles ----------

export const GM_ROLE_ID = 'role-game-master';
export const AGM_ROLE_ID = 'role-assistant-game-master';

const CONTENT: Permission[] = ['view_directory', 'view_hidden', 'create_entries', 'edit_entries', 'delete_entries', 'manage_directories', 'manage_structure', 'manage_rules'];

export const EVERYONE_PERMISSIONS: Permission[] = ['view_directory'];
/** What a Game Master could do before roles. Deliberately not Administrator. publish_entries is new with the public site. */
export const GM_PERMISSIONS: Permission[] = [...CONTENT, 'publish_entries', 'manage_maps', 'import_data', 'manage_campaign', 'manage_accounts', 'manage_roles', 'view_audit_log'];
/** What an Assistant Game Master could always do; maps and imports depended on a switch. */
export const AGM_PERMISSIONS: Permission[] = CONTENT;

/** @everyone, Assistant Game Master and Game Master: what upgraded and new installations start with. All but @everyone can be edited or deleted. */
export function startingRoles(at: string, opts: { assistantMaps?: boolean; assistantImports?: boolean } = {}): MemberRole[] {
	const role = (id: string, name: string, position: number, permissions: Permission[], color: string | null = null, hoist = false): MemberRole => ({ id, name, position, permissions, color, hoist, createdAt: at, updatedAt: at });
	return [
		role(EVERYONE_ID, '@everyone', 0, [...EVERYONE_PERMISSIONS]),
		role(AGM_ROLE_ID, 'Assistant Game Master', 1, [...AGM_PERMISSIONS, ...((opts.assistantMaps ?? true) ? (['manage_maps'] as const) : []), ...(opts.assistantImports ? (['import_data'] as const) : [])], '#6fa5a0', true),
		role(GM_ROLE_ID, 'Game Master', 2, [...GM_PERMISSIONS], '#d4a759', true)
	];
}

// ---------- data version 19 ----------

type Raw = Record<string, unknown> & { version: number };
interface OldCampaign {
	slug: string;
	members?: { userId: string; role: string }[];
	maps?: { assistantsManage?: boolean };
	imports?: { assistantGameMasters?: boolean };
}
interface OldDirectory {
	id: string;
	parentId: string | null;
	visibility?: string;
	permissions?: DirectoryPermissions;
}

const OLD_LABEL: Record<string, string> = { campaign_owner: 'Campaign Owner', game_master: 'Game Master', assistant_game_master: 'Assistant Game Master', player: 'Player' };

/**
 * v18 -> v19: account types and roles. Accounts keep their id, password,
 * two-factor, sessions and history; only the label they hold changes.
 *
 * What an account gets follows from what it could actually do, not from its
 * old role name: the old checks needed both the system role and the campaign
 * role "gm", so both are looked at.
 *
 *   Campaign Owner                          Master User
 *   Game Master, gm in the campaign         Standard User + Game Master role
 *   Assistant GM, gm in the campaign        Standard User + Assistant Game Master role
 *   Player, gm in the campaign (old data)   Standard User + Assistant Game Master role
 *   anyone who was only a player there      Standard User, no extra role
 *
 * Nobody is made an Operator User or given Administrator.
 *
 * A GM-only directory becomes a customized one that denies View Directory to
 * @everyone and allows it to the two roles that could see it. Others follow
 * their parent. Entries keep their own GM-only setting and are not published.
 */
export function rolesUpgrade(d: Raw, at = new Date().toISOString(), env: Record<string, string | undefined> = process.env): Raw {
	const campaigns = (d.campaigns as OldCampaign[]) ?? [];
	const want = env.LEDGER_CAMPAIGN?.trim();
	const campaign = (want && campaigns.find((c) => c.slug === want)) || campaigns[0];
	const gm = new Set((campaign?.members ?? []).filter((m) => m.role === 'gm').map((m) => m.userId));

	const roles = startingRoles(at, { assistantMaps: campaign?.maps?.assistantsManage ?? true, assistantImports: campaign?.imports?.assistantGameMasters ?? false });

	const audit: Record<string, unknown>[] = [];
	const users = ((d.users as (User & { systemRole?: string })[]) ?? []).map((u, i) => {
		const { systemRole: old = 'player', ...rest } = u;
		const accountType: AccountType = old === 'campaign_owner' ? 'master_user' : 'standard_user';
		const roleIds = accountType === 'master_user' || !gm.has(u.id) ? [] : [old === 'game_master' ? GM_ROLE_ID : AGM_ROLE_ID];
		const to = accountType === 'master_user' ? 'Master User' : `Standard User${roleIds.length ? ` with the ${roleIds[0] === GM_ROLE_ID ? 'Game Master' : 'Assistant Game Master'} role` : ''}`;
		audit.push({
			id: `a-v19-${i + 1}-${u.id}`,
			at,
			actorId: null,
			actorName: null,
			actorRole: null,
			action: 'account.type-migrated',
			targetId: u.id,
			targetName: u.name?.trim() || u.handle,
			detail: `${OLD_LABEL[old] ?? 'Player'} → ${to}`,
			ip: null
		});
		return { ...rest, accountType, roleIds };
	});

	const hidden = (): DirectoryPermissions => ({
		synced: false,
		overrides: [
			{ type: 'role', id: EVERYONE_ID, allow: [], deny: ['view_directory'] },
			{ type: 'role', id: AGM_ROLE_ID, allow: ['view_directory'], deny: [] },
			{ type: 'role', id: GM_ROLE_ID, allow: ['view_directory'], deny: [] }
		]
	});
	const directories = ((d.directories as OldDirectory[]) ?? []).map(({ visibility, ...dir }) => ({
		...dir,
		permissions: visibility === 'gm' ? hidden() : { synced: !!dir.parentId, overrides: [] }
	}));

	// two-factor rules by old role: Player's becomes every Standard User's, the others move onto their role
	const securitySettings = ((d.securitySettings as (SecuritySettings & { mfa?: Record<string, string> })[]) ?? []).map((s) => {
		const old = (s.mfa ?? {}) as Record<string, string>;
		if (old.game_master === 'required') roles.find((r) => r.id === GM_ROLE_ID)!.requireMfa = true;
		if (old.assistant_game_master === 'required') roles.find((r) => r.id === AGM_ROLE_ID)!.requireMfa = true;
		return { ...s, mfa: old.player === 'required' ? { standard_user: 'required' } : {} };
	});

	// the two "assistants may…" switches are now permissions of the role
	const nextCampaigns = campaigns.map((c) => {
		const { imports: _imports, ...rest } = c;
		if (rest.maps) {
			const { assistantsManage: _a, ...maps } = rest.maps;
			rest.maps = maps;
		}
		return rest;
	});

	return { ...d, version: 19, users, roles, directories, securitySettings, campaigns: nextCampaigns, auditLog: [...((d.auditLog as unknown[]) ?? []), ...audit] };
}
