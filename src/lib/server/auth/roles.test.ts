import { beforeEach, describe, expect, it } from 'vitest';
import { DIRECTORY_PERMISSIONS, EVERYONE_ID, permissionsIn, type Permission } from '#lib/permissions';
import type { Directory, DirectoryOverride, Entry, LedgerData, MemberRole, User } from '#lib/types';
import { canView, isPublic, may, mayEntry, PUBLIC_VIEWER } from '../access';
import { createBlank } from '../instance';
import * as store from '../store';
import { validateLedger } from '../db/validate';
import {
	accountBlocked,
	accountType,
	appearanceOf,
	createRole,
	customizeDirectory,
	deleteRole,
	directoryMask,
	isAdministrator,
	moveRole,
	outranks,
	resyncDirectory,
	roleBlocked,
	serverMask,
	setMemberRoles,
	setOverride,
	signInBlocked,
	typeBlocked,
	updateRole,
	type RoleInput
} from './roles';

// The permission rules of docs/accounts-and-roles.md: server grants, rank,
// directory overrides in order, syncing, and who may change what.

let data: LedgerData;
const now = '2026-12-01T00:00:00Z';
const role = (id: string, position: number, permissions: Permission[], over: Partial<MemberRole> = {}): MemberRole => ({ id, name: id, position, permissions, color: null, hoist: false, createdAt: now, updatedAt: now, ...over });
const member = (id: string, roleIds: string[] = [], accountType: User['accountType'] = 'standard_user'): User => ({ id, name: id, handle: id, accountType, roleIds, status: 'active' });
const dir = (id: string, parentId: string | null, overrides: DirectoryOverride[] | null = null): Directory => ({
	id,
	worldId: data.campaigns[0].worldId,
	parentId,
	name: id,
	slug: id,
	icon: 'folder',
	color: null,
	description: '',
	landing: null as never,
	showIndex: true,
	defaultKind: null,
	defaultTemplateId: null,
	sort: 'name' as never,
	order: 0,
	permissions: overrides ? { synced: false, overrides } : { synced: !!parentId, overrides: [] },
	archivedAt: null,
	createdAt: now,
	updatedAt: now,
	updatedBy: 'master'
});
const o = (type: 'role' | 'member', id: string, allow: Permission[], deny: Permission[] = []): DirectoryOverride => ({ type, id, allow, deny });
const user = (id: string) => data.users.find((u) => u.id === id)!;
const inDir = (u: string, d: string | null) => permissionsIn(directoryMask(data, user(u), d));
const input = (over: Partial<RoleInput>): RoleInput => ({ name: 'New', permissions: [], color: null, hoist: false, confirmAdministrator: false, ...over });
const error = (r: object) => ('error' in r ? (r as { error: string }).error : null);

beforeEach(() => {
	data = createBlank({ campaignName: 'Rules' });
	data.roles = [
		role(EVERYONE_ID, 0, ['view_directory'], { name: '@everyone' }),
		role('scribe', 1, ['create_entries']),
		role('editor', 2, ['edit_entries'], { color: '#6fa5a0', hoist: true }),
		role('warden', 3, ['manage_roles', 'manage_accounts', 'edit_entries'], { color: '#d4a759' }),
		role('chief', 4, ['administrator'])
	];
	data.users = [member('master', [], 'master_user'), member('plain'), member('scribe-1', ['scribe']), member('both', ['scribe', 'editor']), member('warden-1', ['warden']), member('warden-2', ['warden']), member('chief-1', ['chief']), member('operator', ['editor'], 'operator_user')];
	data.campaigns[0].members = data.users.map((u) => ({ userId: u.id, role: 'player' }));
	store.__setData(data);
});

