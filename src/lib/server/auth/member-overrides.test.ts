import { beforeEach, describe, expect, it } from 'vitest';
import { DIRECTORY_PERMISSIONS, EVERYONE_ID, has, PERMISSIONS, permissionsIn, reasonFor, resultFor, type Permission } from '#lib/permissions';
import type { Directory, DirectoryOverride, Entry, LedgerData, MemberRole, User } from '#lib/types';
import { canView, canViewDirectory, may, PUBLIC_VIEWER, visibleEntries } from '../access';
import { directoryPath } from '../directories';
import { findFolder, folderOptions, sidebarEntries, sidebarTree, worldTree } from '../directory';
import { canLoadUpload } from '../entry-images';
import { linkTargets } from '../identifiers';
import { createBlank } from '../instance';
import { CURRENT_VERSION, migrate } from '../migrations';
import { validateLedger } from '../db/validate';
import * as store from '../store';
import { entryDetail, search } from '../views';
import { memberAccess, roleAccess } from './member-access';
import { customizeDirectory, directoryMask, explainAccess, resyncDirectory, serverMask, setMemberOverrides, setMemberRoles, setOverride, signInBlocked } from './roles';

// One member's exceptions: campaign-wide overrides (data version 22) with the
// directory ones, their precedence, the reasons shown for them, who may set
// them, and that every read path follows them.

let data: LedgerData;
const now = '2026-12-01T00:00:00Z';
const role = (id: string, position: number, permissions: Permission[], name = id): MemberRole => ({ id, name, position, permissions, color: null, hoist: false, createdAt: now, updatedAt: now });
const member = (id: string, roleIds: string[] = [], accountType: User['accountType'] = 'standard_user'): User => ({ id, name: id, handle: id, accountType, roleIds, status: 'active' });
const o = (type: 'role' | 'member', id: string, allow: Permission[], deny: Permission[] = []): DirectoryOverride => ({ type, id, allow, deny });
const dir = (id: string, parentId: string | null, overrides: DirectoryOverride[] | null = null): Directory => ({
	id,
	worldId: data.campaigns[0].worldId,
	parentId,
	name: id,
	slug: id.toLowerCase(),
	icon: 'folder',
	color: null,
	description: '',
	landing: { type: 'doc', content: [] },
	showIndex: true,
	defaultKind: null,
	defaultTemplateId: null,
	sort: 'name',
	order: 0,
	permissions: overrides ? { synced: false, overrides } : { synced: !!parentId, overrides: [] },
	archivedAt: null,
	createdAt: now,
	updatedAt: now,
	updatedBy: 'master'
});
const entry = (id: string, directoryId: string | null, over: Partial<Entry> = {}): Entry => ({
	id,
	worldId: data.campaigns[0].worldId,
	campaignId: null,
	slug: id,
	directoryId,
	parentId: null,
	kind: 'article',
	name: id,
	summary: '',
	body: { type: 'doc', content: [] },
	visibility: 'members',
	createdAt: now,
	updatedAt: now,
	updatedBy: 'master',
	...over
});
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = () => data.campaigns[0];
const error = (r: object) => ('error' in r ? (r as { error: string }).error : null);
const HIDDEN = o('role', EVERYONE_ID, [], ['view_directory']);
const setHere = (d: string, id: string, allow: Permission[], deny: Permission[], actor = 'master') => {
	const r = setOverride(data, user(actor), d, { type: 'member', id }, allow, deny);
	store.__setData(data);
	return error(r);
};
const setAll = (id: string, allow: Permission[], deny: Permission[], actor = 'master') => {
	const r = setMemberOverrides(data, user(actor), user(id), allow, deny);
	store.__setData(data);
	return error(r);
};
const sees = (id: string, d: string) => canViewDirectory(user(id), camp(), d);
const why = (id: string, d: string | null, p: Permission = 'view_directory') => {
	const x = explainAccess(data, user(id), d).get(p)!;
	return `${resultFor(p, x.allowed)} — ${reasonFor(x, (i) => data.directories.find((y) => y.id === i)!.name)}`;
};

