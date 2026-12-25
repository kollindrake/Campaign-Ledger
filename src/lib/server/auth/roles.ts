import { ALL_MASK, bit, DIRECTORY_MASK, EVERYONE_ID, maskOf, permissionLabel, permissionsIn, type Permission } from '#lib/permissions';
import type { AccountType, Directory, DirectoryOverride, LedgerData, MemberRole, User } from '#lib/types';

// Roles, rank and directory overrides (data version 19). This file is the
// whole rule; everything else asks it.
//
//   server grants     @everyone ∪ every assigned role. Roles only add.
//   directory         server grants
//                       − @everyone denies          + @everyone allows
//                       − all role denies combined  + all role allows combined
//                       − member denies             + member allows
//                     and nothing at all without View Directory.
//   synced child      uses the override set of the nearest customized
//                     directory above it.
//   Administrator     every permission; directory overrides don't apply.
//   Master User       every permission, and no rank limits.
//   rank              the position of the member's highest role (0 with none).
//                     Managing a member or role needs a strictly higher rank.
//
// Pure functions over LedgerData: no request state (Player preview is applied
// in ../access), so the tests and the migration can use them directly.

const VIEW = bit('view_directory');
const ADMIN = bit('administrator');

// ---------- account types ----------

export const ACCOUNT_TYPES: readonly AccountType[] = ['master_user', 'operator_user', 'standard_user'];
export const isAccountType = (v: unknown): v is AccountType => typeof v === 'string' && (ACCOUNT_TYPES as readonly string[]).includes(v);

/** The type stored on the account. */
export const storedType = (u: User): AccountType => (isAccountType(u.accountType) ? u.accountType : 'standard_user');
export const isMaster = (u: User) => storedType(u) === 'master_user';

// ---------- roles ----------

export const rolesOf = (data: LedgerData): MemberRole[] => data.roles ?? [];
/** Highest first; @everyone last. */
export const sortedRoles = (data: LedgerData): MemberRole[] => [...rolesOf(data)].sort((a, b) => b.position - a.position);
export const everyoneRole = (data: LedgerData): MemberRole | undefined => rolesOf(data).find((r) => r.id === EVERYONE_ID);

/** The roles assigned to an account, highest first (@everyone is implied, not listed). */
export function assignedRoles(data: LedgerData, user: User): MemberRole[] {
	const ids = new Set(user.roleIds ?? []);
	return ids.size ? sortedRoles(data).filter((r) => r.id !== EVERYONE_ID && ids.has(r.id)) : [];
}

/** Combined server-wide grants. */
export function serverMask(data: LedgerData, user: User): number {
	if (isMaster(user) || storedType(user) === 'operator_user') return ALL_MASK;
	let m = maskOf(everyoneRole(data)?.permissions);
	for (const r of assignedRoles(data, user)) m |= maskOf(r.permissions);
	return m & ADMIN ? ALL_MASK : m;
}

export const isAdministrator = (data: LedgerData, user: User) => (serverMask(data, user) & ADMIN) !== 0;

/** Master User, Operator User (Administrator from the account type or a role) or Standard User, as it is right now. */
export const accountType = (data: LedgerData, user: User): AccountType => (isMaster(user) ? 'master_user' : isAdministrator(data, user) ? 'operator_user' : 'standard_user');

/** Position of the highest assigned role. The Master User outranks every position. */
export const rankOf = (data: LedgerData, user: User): number => (isMaster(user) ? Infinity : (assignedRoles(data, user)[0]?.position ?? 0));

/** May `actor` manage `target`? Strictly higher rank, never yourself, never the Master User. */
export const outranks = (data: LedgerData, actor: User, target: User) => actor.id !== target.id && !isMaster(target) && rankOf(data, actor) > rankOf(data, target);

/** The colour of the highest role with one, and the highest hoisted role. */
export function appearanceOf(data: LedgerData, user: User): { color: string | null; hoist: MemberRole | null } {
	const roles = assignedRoles(data, user);
	return { color: roles.find((r) => r.color)?.color ?? null, hoist: roles.find((r) => r.hoist) ?? null };
}

// ---------- directories ----------

