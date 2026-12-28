// The permission catalogue, shared by the server (which decides) and the
// Accounts & Roles and Directory Manager screens (which only show it).
// See docs/accounts-and-roles.md.

export type Permission =
	| 'administrator'
	| 'manage_roles'
	| 'manage_accounts'
	| 'view_audit_log'
	| 'manage_campaign'
	| 'manage_structure'
	| 'manage_maps'
	| 'manage_rules'
	| 'import_data'
	| 'view_directory'
	| 'view_hidden'
	| 'create_entries'
	| 'edit_entries'
	| 'delete_entries'
	| 'manage_directories'
	| 'publish_entries';

export interface PermissionInfo {
	id: Permission;
	label: string;
	detail: string;
	group: 'Directories and entries' | 'Campaign' | 'Members' | 'Elevated';
	/** can be allowed or denied for one directory (Directory Manager), not only for the whole ledger */
	directory: boolean;
}

export const PERMISSIONS: readonly PermissionInfo[] = [
	{ id: 'view_directory', label: 'View Directory', detail: 'Open directories and read the entries in them that are shared with members. Without it, nothing else in a directory is available.', group: 'Directories and entries', directory: true },
	{ id: 'view_hidden', label: 'View GM-only Content', detail: 'Also read GM-only entries, GM notes, secrets and archived directories.', group: 'Directories and entries', directory: true },
	{ id: 'create_entries', label: 'Create Entries', detail: 'Write new entries, and move entries here.', group: 'Directories and entries', directory: true },
	{ id: 'edit_entries', label: 'Edit Entries', detail: 'Change entries: text, fields, pictures, relations, calendars and timelines.', group: 'Directories and entries', directory: true },
	{ id: 'delete_entries', label: 'Delete Entries', detail: 'Delete entries.', group: 'Directories and entries', directory: true },
	{ id: 'publish_entries', label: 'Publish to Public Site', detail: 'Show entries to visitors who are not signed in, or take them down again.', group: 'Directories and entries', directory: true },
	{ id: 'manage_directories', label: 'Manage Directories', detail: 'Create, rename, move, archive and delete directories.', group: 'Directories and entries', directory: true },
	{ id: 'manage_structure', label: 'Manage Templates', detail: 'Change page templates, property kits and relationship types.', group: 'Campaign', directory: false },
	{ id: 'manage_maps', label: 'Manage Maps', detail: 'Upload, edit and delete maps, pins and map categories.', group: 'Campaign', directory: false },
	{ id: 'manage_rules', label: 'Manage Rules Library', detail: 'Upload, edit and delete rulebooks.', group: 'Campaign', directory: false },
	{ id: 'import_data', label: 'Import Data', detail: 'Use Data Import, and roll imports back.', group: 'Campaign', directory: false },
	{ id: 'manage_campaign', label: 'Manage Campaign', detail: 'Change campaign details, dashboard, appearance, the public site, navigation and integrations.', group: 'Campaign', directory: false },
	{ id: 'manage_accounts', label: 'Manage Accounts', detail: 'Create, invite, edit, suspend, disable and delete accounts ranked below their own.', group: 'Members', directory: false },
	{ id: 'manage_roles', label: 'Manage Roles', detail: 'Create, edit, reorder and assign roles below their own highest role, and set directory permissions. Only permissions they hold themselves can be granted.', group: 'Members', directory: false },
	{ id: 'view_audit_log', label: 'View Audit Log', detail: 'Read who changed accounts, roles and settings, and when.', group: 'Members', directory: false },
	{ id: 'administrator', label: 'Administrator', detail: 'Every permission above, everywhere, whatever a directory denies. Members who hold it become Operator Users. They still can’t manage anyone of equal or higher rank.', group: 'Elevated', directory: false }
];

export const DIRECTORY_PERMISSIONS = PERMISSIONS.filter((p) => p.directory);

const IDS = new Set<string>(PERMISSIONS.map((p) => p.id));
export const isPermission = (v: unknown): v is Permission => typeof v === 'string' && IDS.has(v);
export const permissionLabel = (id: Permission) => PERMISSIONS.find((p) => p.id === id)!.label;

/** @everyone: every signed-in member, always at position 0. Its id never changes. */
export const EVERYONE_ID = 'everyone';

// ---------- sets as bit masks ----------

const BIT = Object.fromEntries(PERMISSIONS.map((p, i) => [p.id, 1 << i])) as Record<Permission, number>;
export const bit = (p: Permission) => BIT[p];
export const maskOf = (list: readonly Permission[] | undefined) => (list ?? []).reduce((m, p) => m | (BIT[p] ?? 0), 0);
export const permissionsIn = (mask: number): Permission[] => PERMISSIONS.filter((p) => mask & BIT[p.id]).map((p) => p.id);
export const ALL_MASK = maskOf(PERMISSIONS.map((p) => p.id));
/** What one member can be allowed or denied by name: everything but Administrator, which comes from the account type or a role. */
export const MEMBER_MASK = ALL_MASK & ~BIT.administrator;
export const DIRECTORY_MASK = maskOf(DIRECTORY_PERMISSIONS.map((p) => p.id));
export const has = (mask: number, p: Permission) => (mask & BIT[p]) !== 0;

// ---------- why a member can or can't ----------

/** The rule that settled one permission for one member (worked out in #lib/server/auth/roles). */
export interface Decision {
	allowed: boolean;
	by:
		| 'master_user'
		| 'operator_user'
		/** a role with Administrator */
		| 'administrator'
		/** what their roles grant everywhere */
		| 'role'
		/** a rule for a role in a directory */
		| 'directory-role'
		/** the member's campaign-wide override */
		| 'member'
		/** the member's override in a directory */
		| 'directory-member'
		/** can't view the directory, so nothing else counts */
		| 'no-view'
		/** nothing grants it */
		| 'none';
	/** the roles that granted or denied it */
	roles: string[];
	/** the directory the rule is set on, when it is a directory's */
	directoryId?: string;
}

const listNames = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** "granted by General", "denied by member override in Settlements"… `place` names the directory a rule is set on. */
export function reasonFor(d: Decision, place: (directoryId: string) => string = () => 'a directory'): string {
	const verb = d.allowed ? 'granted' : 'denied';
	const where = d.directoryId ? ` in ${place(d.directoryId)}` : '';
	switch (d.by) {
		case 'master_user':
			return 'they are the Master User';
		case 'operator_user':
			return 'they are an Operator User';
		case 'administrator':
			return `granted by ${listNames(d.roles)} (Administrator)`;
		case 'role':
			return `granted by ${listNames(d.roles)}`;
		case 'directory-role':
			return `${verb} ${d.allowed ? 'by' : 'for'} ${listNames(d.roles)}${where}`;
		case 'member':
			return `${verb} by member override, campaign-wide`;
		case 'directory-member':
			return `${verb} by member override${where}`;
		case 'no-view':
			return 'they can’t view this directory';
		case 'none':
			return 'no role grants it';
	}
}

/** "Can view" / "Cannot view" for View Directory, "Allowed" / "Not allowed" for the rest. */
export const resultFor = (p: Permission, allowed: boolean) => (p === 'view_directory' ? (allowed ? 'Can view' : 'Cannot view') : allowed ? 'Allowed' : 'Not allowed');