beforeEach(() => {
	data = createBlank({ campaignName: 'Overrides' });
	data.roles = [
		role(EVERYONE_ID, 0, [], '@everyone'),
		role('general', 1, ['view_directory'], 'General'),
		role('scribe', 2, ['view_directory', 'edit_entries'], 'Scribe'),
		role('warden', 3, ['view_directory', 'manage_roles', 'edit_entries'], 'Warden'),
		role('chief', 4, ['administrator'], 'Chief')
	];
	data.users = [member('master', [], 'master_user'), member('ann', ['general']), member('ben', ['general']), member('two', ['general', 'scribe']), member('warden-1', ['warden']), member('warden-2', ['warden']), member('chief-1', ['chief'])];
	data.campaigns[0].members = data.users.map((u) => ({ userId: u.id, role: 'player' }));
	// Settlements is open to General only; Vaults, inside it, is restricted further; Inns is synced
	data.directories = [
		dir('Settlements', null, [HIDDEN, o('role', 'general', ['view_directory'])]),
		dir('Vaults', 'Settlements', [HIDDEN]),
		dir('Inns', 'Settlements'),
		dir('Deep', 'Vaults', [HIDDEN]),
		dir('Lore', null, [])
	];
	data.entries = [
		entry('harbor', 'Settlements', { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'lanternfish' }] }] } }),
		entry('vault', 'Vaults', { picture: `${'a'.repeat(32)}.png` }),
		entry('inn', 'Inns'),
		entry('abyss', 'Deep'),
		entry('myth', 'Lore', { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'ref', attrs: { entryId: 'inn', label: 'the inn' } }] }] } as Entry['body'] })
	];
	store.__setData(data);
});

describe('one role, two members, one exception', () => {
	const reach = (id: string) => visibleEntries(data, user(id), camp()).map((e) => e.id).sort();

	it('follows the role, then the exception, then the role again', () => {
		expect(reach('ann')).toEqual(['harbor', 'inn', 'myth']);
		expect(reach('ben')).toEqual(['harbor', 'inn', 'myth']);
		expect(why('ann', 'Settlements')).toBe('Can view — granted by General in Settlements');

		// Deny for Ben on Settlements: only Ben loses it, and the synced child with it
		expect(setHere('Settlements', 'ben', [], ['view_directory'])).toBeNull();
		expect(reach('ann')).toEqual(['harbor', 'inn', 'myth']);
		expect(reach('ben')).toEqual(['myth']);
		expect(why('ben', 'Settlements')).toBe('Cannot view — denied by member override in Settlements');
		expect(why('ben', 'Inns')).toBe('Cannot view — denied by member override in Settlements');
		expect(search(data, user('ben'), camp(), 'harbor')).toEqual([]);
		expect(search(data, user('ben'), camp(), 'lanternfish')).toEqual([]);
		expect(search(data, user('ann'), camp(), 'lanternfish')).toHaveLength(1);
		expect(entryDetail(data, user('ben'), camp(), 'harbor')).toBeNull();
		expect(findFolder(data, user('ben'), camp(), 'settlements')).toBeNull();
		// a reference to an entry they lost no longer opens it, and it has no backlink to follow
		expect(JSON.stringify(entryDetail(data, user('ben'), camp(), 'myth')!.body)).not.toContain('"inn"');
		expect(entryDetail(data, user('ann'), camp(), 'inn')!.backlinks.map((b) => b.id)).toEqual(['myth']);

		// Allow for Ben on the restricted child: it is reachable, and names nothing else
		expect(setHere('Vaults', 'ben', ['view_directory'], [])).toBeNull();
		expect(reach('ben')).toEqual(['myth', 'vault']);
		expect(reach('ann')).toEqual(['harbor', 'inn', 'myth']);
		const side = sidebarTree(data, user('ben'), camp());
		expect(side.folders.map((f) => [f.name, f.children.length]).sort()).toEqual([['Lore', 0], ['Vaults', 0]]);
		expect(sidebarEntries(data, user('ben'), camp(), ['Vaults', 'Settlements', 'Deep'])).toMatchObject({ Vaults: [{ id: 'vault' }] });
		expect(Object.keys(sidebarEntries(data, user('ben'), camp(), ['Settlements', 'Deep']))).toEqual([]);
		for (const shown of [side, worldTree(data, user('ben'), camp()), folderOptions(data, user('ben'), camp()), linkTargets(data, user('ben'), camp())]) expect(JSON.stringify(shown)).not.toMatch(/Settlements|Inns|Deep/);
		expect(linkTargets(data, user('ben'), camp()).find((t) => t.id === 'vault')!.path).toBe('Vaults');
		expect(canLoadUpload(data, user('ben'), camp(), `${'a'.repeat(32)}.png`)).toBe(true);
		expect(canLoadUpload(data, user('ann'), camp(), `${'a'.repeat(32)}.png`)).toBe(false);

		// clear both
		expect(setHere('Settlements', 'ben', [], [])).toBeNull();
		expect(setHere('Vaults', 'ben', [], [])).toBeNull();
		expect(reach('ben')).toEqual(reach('ann'));
		expect(why('ben', 'Settlements')).toBe('Can view — granted by General in Settlements');
		expect(data.directories.flatMap((d) => d.permissions!.overrides).filter((x) => x.type === 'member')).toEqual([]);
	});

	it('a campaign-wide override does the same everywhere, for that member only', () => {
		expect(setAll('ben', [], ['view_directory'])).toBeNull();
		expect(reach('ben')).toEqual([]);
		expect(reach('ann')).toEqual(['harbor', 'inn', 'myth']);
		expect(may(user('ben'), camp(), 'view_directory')).toBe(false);
		expect(why('ben', null)).toBe('Cannot view — denied by member override, campaign-wide');
		expect(setAll('ben', [], [])).toBeNull();
		expect(user('ben').permissionOverrides).toBeUndefined();
		expect(reach('ben')).toEqual(reach('ann'));
	});
});