/** The directory whose override set applies: itself when customized, else the nearest customized one above (or the top one). */
export function overrideSource(dir: Directory, byId: Map<string, Directory>): Directory {
	let d = dir;
	for (let n = 0; n < 64 && d.parentId && d.permissions?.synced !== false; n++) {
		const up = byId.get(d.parentId);
		if (!up) break;
		d = up;
	}
	return d;
}

export const directoriesById = (data: LedgerData) => new Map((data.directories ?? []).map((d) => [d.id, d]));

/** The overrides in force for a directory (its own, or the ones it is synced with). */
export const effectiveOverrides = (dir: Directory, byId: Map<string, Directory>): DirectoryOverride[] => overrideSource(dir, byId).permissions?.overrides ?? [];

/** Steps 2 to 5: apply one override set to a member's server grants. Administrators are handled by the caller. */
export function applyOverrides(server: number, overrides: readonly DirectoryOverride[], member: { userId: string | null; roleIds: ReadonlySet<string> }): number {
	let m = server & DIRECTORY_MASK;
	const everyone = overrides.find((o) => o.type === 'role' && o.id === EVERYONE_ID);
	if (everyone) m = (m & ~maskOf(everyone.deny)) | maskOf(everyone.allow);
	let deny = 0;
	let allow = 0;
	for (const o of overrides)
		if (o.type === 'role' && o.id !== EVERYONE_ID && member.roleIds.has(o.id)) {
			deny |= maskOf(o.deny);
			allow |= maskOf(o.allow);
		}
	m = (m & ~deny) | allow;
	const own = member.userId ? overrides.find((o) => o.type === 'member' && o.id === member.userId) : undefined;
	if (own) m = (m & ~maskOf(own.deny)) | maskOf(own.allow);
	m &= DIRECTORY_MASK;
	return m & VIEW ? m : 0;
}

/** What a member with only this role (and @everyone) gets from an override set. */
export function roleMask(data: LedgerData, role: MemberRole, overrides: readonly DirectoryOverride[]): number {
	const server = maskOf(everyoneRole(data)?.permissions) | maskOf(role.permissions);
	if (server & ADMIN) return DIRECTORY_MASK;
	return applyOverrides(server, overrides, { userId: null, roleIds: new Set(role.id === EVERYONE_ID ? [] : [role.id]) });
}

/** What a member may do in one directory (null: entries that are in no directory, which use the server grants). */
export function directoryMask(data: LedgerData, user: User, directoryId: string | null, byId = directoriesById(data)): number {
	const server = serverMask(data, user);
	if (server & ADMIN) return DIRECTORY_MASK;
	const dir = directoryId ? byId.get(directoryId) : undefined;
	return applyOverrides(server, dir ? effectiveOverrides(dir, byId) : [], { userId: user.id, roleIds: assignedIds(data, user) });
}

const assignedIds = (data: LedgerData, user: User) => new Set(assignedRoles(data, user).map((r) => r.id));

// ---------- who may change what ----------
// Each check returns why not, or null. The callers run them inside the same
// mutate as the write, so nothing can change in between.

const holds = (data: LedgerData, actor: User, p: Permission) => (serverMask(data, actor) & bit(p)) !== 0;
const names = (mask: number) => permissionsIn(mask).map(permissionLabel).join(', ');

/** Why `actor` may not manage this account (its details, status, sign-in or roles), or null. */
export function accountBlocked(data: LedgerData, actor: User, target: User): string | null {
	if (actor.id === target.id) return 'Manage your own account from Your account.';
	if (isMaster(target)) return 'The Master User can’t be changed here.';
	if (!outranks(data, actor, target)) return `${target.name || target.handle} has a role equal to or above your highest role, so you can’t manage them.`;
	return null;
}

/**
 * Why `actor` may not hand out a sign-in link for this account or reset its
 * two-factor. Whoever holds such a link could sign in as the target, so on
 * top of the rank rule the target may not have any permission, anywhere, that
 * the actor lacks.
 */