describe('server-wide grants', () => {
	it('add up: an @everyone grant combines with a custom role grant', () => {
		expect(permissionsIn(serverMask(data, user('plain')))).toEqual(['view_directory']);
		expect(permissionsIn(serverMask(data, user('scribe-1')))).toEqual(['view_directory', 'create_entries']);
		expect(permissionsIn(serverMask(data, user('both')))).toEqual(['view_directory', 'create_entries', 'edit_entries']);
	});
	it('an account can hold any number of roles, and a role without a permission takes nothing away', () => {
		data.roles.push(role('empty', 5, []));
		user('both').roleIds!.push('empty');
		expect(permissionsIn(serverMask(data, user('both')))).toEqual(['view_directory', 'create_entries', 'edit_entries']);
	});
	it('colour and group each come from the highest role that has one', () => {
		user('both').roleIds!.push('warden');
		expect(appearanceOf(data, user('both'))).toMatchObject({ color: '#d4a759', hoist: { id: 'editor' } });
		expect(appearanceOf(data, user('plain'))).toEqual({ color: null, hoist: null });
	});
});

describe('account types', () => {
	it('a role with Administrator makes its members Operator Users, only while they have it', () => {
		expect(accountType(data, user('chief-1'))).toBe('operator_user');
		expect(isAdministrator(data, user('chief-1'))).toBe(true);
		user('chief-1').roleIds = [];
		expect(accountType(data, user('chief-1'))).toBe('standard_user');
		expect(accountType(data, user('operator'))).toBe('operator_user');
		expect(accountType(data, user('master'))).toBe('master_user');
	});
	it('only administrators change types, and nobody makes a second Master User', () => {
		expect(typeBlocked(data, user('warden-1'), 'standard_user', 'operator_user')).toMatch(/Only the Master User/);
		expect(typeBlocked(data, user('operator'), 'standard_user', 'operator_user')).toBeNull();
		expect(typeBlocked(data, user('master'), 'standard_user', 'master_user')).toMatch(/one Master User/);
		expect(typeBlocked(data, user('master'), 'master_user', 'standard_user')).toMatch(/one Master User/);
	});
});

describe('directory overrides, in order', () => {
	const only = (overrides: DirectoryOverride[]) => (data.directories = [dir('d', null, overrides)]);

	it('@everyone: denies, then allows', () => {
		only([o('role', EVERYONE_ID, ['create_entries'], ['edit_entries'])]);
		expect(inDir('plain', 'd')).toEqual(['view_directory', 'create_entries']);
		expect(inDir('both', 'd')).toEqual(['view_directory', 'create_entries']);
	});
	it('a role allow beats an @everyone deny', () => {
		only([o('role', EVERYONE_ID, [], ['view_directory']), o('role', 'scribe', ['view_directory'])]);
		expect(inDir('plain', 'd')).toEqual([]);
		expect(inDir('scribe-1', 'd')).toEqual(['view_directory', 'create_entries']);
	});
	it('a lower-ranked role’s allow beats a higher-ranked role’s deny', () => {
		only([o('role', 'editor', [], ['edit_entries']), o('role', 'scribe', ['edit_entries'])]);
		expect(inDir('both', 'd')).toContain('edit_entries');
		// with the denying role alone, the deny holds
		user('both').roleIds = ['editor'];
		expect(inDir('both', 'd')).not.toContain('edit_entries');
	});
	it('a member deny beats a role allow; a member allow beats a role deny', () => {
		only([o('role', 'editor', ['edit_entries'], ['create_entries']), o('member', 'both', ['create_entries'], ['edit_entries'])]);
		expect(inDir('both', 'd')).toEqual(['view_directory', 'create_entries']);
	});
	it('without View Directory nothing else in the directory is available', () => {
		only([o('member', 'both', ['edit_entries', 'delete_entries'], ['view_directory'])]);
		expect(inDir('both', 'd')).toEqual([]);
		expect(inDir('both', null)).toEqual(['view_directory', 'create_entries', 'edit_entries']);
	});
	it('Administrators and the Master User pass every deny', () => {
		only([o('role', EVERYONE_ID, [], DIRECTORY_PERMISSIONS.map((p) => p.id)), o('member', 'operator', [], ['view_directory']), o('member', 'chief-1', [], ['view_directory'])]);
		for (const id of ['operator', 'chief-1', 'master']) expect(inDir(id, 'd')).toHaveLength(DIRECTORY_PERMISSIONS.length);
		expect(inDir('both', 'd')).toEqual([]);
	});
});