describe('precedence', () => {
	it('role rules, then the campaign-wide override, then the directory one', () => {
		// beats a directory rule for a role…
		setAll('ann', ['view_directory'], []);
		expect(sees('ann', 'Vaults')).toBe(true);
		expect(why('ann', 'Vaults')).toBe('Can view — granted by member override, campaign-wide');
		// …and loses to the directory's own setting for the member, both ways
		setHere('Vaults', 'ann', [], ['view_directory']);
		expect(sees('ann', 'Vaults')).toBe(false);
		expect(sees('ann', 'Deep')).toBe(true);
		setAll('ann', [], ['view_directory']);
		setHere('Vaults', 'ann', ['view_directory'], []);
		expect(sees('ann', 'Vaults')).toBe(true);
		expect(sees('ann', 'Settlements')).toBe(false);
	});
	it('several roles still add up underneath, and the reason names those that grant', () => {
		expect(why('two', null)).toBe('Can view — granted by Scribe and General');
		setAll('two', [], ['edit_entries']);
		expect(permissionsIn(serverMask(data, user('two')))).toEqual(['view_directory']);
		// taking a role away changes the roles' part only
		expect(error(setMemberRoles(data, user('master'), user('two'), ['general']))).toBeNull();
		expect(user('two').permissionOverrides).toEqual({ allow: [], deny: ['edit_entries'] });
	});
	it('a synced child follows its parent; a customized one keeps its own', () => {
		setHere('Settlements', 'ben', [], ['view_directory']);
		expect(sees('ben', 'Inns')).toBe(false);
		expect(setHere('Inns', 'ben', ['view_directory'], [])).toMatch(/synced/);
		customizeDirectory(data, user('master'), 'Inns');
		expect(setHere('Inns', 'ben', ['view_directory'], [])).toBeNull();
		expect(sees('ben', 'Inns')).toBe(true);
		expect(sees('ben', 'Settlements')).toBe(false);
		resyncDirectory(data, user('master'), 'Inns');
		store.__setData(data);
		expect(sees('ben', 'Inns')).toBe(false);
	});
	it('administrators and the Master User skip member overrides; visitors have none', () => {
		user('chief-1').permissionOverrides = { allow: [], deny: ['view_directory', 'edit_entries'] };
		store.__setData(data);
		expect(sees('chief-1', 'Vaults')).toBe(true);
		expect(why('chief-1', 'Vaults')).toBe('Can view — granted by Chief (Administrator)');
		data.entries.find((e) => e.id === 'vault')!.published = { at: now, by: 'master' };
		store.__setData(data);
		setAll('ben', ['view_directory'], []);
		expect(visibleEntries(data, PUBLIC_VIEWER, camp()).map((e) => e.id)).toEqual(['vault']);
	});
});