export function signInBlocked(data: LedgerData, actor: User, target: User): string | null {
	const blocked = accountBlocked(data, actor, target);
	if (blocked || isAdministrator(data, actor)) return blocked;
	const byId = directoriesById(data);
	const more =
		serverMask(data, target) & ~serverMask(data, actor) ||
		(data.directories ?? []).some((d) => (!d.parentId || d.permissions?.synced === false) && directoryMask(data, target, d.id, byId) & ~directoryMask(data, actor, d.id, byId));
	return more ? `${target.name || target.handle} has permissions you don’t, so you can’t create sign-in links for them. Ask the Master User or an Operator User.` : null;
}

/** Why `actor` may not edit, move, delete or assign a role, or null. */
export function roleBlocked(data: LedgerData, actor: User, role: MemberRole): string | null {
	if (!holds(data, actor, 'manage_roles')) return 'You need Manage Roles.';
	if (role.position >= rankOf(data, actor)) return `“${role.name}” isn’t below your highest role.`;
	return null;
}

/** Bits of `mask` the actor doesn't hold server-wide, as an error, or null. */
export function cantGrant(data: LedgerData, actor: User, mask: number): string | null {
	const missing = mask & ~serverMask(data, actor);
	return missing ? `You can’t change permissions you don’t have: ${names(missing)}.` : null;
}

/**
 * Every directory override bit of this role must be one the actor holds in
 * that directory. Assigning a role hands out its allows; taking it away (or
 * deleting it) lifts its denies.
 */
function overrideBitsHeld(data: LedgerData, actor: User, roleId: string, side: 'allow' | 'deny'): string | null {
	if (isAdministrator(data, actor)) return null;
	const byId = directoriesById(data);
	for (const d of data.directories ?? []) {
		if (d.parentId && d.permissions?.synced !== false) continue;
		const o = d.permissions?.overrides.find((x) => x.type === 'role' && x.id === roleId);
		const missing = o ? maskOf(o[side]) & ~directoryMask(data, actor, d.id, byId) : 0;
		if (missing) return `That role ${side === 'allow' ? 'grants' : 'restricts'} something in a directory where you don’t have that permission yourself.`;
	}
	return null;
}

export const NAME_MAX = 40;
const HEX = /^#[0-9a-f]{6}$/;

export interface RoleInput {
	name: string;
	permissions: Permission[];
	color: string | null;
	hoist: boolean;
	/** the "make members Operator Users" box, needed when Administrator is switched on */
	confirmAdministrator: boolean;
}

type Result<T> = T | { error: string };