describe('syncing', () => {
	beforeEach(() => {
		data.directories = [dir('parent', null, []), dir('child', 'parent'), dir('grandchild', 'child')];
	});
	const deny = (d: string) => setOverride(data, user('master'), d, { type: 'role', id: EVERYONE_ID }, [], ['view_directory']);

	it('a synced child follows its parent’s edits, at any depth', () => {
		expect(error(deny('parent'))).toBeNull();
		for (const d of ['parent', 'child', 'grandchild']) expect(inDir('plain', d)).toEqual([]);
	});
	it('a customized child starts from its parent’s set, then keeps its own', () => {
		deny('parent');
		expect(error(customizeDirectory(data, user('master'), 'child'))).toBeNull();
		expect(inDir('plain', 'child')).toEqual([]);
		expect(error(setOverride(data, user('master'), 'parent', { type: 'role', id: EVERYONE_ID }, [], []))).toBeNull();
		expect(inDir('plain', 'parent')).toEqual(['view_directory']);
		expect(inDir('plain', 'child')).toEqual([]);
		// what is synced with the customized child follows that child
		expect(inDir('plain', 'grandchild')).toEqual([]);
		expect(error(resyncDirectory(data, user('master'), 'child'))).toBeNull();
		expect(inDir('plain', 'child')).toEqual(['view_directory']);
	});
	it('a synced child can’t be edited until it is customized, and a top-level directory has nothing to sync with', () => {
		expect(error(deny('child'))).toMatch(/synced/);
		expect(error(resyncDirectory(data, user('master'), 'parent'))).toMatch(/no parent/);
	});
	it('permissions can’t be allowed and denied at once', () => {
		expect(error(setOverride(data, user('master'), 'parent', { type: 'role', id: 'scribe' }, ['view_directory'], ['view_directory']))).toMatch(/not both/);
	});
});

describe('rank', () => {
	it('an Operator passes a directory deny but can’t manage an equal or higher member', () => {
		data.directories = [dir('d', null, [o('role', 'editor', [], ['view_directory'])])];
		expect(inDir('operator', 'd')).toContain('view_directory');
		expect(accountBlocked(data, user('operator'), user('scribe-1'))).toBeNull();
		expect(accountBlocked(data, user('operator'), user('both'))).toMatch(/equal to or above/); // both top out at editor
		expect(accountBlocked(data, user('operator'), user('warden-1'))).toMatch(/equal to or above/);
		expect(accountBlocked(data, user('operator'), user('master'))).toMatch(/Master User/);
	});
	it('equal rank blocks, and nobody manages themselves', () => {
		expect(outranks(data, user('warden-1'), user('warden-2'))).toBe(false);
		expect(accountBlocked(data, user('warden-1'), user('warden-1'))).toMatch(/own account/);
	});
	it('the Master User manages every member and every role', () => {
		for (const u of data.users.filter((x) => x.id !== 'master')) expect(accountBlocked(data, user('master'), u), u.id).toBeNull();
		for (const r of data.roles) expect(roleBlocked(data, user('master'), r), r.id).toBeNull();
	});
	it('sign-in links need every permission the target has, not only rank', () => {
		user('scribe-1').roleIds = ['scribe'];
		expect(signInBlocked(data, user('warden-1'), user('scribe-1'))).toMatch(/permissions you don’t/); // create_entries
		data.roles.find((r) => r.id === 'warden')!.permissions.push('create_entries');
		expect(signInBlocked(data, user('warden-1'), user('scribe-1'))).toBeNull();
	});
});