it('the reasons always agree with the checks', () => {
	// a fixed pseudo-random walk over roles, directory rules and member overrides
	let seed = 7;
	const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
	const some = (list: readonly Permission[]) => list.filter(() => rnd(4) === 0);
	const dirPerms = DIRECTORY_PERMISSIONS.map((p) => p.id);
	const memberPerms = PERMISSIONS.map((p) => p.id).filter((p) => p !== 'administrator');
	const split = (list: Permission[]) => ({ allow: list.filter((_, i) => i % 2), deny: list.filter((_, i) => !(i % 2)) });
	for (let n = 0; n < 200; n++) {
		for (const r of data.roles) r.permissions = r.id === 'chief' ? ['administrator'] : some(memberPerms);
		for (const d of data.directories)
			d.permissions = d.parentId && rnd(2) ? { synced: true, overrides: [] } : { synced: false, overrides: (['everyone', 'general', 'scribe'] as const).map((id) => ({ type: 'role' as const, id, ...split(some(dirPerms)) })).concat([{ type: 'member' as never, id: 'two' as never, ...split(some(dirPerms)) }]) };
		user('two').permissionOverrides = split(some(memberPerms));
		store.__setData(data);
		for (const id of ['two', 'ann', 'chief-1', 'master']) {
			const all = explainAccess(data, user(id), null);
			for (const p of PERMISSIONS) expect(all.get(p.id)!.allowed).toBe(has(serverMask(data, user(id)), p.id));
			for (const d of data.directories) {
				const here = explainAccess(data, user(id), d.id);
				const mask = directoryMask(data, user(id), d.id);
				for (const p of DIRECTORY_PERMISSIONS) {
					expect(here.get(p.id)!.allowed).toBe(has(mask, p.id));
					// and the request-time check in ../access gives the same
					expect(may(user(id), camp(), p.id, d.id)).toBe(has(mask, p.id));
				}
			}
		}
	}
});

describe('who may set them', () => {
	it('needs Manage Roles and a higher rank, and never your own', () => {
		expect(setAll('ben', [], ['view_directory'], 'ann')).toMatch(/Manage Roles/);
		expect(setAll('warden-2', [], ['view_directory'], 'warden-1')).toMatch(/equal to or above/);
		expect(setAll('chief-1', [], ['view_directory'], 'warden-1')).toMatch(/equal to or above/);
		expect(setAll('warden-1', ['delete_entries'], [], 'warden-1')).toMatch(/your own/);
		expect(setAll('master', [], ['view_directory'], 'chief-1')).toMatch(/Master User/);
		data.directories = [dir('Lore', null, [])];
		expect(setAll('ben', ['edit_entries'], [], 'warden-1')).toBeNull();
	});
	it('nobody hands out, or takes back, what they don’t have', () => {
		expect(setAll('ben', ['delete_entries'], [], 'warden-1')).toMatch(/don’t have: Delete Entries/);
		data.directories = [dir('Lore', null, [])];
		setAll('ben', [], ['delete_entries']);
		expect(setAll('ben', [], [], 'warden-1')).toMatch(/don’t have: Delete Entries/);
		// what stays the same isn't checked
		expect(setAll('ben', ['edit_entries'], ['delete_entries'], 'warden-1')).toBeNull();
		expect(setAll('ben', ['administrator'], [])).toMatch(/Administrator/);
		expect(setAll('ben', ['view_directory'], ['view_directory'])).toMatch(/not both/);
	});
	it('a campaign-wide Allow can’t open a directory the actor is shut out of', () => {
		expect(sees('warden-1', 'Vaults')).toBe(false);
		expect(setAll('ben', ['view_directory'], [], 'warden-1')).toMatch(/directory where you don’t have it/);
		expect(user('ben').permissionOverrides).toBeUndefined();
		// nor may lifting a Deny
		setHere('Vaults', 'ann', [], []);
		data.directories.find((d) => d.id === 'Vaults')!.permissions!.overrides.push(o('role', 'general', ['view_directory']));
		setAll('ann', [], ['view_directory']);
		expect(setAll('ann', [], [], 'warden-1')).toMatch(/directory where you don’t have it/);
	});
	it('someone denied Manage Roles by name can’t use it, and sign-in links count what a member is allowed by name', () => {
		setAll('warden-1', [], ['manage_roles']);
		expect(setAll('ben', [], ['edit_entries'], 'warden-1')).toMatch(/Manage Roles/);
		expect(error(setMemberRoles(data, user('warden-1'), user('ben'), []))).toMatch(/Manage Roles|You need/);
		expect(signInBlocked(data, user('warden-2'), user('ben'))).toMatch(/permissions you don’t/); // General opens Settlements
		data.directories = [];
		store.__setData(data);
		expect(signInBlocked(data, user('warden-2'), user('ben'))).toBeNull();
		setAll('ben', ['delete_entries'], []);
		expect(signInBlocked(data, user('warden-2'), user('ben'))).toMatch(/permissions you don’t/);
	});
});

