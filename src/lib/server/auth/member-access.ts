import { bit, DIRECTORY_PERMISSIONS, EVERYONE_ID, permissionLabel, PERMISSIONS, reasonFor, resultFor, type Decision, type Permission } from '#lib/permissions';
import type { Campaign, Directory, DirectoryOverride, LedgerData, MemberRole, User } from '#lib/types';
import { canViewDirectory, may } from '../access';
import { directoryPath } from '../directories';
import { folderOptions } from '../directory';
import { assignedRoles, directoriesById, explainAccess, isAdministrator, memberOverridesBlocked, overrideSource, roleMask } from './roles';

// What one member or one role can do, and why, for Accounts & Roles →
// Members and Roles. Only for viewers with Manage Roles, and only about the
// directories they can open themselves: the name of any other never leaves
// the server. The rules are in ./roles; nothing here decides anything.

export type Choice = 'allow' | 'inherit' | 'deny';

/** A directory's name for this viewer. */
export const directoryNamer = (viewer: User, campaign: Campaign, byId: Map<string, Directory>) => (id: string) => {
	const d = byId.get(id);
	return d && canViewDirectory(viewer, campaign, id) ? d.name : 'a directory you can’t open';
};

/** "Can view — granted by General", as its two halves. */
export const outcome = (p: Permission, d: Decision, place: (id: string) => string) => ({ allowed: d.allowed, result: resultFor(p, d.allowed), reason: reasonFor(d, place) });

export interface DirectoryRow {
	id: string;
	name: string;
	depth: number;
	archived: boolean;
	/** the directory whose rules it follows, or null when it has its own */
	follows: string | null;
	allowed: boolean;
	result: string;
	reason: string;
	/** what is set for exactly this member or role on this directory */
	allow: string[];
	deny: string[];
}

const labels = (list: readonly Permission[] | undefined) => (list ?? []).map(permissionLabel);

function directoryRows(data: LedgerData, viewer: User, campaign: Campaign, target: Pick<DirectoryOverride, 'type' | 'id'>, view: (d: Directory) => { allowed: boolean; result: string; reason: string }): DirectoryRow[] {
	const byId = directoriesById(data);
	const nameOf = directoryNamer(viewer, campaign, byId);
	return folderOptions(data, viewer, campaign).map((f) => {
		const d = byId.get(f.id)!;
		const source = overrideSource(d, byId);
		const own = source.id === d.id ? d.permissions?.overrides.find((o) => o.type === target.type && o.id === target.id) : undefined;
		return { id: d.id, name: d.name, depth: f.depth, archived: !!d.archivedAt, follows: source.id === d.id ? null : nameOf(source.id), ...view(d), allow: labels(own?.allow), deny: labels(own?.deny) };
	});
}

const ARCHIVED = { allowed: false, result: resultFor('view_directory', false), reason: 'it is archived, and they can’t view GM-only content in it' };
const inArchive = (data: LedgerData, d: Directory) => directoryPath(data, d.id).some((x) => !!x.archivedAt);

/** The Permissions section for one member. */
export function memberAccess(data: LedgerData, viewer: User, campaign: Campaign, user: User) {
	const byId = directoriesById(data);
	const nameOf = directoryNamer(viewer, campaign, byId);
	const everywhere = explainAccess(data, user, null, byId);
	const choice = (p: Permission): Choice => (user.permissionOverrides?.allow.includes(p) ? 'allow' : user.permissionOverrides?.deny.includes(p) ? 'deny' : 'inherit');
	return {
		id: user.id,
		name: user.name || user.handle,
		administrator: isAdministrator(data, user),
		/** why the viewer can only look, or null */
		blocked: memberOverridesBlocked(data, viewer, user),
		roles: [...assignedRoles(data, user).map((r) => ({ id: r.id, name: r.name, color: r.color })), { id: EVERYONE_ID, name: '@everyone', color: null }],
		permissions: PERMISSIONS.filter((p) => p.id !== 'administrator').map((p) => ({
			id: p.id,
			label: p.label,
			detail: p.detail,
			group: p.group,
			directory: p.directory,
			/** the viewer has it, so may change it */
			held: may(viewer, campaign, p.id),
			choice: choice(p.id),
			...outcome(p.id, everywhere.get(p.id)!, nameOf)
		})),
		directories: directoryRows(data, viewer, campaign, { type: 'member', id: user.id }, (d) => {
			const why = explainAccess(data, user, d.id, byId);
			const view = why.get('view_directory')!;
			return view.allowed && !why.get('view_hidden')!.allowed && inArchive(data, d) ? ARCHIVED : outcome('view_directory', view, nameOf);
		})
	};
}
export type MemberAccess = ReturnType<typeof memberAccess>;

/** Where members with only this role (and @everyone) can go, for the role editor. */
export function roleAccess(data: LedgerData, viewer: User, campaign: Campaign, role: MemberRole): DirectoryRow[] {
	const byId = directoriesById(data);
	const nameOf = directoryNamer(viewer, campaign, byId);
	const every = role.id === EVERYONE_ID;
	return directoryRows(data, viewer, campaign, { type: 'role', id: role.id }, (d) => {
		const source = overrideSource(d, byId);
		const set = source.permissions?.overrides ?? [];
		const mask = roleMask(data, role, set);
		if (mask & bit('view_directory') && !(mask & bit('view_hidden')) && inArchive(data, d)) return ARCHIVED;
		// the same explanation a member with this one role gets
		const as: User = { id: '', name: '', handle: '', accountType: 'standard_user', roleIds: every ? [] : [role.id] };
		return outcome('view_directory', explainAccess(data, as, d.id, byId).get('view_directory')!, nameOf);
	});
}

/** Everything a directory's Permissions panel says about one member. */
export function reasonsIn(data: LedgerData, viewer: User, campaign: Campaign, user: User, directoryId: string): Partial<Record<Permission, string>> {
	const byId = directoriesById(data);
	const nameOf = directoryNamer(viewer, campaign, byId);
	const why = explainAccess(data, user, directoryId, byId);
	return Object.fromEntries(DIRECTORY_PERMISSIONS.map((p) => [p.id, reasonFor(why.get(p.id)!, nameOf)]));
}

/** The member's campaign-wide overrides that also count in directories, as labels. */
export const campaignWide = (user: User) => ({
	allow: labels(user.permissionOverrides?.allow.filter((p) => DIRECTORY_PERMISSIONS.some((x) => x.id === p))),
	deny: labels(user.permissionOverrides?.deny.filter((p) => DIRECTORY_PERMISSIONS.some((x) => x.id === p)))
});

/** Whether anything is set for this member by name: campaign-wide, and on how many directories the viewer can open. */
export function overrideCount(data: LedgerData, viewer: User, campaign: Campaign, user: User): { campaign: number; directories: number } {
	const o = user.permissionOverrides;
	return {
		campaign: (o?.allow.length ?? 0) + (o?.deny.length ?? 0),
		directories: data.directories.filter((d) => (!d.parentId || d.permissions?.synced === false) && d.permissions?.overrides.some((x) => x.type === 'member' && x.id === user.id) && canViewDirectory(viewer, campaign, d.id)).length
	};
}