describe('editing roles', () => {
	it('needs Manage Roles and a role below your own', () => {
		expect(error(createRole(data, user('both'), input({}), 'r'))).toMatch(/Manage Roles/);
		expect(error(updateRole(data, user('warden-1'), 'warden', input({ name: 'warden' })))).toMatch(/isn’t below/);
		expect(error(updateRole(data, user('warden-1'), 'chief', input({ name: 'chief' })))).toMatch(/isn’t below/);
		expect(error(updateRole(data, user('warden-1'), 'editor', input({ name: 'Editors', permissions: ['edit_entries'] })))).toBeNull();
		expect(error(deleteRole(data, user('warden-1'), 'chief'))).toMatch(/isn’t below/);
	});
	it('nobody grants, or takes away, what they don’t have', () => {
		expect(error(createRole(data, user('warden-1'), input({ permissions: ['delete_entries'] }), 'r'))).toMatch(/don’t have: Delete Entries/);
		expect(error(updateRole(data, user('warden-1'), 'editor', input({ name: 'editor', permissions: ['edit_entries', 'administrator'], confirmAdministrator: true })))).toMatch(/don’t have/);
		expect(error(updateRole(data, user('warden-1'), 'scribe', input({ name: 'scribe' })))).toMatch(/don’t have: Create Entries/);
	});
	it('Administrator needs a confirmation and never goes to @everyone', () => {
		expect(error(createRole(data, user('master'), input({ permissions: ['administrator'] }), 'r'))).toMatch(/Operator User/);
		expect(error(createRole(data, user('master'), input({ permissions: ['administrator'], confirmAdministrator: true }), 'r'))).toBeNull();
		expect(error(updateRole(data, user('master'), EVERYONE_ID, input({ name: '@everyone', permissions: ['administrator'], confirmAdministrator: true })))).toMatch(/@everyone/);
	});
	it('reordering checks both the old and the new place, and keeps positions unique', () => {
		expect(error(moveRole(data, user('warden-1'), 'chief', 1))).toMatch(/isn’t below/);
		expect(error(moveRole(data, user('warden-1'), 'scribe', 3))).toMatch(/up to or above/);
		expect(error(moveRole(data, user('warden-1'), 'scribe', 4))).toMatch(/up to or above/);
		expect(error(moveRole(data, user('warden-1'), 'scribe', 0))).toMatch(/place/);
		expect(error(moveRole(data, user('warden-1'), 'scribe', 2))).toBeNull();
		expect(data.roles.map((r) => [r.id, r.position]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([[EVERYONE_ID, 0], ['editor', 1], ['scribe', 2], ['warden', 3], ['chief', 4]]);
		expect(error(moveRole(data, user('master'), EVERYONE_ID, 2))).toMatch(/can’t be moved/);
	});
	it('a new role starts at the bottom; a deleted one leaves members and directories, and @everyone stays', () => {
		data.directories = [dir('d', null, [o('role', 'scribe', ['edit_entries'])])];
		createRole(data, user('master'), input({ name: 'Guest' }), 'guest');
		expect(data.roles.find((r) => r.id === 'guest')!.position).toBe(1);
		expect(error(deleteRole(data, user('master'), 'scribe'))).toBeNull();
		expect(user('both').roleIds).toEqual(['editor']);
		expect(data.directories[0].permissions?.overrides).toEqual([]);
		expect(data.roles.map((r) => r.position).sort()).toEqual([0, 1, 2, 3, 4]);
		expect(error(deleteRole(data, user('master'), EVERYONE_ID))).toMatch(/can’t be deleted/);
		expect(validateLedger(data).filter((p) => /role/i.test(JSON.stringify(p)))).toEqual([]);
	});
});

describe('assigning roles', () => {
	it('only roles below your own, to members below you, with permissions you have', () => {
		const w = user('warden-1');
		expect(error(setMemberRoles(data, w, user('plain'), ['editor']))).toBeNull();
		expect(error(setMemberRoles(data, w, user('plain'), ['editor', 'warden']))).toMatch(/isn’t below/);
		expect(error(setMemberRoles(data, w, user('plain'), ['editor', 'scribe']))).toMatch(/permissions you don’t have/);
		expect(error(setMemberRoles(data, w, user('chief-1'), []))).toMatch(/equal to or above/);
		expect(user('plain').roleIds).toEqual(['editor']);
	});
	it('nobody raises themselves', () => {
		expect(error(setMemberRoles(data, user('warden-1'), user('warden-1'), ['warden', 'chief']))).toMatch(/your own roles/);
		expect(error(setMemberRoles(data, user('operator'), user('operator'), ['chief']))).toMatch(/your own roles/);
	});
	it('a role that a directory allows more than you have there can’t be handed out', () => {
		data.directories = [dir('vault', null, [o('role', 'editor', ['view_hidden'])])];
		expect(error(setMemberRoles(data, user('warden-1'), user('plain'), ['editor']))).toMatch(/directory where you don’t have/);
	});
});

describe('changing overrides', () => {
	beforeEach(() => {
		data.directories = [dir('d', null, [])];
	});
	it('needs Manage Roles, rank, and the permission itself in that directory', () => {
		const set = (actor: string, type: 'role' | 'member', id: string, allow: Permission[], deny: Permission[] = []) => error(setOverride(data, user(actor), 'd', { type, id }, allow, deny));
		expect(set('both', 'role', 'scribe', ['edit_entries'])).toMatch(/Manage Roles/);
		expect(set('warden-1', 'role', 'scribe', ['edit_entries'])).toBeNull();
		expect(set('warden-1', 'role', 'scribe', ['edit_entries', 'view_hidden'])).toMatch(/don’t have in this directory/);
		expect(set('warden-1', 'role', 'warden', ['view_directory'])).toMatch(/isn’t below/);
		expect(set('warden-1', 'member', 'warden-2', [], ['view_directory'])).toMatch(/isn’t ranked below/);
		expect(set('warden-1', 'member', 'warden-1', ['edit_entries'])).toMatch(/your own/);
		expect(set('warden-1', 'member', 'plain', ['edit_entries'])).toBeNull();
	});
	it('drops permissions that aren’t about directories', () => {
		setOverride(data, user('master'), 'd', { type: 'role', id: 'scribe' }, ['administrator', 'manage_roles', 'edit_entries'], []);
		expect(data.directories[0].permissions?.overrides).toEqual([o('role', 'scribe', ['edit_entries'])]);
	});
});

describe('entries', () => {
	const entry = (id: string, directoryId: string | null, over: Partial<Entry> = {}): Entry => ({ id, worldId: data.campaigns[0].worldId, campaignId: null, slug: id, directoryId, parentId: null, kind: 'article', name: id, summary: '', body: { type: 'doc', content: [] } as never, visibility: 'members', createdAt: now, updatedAt: now, updatedBy: 'master', ...over });
	it('use the directory they are in, and publishing is apart from @everyone', () => {
		data.directories = [dir('open', null, []), dir('shut', null, [o('role', EVERYONE_ID, [], ['view_directory'])])];
		data.entries = [entry('a', 'open'), entry('b', 'shut'), entry('c', 'open', { published: { at: now, by: 'master' } }), entry('d', 'shut', { published: { at: now, by: 'master' } }), entry('e', 'open', { visibility: 'gm', published: { at: now, by: 'master' } })];
		store.__setData(data);
		const c = data.campaigns[0];
		const e = (id: string) => data.entries.find((x) => x.id === id)!;
		expect(['a', 'b', 'c', 'd', 'e'].filter((id) => canView(user('plain'), c, e(id)))).toEqual(['a', 'c']);
		expect(['a', 'b', 'c', 'd', 'e'].filter((id) => canView(PUBLIC_VIEWER, c, e(id)))).toEqual(['c', 'd']);
		expect(isPublic(e('e'))).toBe(false);
		expect(mayEntry(user('both'), c, 'edit_entries', e('a'))).toBe(true);
		expect(mayEntry(user('both'), c, 'edit_entries', e('b'))).toBe(false);
		expect(mayEntry(user('master'), c, 'edit_entries', e('b'))).toBe(true);
		expect(may(PUBLIC_VIEWER, c, 'view_directory')).toBe(false);
	});
});