describe('what staff are shown', () => {
	it('gives the result, the reason and the scope for a member and a role', () => {
		setHere('Settlements', 'ben', [], ['view_directory']);
		const a = memberAccess(data, user('master'), camp(), user('ben'));
		expect(a.blocked).toBeNull();
		expect(a.permissions.find((p) => p.id === 'view_directory')).toMatchObject({ choice: 'inherit', result: 'Can view', reason: 'granted by General' });
		expect(a.directories.find((d) => d.id === 'Settlements')).toMatchObject({ allowed: false, follows: null, deny: ['View Directory'], reason: 'denied by member override in Settlements' });
		expect(a.directories.find((d) => d.id === 'Inns')).toMatchObject({ allowed: false, follows: 'Settlements', allow: [], deny: [] });
		const r = roleAccess(data, user('master'), camp(), data.roles.find((x) => x.id === 'general')!);
		expect(r.find((d) => d.id === 'Settlements')).toMatchObject({ allowed: true, allow: ['View Directory'] });
		expect(r.find((d) => d.id === 'Vaults')).toMatchObject({ allowed: false });
	});
	it('never names a directory the viewer can’t open', () => {
		expect(JSON.stringify(memberAccess(data, user('warden-1'), camp(), user('ben')))).not.toMatch(/Settlements|Vaults|Inns|Deep/);
	});
	it('says when it is the archive that hides a directory', () => {
		data.directories.find((d) => d.id === 'Lore')!.archivedAt = now;
		store.__setData(data);
		const row = memberAccess(data, user('master'), camp(), user('ann')).directories.find((d) => d.id === 'Lore')!;
		expect(row.allowed).toBe(sees('ann', 'Lore'));
		expect(row.reason).toMatch(/archived/);
	});
});

it('images on a directory’s landing page follow the directory', () => {
	const file = `${'b'.repeat(32)}.png`;
	data.directories.find((d) => d.id === 'Settlements')!.landing = { type: 'doc', content: [{ type: 'image', attrs: { src: file, alt: '' } }] } as Directory['landing'];
	store.__setData(data);
	expect(canLoadUpload(data, user('ben'), camp(), file)).toBe(true);
	setHere('Settlements', 'ben', [], ['view_directory']);
	expect(canLoadUpload(data, user('ben'), camp(), file)).toBe(false);
	expect(canLoadUpload(data, user('ann'), camp(), file)).toBe(true);
});

it('the upgrade to data version 22 changes nobody’s access', () => {
	setHere('Settlements', 'ben', [], ['view_directory']);
	const before = data.users.map((u) => data.directories.map((d) => directoryMask(data, u, d.id)));
	const up = migrate({ ...structuredClone(data), version: 21 } as never)!.data;
	expect(CURRENT_VERSION).toBeGreaterThanOrEqual(22);
	expect(up.version).toBe(CURRENT_VERSION);
	expect(up.users.map((u) => up.directories.map((d) => directoryMask(up, u, d.id)))).toEqual(before);
	expect(up.users.every((u) => !u.permissionOverrides)).toBe(true);
	data.users[1].permissionOverrides = { allow: ['edit_entries'], deny: ['edit_entries', 'administrator'] };
	expect(validateLedger(data).filter((p) => /allowed and denied|not valid/.test(JSON.stringify(p)))).toHaveLength(2);
	expect(directoryPath(data, 'Inns').map((d) => d.name)).toEqual(['Settlements', 'Inns']);
	expect(canView(user('ann'), camp(), data.entries[0])).toBe(true);
});