function inputProblem(data: LedgerData, input: RoleInput, self?: string): string | null {
	const name = input.name.trim();
	if (!name) return 'Give the role a name.';
	if (name.length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`;
	if (/^@?everyone$/i.test(name)) return '@everyone is built in. Pick another name.';
	if (rolesOf(data).some((r) => r.id !== self && r.name.toLowerCase() === name.toLowerCase())) return 'Another role has that name.';
	if (input.color && !HEX.test(input.color)) return 'Pick a colour like #65be47.';
	return null;
}

const NEEDS_CONFIRM = 'Administrator makes every member with this role an Operator User. Tick the confirmation to go ahead.';

export function createRole(data: LedgerData, actor: User, input: RoleInput, id: string): Result<{ role: MemberRole }> {
	if (!holds(data, actor, 'manage_roles')) return { error: 'You need Manage Roles.' };
	// a new role goes in at position 1, which must be below the actor's own
	if (rankOf(data, actor) < 1) return { error: 'You need a role of your own before you can make one below it.' };
	const bad = inputProblem(data, input) ?? cantGrant(data, actor, maskOf(input.permissions));
	if (bad) return { error: bad };
	if (input.permissions.includes('administrator') && !input.confirmAdministrator) return { error: NEEDS_CONFIRM };
	const now = new Date().toISOString();
	for (const r of rolesOf(data)) if (r.position >= 1) r.position++;
	const role: MemberRole = { id, name: input.name.trim(), permissions: permissionsIn(maskOf(input.permissions)), position: 1, color: input.color, hoist: input.hoist, createdAt: now, updatedAt: now };
	data.roles.push(role);
	return { role };
}

export function updateRole(data: LedgerData, actor: User, id: string, input: RoleInput): Result<{ role: MemberRole; changes: string[] }> {
	const role = rolesOf(data).find((r) => r.id === id);
	if (!role) return { error: 'That role no longer exists.' };
	const everyone = id === EVERYONE_ID;
	const next = maskOf(input.permissions);
	const before = maskOf(role.permissions);
	const bad = roleBlocked(data, actor, role) ?? (everyone ? null : inputProblem(data, input, id)) ?? cantGrant(data, actor, next ^ before);
	if (bad) return { error: bad };
	const added = next & ~before;
	if (added & ADMIN) {
		if (everyone) return { error: 'Administrator can’t be given to @everyone.' };
		if (!input.confirmAdministrator) return { error: NEEDS_CONFIRM };
	}
	const changes: string[] = [];
	if (!everyone) {
		if (role.name !== input.name.trim()) changes.push(`name ${role.name} → ${input.name.trim()}`);
		if ((role.color ?? null) !== input.color) changes.push('colour');
		if (role.hoist !== input.hoist) changes.push(input.hoist ? 'shown separately' : 'not shown separately');
		Object.assign(role, { name: input.name.trim(), color: input.color, hoist: input.hoist });
	}
	if (added) changes.push(`granted ${names(added)}`);
	if (before & ~next) changes.push(`removed ${names(before & ~next)}`);
	if (changes.length) Object.assign(role, { permissions: permissionsIn(next), updatedAt: new Date().toISOString() });
	return { role, changes };
}

/** Move a role to a position (1 = just above @everyone). Both the old and the new place must be below the actor's highest role. */
export function moveRole(data: LedgerData, actor: User, id: string, to: number): Result<{ role: MemberRole; from: number }> {
	const role = rolesOf(data).find((r) => r.id === id);
	if (!role || id === EVERYONE_ID) return { error: 'That role can’t be moved.' };
	const bad = roleBlocked(data, actor, role);
	if (bad) return { error: bad };
	const list = sortedRoles(data).filter((r) => r.id !== EVERYONE_ID).reverse();
	if (!Number.isInteger(to) || to < 1 || to > list.length) return { error: 'That isn’t a place in the role list.' };
	if (to >= rankOf(data, actor)) return { error: 'You can’t move a role up to or above your highest role.' };
	const from = role.position;
	list.splice(list.indexOf(role), 1);
	list.splice(to - 1, 0, role);
	list.forEach((r, i) => (r.position = i + 1));
	return { role, from };
}

export function deleteRole(data: LedgerData, actor: User, id: string): Result<{ role: MemberRole; members: number }> {
	const role = rolesOf(data).find((r) => r.id === id);
	if (!role) return { error: 'That role no longer exists.' };
	if (id === EVERYONE_ID) return { error: '@everyone can’t be deleted.' };
	const bad = roleBlocked(data, actor, role) ?? overrideBitsHeld(data, actor, id, 'deny');
	if (bad) return { error: bad };
	let members = 0;
	for (const u of data.users)
		if (u.roleIds?.includes(id)) {
			u.roleIds = u.roleIds.filter((r) => r !== id);
			members++;
		}
	for (const d of data.directories ?? [])
		if (d.permissions?.overrides.some((o) => o.type === 'role' && o.id === id)) d.permissions = { ...d.permissions, overrides: d.permissions.overrides.filter((o) => !(o.type === 'role' && o.id === id)) };
	data.roles = rolesOf(data).filter((r) => r.id !== id);
	renumber(data);
	return { role, members };
}

/** Positions are 0 for @everyone, then 1, 2, 3… without gaps. */
export function renumber(data: LedgerData) {
	sortedRoles(data)
		.filter((r) => r.id !== EVERYONE_ID)
		.reverse()
		.forEach((r, i) => (r.position = i + 1));
}

/** Set the roles of a member. Only the difference is checked, so roles out of the actor's reach stay as they are. */
export function setMemberRoles(data: LedgerData, actor: User, target: User, ids: string[]): Result<{ added: MemberRole[]; removed: MemberRole[] }> {
	const self = actor.id === target.id;
	// the Master User has no rank limits, so may also wear roles (for a colour or a group)
	const blocked = self && isMaster(actor) ? null : self ? 'You can’t change your own roles.' : accountBlocked(data, actor, target);
	if (blocked) return { error: blocked };
	const next = new Set(ids);
	const now = new Set(assignedIds(data, target));
	const added: MemberRole[] = [];
	const removed: MemberRole[] = [];
	for (const id of next) {
		if (now.has(id)) continue;
		const r = rolesOf(data).find((x) => x.id === id);
		if (!r || id === EVERYONE_ID) return { error: 'That role no longer exists.' };
		added.push(r);
	}
	for (const r of assignedRoles(data, target)) if (!next.has(r.id)) removed.push(r);
	if (!added.length && !removed.length) return { added, removed };
	for (const r of [...added, ...removed]) {
		const bad = roleBlocked(data, actor, r);
		if (bad) return { error: bad };
	}
	for (const r of added) {
		const missing = maskOf(r.permissions) & ~serverMask(data, actor);
		if (missing) return { error: `“${r.name}” includes permissions you don’t have: ${names(missing)}.` };
		const bad = overrideBitsHeld(data, actor, r.id, 'allow');
		if (bad) return { error: bad };
	}
	for (const r of removed) {
		const bad = overrideBitsHeld(data, actor, r.id, 'deny');
		if (bad) return { error: bad };
	}
	target.roleIds = sortedRoles(data)
		.filter((r) => r.id !== EVERYONE_ID && next.has(r.id))
		.map((r) => r.id);
	return { added, removed };
}

/** Why `actor` may not give an account this type, or null. Only administrators make or unmake Operator Users; nobody makes a second Master User. */
export function typeBlocked(data: LedgerData, actor: User, from: AccountType, to: AccountType): string | null {
	if (from === to) return null;
	if (from === 'master_user' || to === 'master_user') return 'There is one Master User, made at setup. The type can’t be given or taken away here.';
	if (!isAdministrator(data, actor)) return 'Only the Master User and Operator Users can change an account’s type.';
	return null;
}

// ---------- changing directory overrides ----------

const pairKey = (o: Pick<DirectoryOverride, 'type' | 'id'>) => `${o.type}:${o.id}`;
export const cloneOverrides = (list: readonly DirectoryOverride[]): DirectoryOverride[] => list.map((o) => ({ type: o.type, id: o.id, allow: [...o.allow], deny: [...o.deny] }));

/**
 * Why `actor` may not turn one override set into another for this directory,
 * or null. Needs Manage Roles and the directory itself; every permission that
 * changes must be one the actor holds there; and each role or member touched
 * must rank below the actor. With `whole` (syncing or moving a directory, where
 * the set is replaced rather than edited), a role the actor doesn't outrank
 * may differ as long as what it gets there stays the same.
 */
export function overridesBlocked(data: LedgerData, actor: User, directoryId: string, from: readonly DirectoryOverride[], to: readonly DirectoryOverride[], whole = false): string | null {
	const held = directoryMask(data, actor, directoryId);
	if (!(held & VIEW)) return 'That directory no longer exists.';
	if (!holds(data, actor, 'manage_roles')) return 'You need Manage Roles to change directory permissions.';
	const a = new Map(from.map((o) => [pairKey(o), o]));
	const b = new Map(to.map((o) => [pairKey(o), o]));
	for (const k of new Set([...a.keys(), ...b.keys()])) {
		const x = a.get(k);
		const y = b.get(k);
		const touched = (maskOf(x?.allow) ^ maskOf(y?.allow)) | (maskOf(x?.deny) ^ maskOf(y?.deny));
		if (!touched) continue;
		const missing = touched & ~held;
		if (missing) return `You can’t change permissions you don’t have in this directory: ${names(missing)}.`;
		const { type, id } = (x ?? y)!;
		if (type === 'role') {
			const r = rolesOf(data).find((q) => q.id === id);
			// a leftover override for something deleted may be cleared
			if (!r) {
				if (y) return 'That role no longer exists.';
				continue;
			}
			const bad = roleBlocked(data, actor, r);
			if (bad && !(whole && roleMask(data, r, from) === roleMask(data, r, to))) return bad;
		} else {
			const u = data.users.find((q) => q.id === id);
			if (!u) {
				if (y) return 'That member no longer exists.';
				continue;
			}
			if (u.id === actor.id && !isMaster(actor)) return 'You can’t change your own directory permissions.';
			if (u.id !== actor.id && !outranks(data, actor, u)) return `${u.name || u.handle} isn’t ranked below you.`;
		}
	}
	return null;
}

/** Set one role's or member's Allow / Deny lists on a directory. Inherit is neither. */
export function setOverride(data: LedgerData, actor: User, directoryId: string, target: Pick<DirectoryOverride, 'type' | 'id'>, allow: Permission[], deny: Permission[]): Result<{ directory: Directory }> {
	const dir = (data.directories ?? []).find((d) => d.id === directoryId);
	if (!dir) return { error: 'That directory no longer exists.' };
	if (dir.parentId && dir.permissions?.synced !== false) return { error: 'This directory is synced with its parent. Customize it first.' };
	const a = maskOf(allow) & DIRECTORY_MASK;
	const d = maskOf(deny) & DIRECTORY_MASK;
	if (a & d) return { error: 'A permission can be allowed or denied, not both.' };
	const now = dir.permissions?.overrides ?? [];
	const next = cloneOverrides(now).filter((o) => pairKey(o) !== pairKey(target));
	if (a | d) next.push({ type: target.type, id: target.id, allow: permissionsIn(a), deny: permissionsIn(d) });
	const bad = overridesBlocked(data, actor, directoryId, now, next);
	if (bad) return { error: bad };
	dir.permissions = { synced: false, overrides: next };
	return { directory: dir };
}

/** Give a synced directory its own copy of the overrides it has been following. Nobody's access changes. */
export function customizeDirectory(data: LedgerData, actor: User, directoryId: string): Result<{ directory: Directory }> {
	const byId = directoriesById(data);
	const dir = byId.get(directoryId);
	if (!dir) return { error: 'That directory no longer exists.' };
	const current = effectiveOverrides(dir, byId);
	const bad = overridesBlocked(data, actor, directoryId, current, current);
	if (bad) return { error: bad };
	dir.permissions = { synced: false, overrides: cloneOverrides(current) };
	return { directory: dir };
}

/** Drop a directory's own overrides and follow its parent again. */
export function resyncDirectory(data: LedgerData, actor: User, directoryId: string): Result<{ directory: Directory }> {
	const byId = directoriesById(data);
	const dir = byId.get(directoryId);
	const parent = dir?.parentId ? byId.get(dir.parentId) : undefined;
	if (!dir) return { error: 'That directory no longer exists.' };
	if (!parent) return { error: 'A top-level directory has no parent to sync with.' };
	const bad = overridesBlocked(data, actor, directoryId, effectiveOverrides(dir, byId), effectiveOverrides(parent, byId), true);
	if (bad) return { error: bad };
	dir.permissions = { synced: true, overrides: [] };
	return { directory: dir };
}

/**
 * Before a directory moves: what its permissions become. A synced one keeps
 * following (its new parent) when the actor could have made that change
 * by hand; otherwise it keeps exactly the permissions it had, as its own.
 */
export function permissionsAfterMove(data: LedgerData, actor: User, dir: Directory, parentId: string | null): Directory['permissions'] {
	const own = dir.permissions ?? { synced: !!dir.parentId, overrides: [] };
	if (dir.parentId === parentId) return own;
	// a top-level directory with no overrides of its own is as good as synced: inside a parent it follows that parent
	const follows = dir.parentId ? own.synced : !own.overrides.length;
	if (!follows) return { ...own, synced: false };
	const byId = directoriesById(data);
	const now = effectiveOverrides(dir, byId);
	const parent = parentId ? byId.get(parentId) : undefined;
	if (parent && !overridesBlocked(data, actor, dir.id, now, effectiveOverrides(parent, byId), true)) return { synced: true, overrides: [] };
	return { synced: false, overrides: cloneOverrides(now) };
}
