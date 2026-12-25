import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign, Directory, Entry, LedgerData, Relation, User } from '#lib/types';
import { canView, canViewDirectory, canViewRelation, entryById, everyoneSeesDirectory, inScope, may, visibleEntries, visibleRelationCount } from './access';
import { childDirectories, createDirectory, directoryTreeOf, readDirectoryForm, setArchived, sortByName, sortPages, DIR_DEPTH_MAX, type DirNode } from './directories';
import { sidebarEntries, sidebarTree, worldTree } from './directory';
import { deleteEntry, restoreEntry } from './entries';
import { updatePagePlacement } from './pages';
import { relationsFor } from './relations';
import { createSeed } from './seed';
import { GM_ROLE_ID } from './auth/roles-upgrade';
import * as store from './store';
import { withPlayerPreview } from './view-mode';
import { entryDetail } from './views';

// Phase 1 of the performance plan (read path): reused collators, an id ->
// entry map per ledger generation, a relation count without view models,
// and one directory tree per request. Each must give exactly what the code
// before it gave, for every role, and see changes on the next read.

// ---------- the implementations before Phase 1, kept as references ----------

function refSortByName(pages: Entry[]): Entry[] {
	return [...pages].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

function refCanViewRelation(data: LedgerData, viewer: User, campaign: Campaign, r: Relation) {
	if (!inScope(r, campaign)) return false;
	if (r.visibility !== 'members' && !may(viewer, campaign, 'view_hidden')) return false;
	const from = data.entries.find((e) => e.id === r.fromId);
	const to = data.entries.find((e) => e.id === r.toId);
	return !!from && !!to && canView(viewer, campaign, from) && canView(viewer, campaign, to);
}

function refDirectoryTreeOf(data: LedgerData, worldId: string, visible: Entry[], opts: { open: ReadonlySet<string>; closed: ReadonlySet<string>; includeArchived?: boolean }) {
	const pageRow = (e: Entry) => ({ id: e.id, name: e.name, slug: e.slug, kind: e.kind, gmOnly: e.visibility === 'gm', campaignId: e.campaignId, parentId: e.parentId });
	const byDir = new Map<string | null, Entry[]>();
	for (const e of visible) {
		const k = e.directoryId && data.directories.some((d) => d.id === e.directoryId) ? e.directoryId : null;
		(byDir.get(k) ?? byDir.set(k, []).get(k)!).push(e);
	}
	const refChildren = (parentId: string | null, includeArchived: boolean): Directory[] =>
		data.directories
			.filter((d) => d.worldId === worldId)
			.filter((d) => d.parentId === parentId && (includeArchived || !d.archivedAt))
			.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
	const build = (parentId: string | null, depth: number): DirNode[] =>
		depth > DIR_DEPTH_MAX
			? []
			: refChildren(parentId, !!opts.includeArchived)
					.filter((d) => opts.open.has(d.id))
					.map((d) => {
						const children = build(d.id, depth + 1);
						const pages = refSortByName(byDir.get(d.id) ?? []).map(pageRow);
						return {
							id: d.id,
							name: d.name,
							slug: d.slug,
							icon: d.icon,
							color: d.color,
							description: d.description,
							gmOnly: opts.closed.has(d.id),
							synced: !!d.parentId && d.permissions?.synced !== false,
							archived: !!d.archivedAt,
							sort: d.sort,
							defaultKind: d.defaultKind,
							pages,
							children,
							total: pages.length + children.reduce((n, c) => n + c.total, 0)
						};
					});
	return { tree: build(null, 0), loose: refSortByName(byDir.get(null) ?? []).map(pageRow) };
}

// ---------- fixtures ----------

let data: LedgerData;
const W = 'w-ninefold-tide';
const user = (id: string) => data.users.find((u) => u.id === id)!;
const tide = () => data.campaigns.find((c) => c.slug === 'ninefold-tide')!;
const entry = (id: string) => data.entries.find((e) => e.id === id)!;
const ids = (list: { id: string }[]) => list.map((x) => x.id);

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	// roles to exercise: Inés is the Master User, Mira a second GM, Dana a player
	user('u-ines').accountType = 'master_user';
	user('u-ines').roleIds = [];
	user('u-mira').roleIds = [GM_ROLE_ID];
	tide().members.push({ userId: 'u-mira', role: 'player' });
	store.__setData(data);
});
afterEach(() => store.__setData(null));

type Viewer = { label: string; run: <T>(fn: () => T) => T; who: () => User };
const viewers: Viewer[] = [
	{ label: 'Owner', who: () => user('u-ines'), run: (fn) => fn() },
	{ label: 'GM', who: () => user('u-mira'), run: (fn) => fn() },
	{ label: 'Player', who: () => user('u-dana'), run: (fn) => fn() },
	{ label: 'Player preview', who: () => user('u-ines'), run: (fn) => withPlayerPreview([tide().id], fn) }
];

/** Everything Phase 1 touched, for one viewer, compared with the reference code. */
function expectSameAsBefore(v: Viewer) {
	v.run(() => {
		const c = tide();
		const who = v.who();
		const visible = visibleEntries(data, who, c);
		const open = new Set(data.directories.filter((d) => canViewDirectory(who, c, d.id)).map((d) => d.id));
		const closed = new Set(data.directories.filter((d) => !everyoneSeesDirectory(d.id)).map((d) => d.id));
		for (const includeArchived of [false, true]) expect(directoryTreeOf(data, W, visible, { open, includeArchived })).toEqual(refDirectoryTreeOf(data, W, visible, { open, closed, includeArchived }));
		for (const r of data.relations) expect(canViewRelation(data, who, c, r)).toBe(refCanViewRelation(data, who, c, r));
		expect(visibleRelationCount(data, who, c)).toBe(relationsFor(data, who, c).length);
	});
}

// ---------- ordering ----------

describe('name order', () => {
	const page = (id: string, name: string) => ({ ...structuredClone(data.entries[0]), id, name });
	it('matches the old comparison for case, accents, punctuation and duplicate names', () => {
		const names = ['apple', 'Apple', 'APPLE', 'Äpple', 'àpple', 'apple pie', 'apple-pie', 'applepie', "O'Brien", 'OBrien', 'o brien', 'Éva', 'eva', 'Eva', 'Zoë', 'zoe', 'Zoe', '“Quoted”', 'Quoted', '10 Ships', '9 Ships', 'ß', 'ss', 'Å', 'Z', 'a', '', ' ', 'Ödön', 'Odon'];
		const pages: Entry[] = [];
		// every name five times, so equal names fall back to id order; mixed-case and
		// punctuated ids, where a code-unit comparison would order them differently
		names.forEach((n, i) => ['Zeta', 'alpha', '_mid', 'Beta-2', 'beta_1'].forEach((x) => pages.push(page(`${x}-${(i * 7) % 11}`, n))));
		const shuffled = [...pages].reverse();
		expect(ids(sortByName(shuffled))).toEqual(ids(refSortByName(shuffled)));
		expect(ids(sortByName(pages))).toEqual(ids(refSortByName(pages)));
	});

	it('matches the old comparison on generated names', () => {
		let s = 7;
		const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
		const alphabet = 'aAáÁeéEÉoöÖ zZ-’\'.0123';
		const pages = Array.from({ length: 2000 }, (_, i) => page(`g-${Math.floor(rnd() * 1e6)}-${i}`, Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => alphabet[Math.floor(rnd() * alphabet.length)]).join('')));
		expect(ids(sortByName(pages))).toEqual(ids(refSortByName(pages)));
	});

	it('keeps directory page sorts and child directory order as before', () => {
		const pages = data.entries.slice(0, 40).map((e, i) => ({ ...e, name: i % 3 ? e.name : e.name.toLowerCase(), order: i % 5 }));
		const ref = (by: 'name' | 'manual' | 'updated' | 'created') =>
			[...pages].sort((a, b) =>
				by === 'manual'
					? (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name)
					: by === 'updated'
						? b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name)
						: by === 'created'
							? b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name)
							: a.name.localeCompare(b.name)
			);
		for (const by of ['name', 'manual', 'updated', 'created'] as const) expect(ids(sortPages({ sort: by }, pages))).toEqual(ids(ref(by)));
		const refKids = data.directories.filter((d) => d.worldId === W && d.parentId === null).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
		expect(ids(childDirectories(data, W, null, true))).toEqual(ids(refKids));
	});
});

// ---------- lookups and counts, per role ----------

describe('relations and the directory tree, per role', () => {
	it.each(viewers.map((v) => [v.label, v] as const))('%s sees exactly what the old code showed', (_, v) => {
		expectSameAsBefore(v);
	});

	it('entryById agrees with find, deleted entries and unknown ids included', () => {
		deleteEntry(tide(), user('u-ines'), 'nt-quay');
		for (const e of data.entries) expect(entryById(data, e.id)).toBe(data.entries.find((x) => x.id === e.id));
		expect(entryById(data, 'no-such-entry')).toBeUndefined();
	});

	it('sees an entry added inside the same change, and a replaced entries list', () => {
		const extra = { ...structuredClone(entry('nt-quay')), id: 'nt-extra', slug: 'nt-extra' };
		store.mutate((d) => {
			expect(entryById(d, 'nt-quay')).toBeDefined(); // builds the map in this generation
			d.entries.push(extra);
			expect(entryById(d, 'nt-extra')).toBe(extra);
			d.entries = d.entries.filter((e) => e.id !== 'nt-extra');
			expect(entryById(d, 'nt-extra')).toBeUndefined();
		});
	});
});

// ---------- changes show up on the next read ----------

describe('changes take effect immediately', () => {
	const input = (name: string) => {
		const f = new FormData();
		f.set('name', name);
		const r = readDirectoryForm(f);
		if ('error' in r) throw new Error(r.error);
		return r;
	};
	beforeEach(() => {
		// the demo world has more top-level directories than the limit: make room
		for (const d of data.directories) if (d.worldId === W && !d.parentId && ['Calendars', 'Events', 'Timelines'].includes(d.name)) d.archivedAt = '2026-12-01T00:00:00Z';
	});
	const player = () => user('u-dana');
	/** a related, shared entry the player can see, and its relation count */
	const related = () => data.relations.find((r) => r.campaignId === null && r.visibility === 'members' && canViewRelation(data, player(), tide(), r))!;
	const sidebarHas = (who: User, id: string) => {
		const t = sidebarTree(data, who, tide());
		const walk = (fs: typeof t.folders): boolean => fs.some((f) => f.entries.some((e) => e.id === id) || walk(f.children));
		return walk(t.folders) || t.loose.some((e) => e.id === id);
	};

	it('a move into a restricted directory hides the entry, its relations and its sidebar row from players', () => {
		const r = related();
		const id = entry(r.fromId).id;
		const before = visibleRelationCount(data, player(), tide());
		const secret = createDirectory(data, W, 'u-ines', null, input('Sealed'), { private: true });
		if ('error' in secret) throw new Error(secret.error);
		updatePagePlacement(data, 'u-ines', id, { directoryId: secret.id });
		expect(canViewRelation(data, player(), tide(), r)).toBe(false);
		expect(visibleRelationCount(data, player(), tide())).toBeLessThan(before);
		expect(sidebarHas(player(), id)).toBe(false);
		withPlayerPreview([tide().id], () => expect(sidebarHas(user('u-ines'), id)).toBe(false));
		expect(sidebarHas(user('u-ines'), id)).toBe(true);
		for (const v of viewers) expectSameAsBefore(v);
	});

	it('archiving a directory hides its entries from players until it is restored', () => {
		const shelf = createDirectory(data, W, 'u-ines', null, input('Shelf'));
		if ('error' in shelf) throw new Error(shelf.error);
		const r = related();
		updatePagePlacement(data, 'u-ines', r.toId, { directoryId: shelf.id });
		const count = visibleRelationCount(data, player(), tide());
		expect(sidebarHas(player(), r.toId)).toBe(true);
		setArchived(shelf.id, 'u-ines', true);
		expect(sidebarHas(player(), r.toId)).toBe(false);
		expect(visibleRelationCount(data, player(), tide())).toBeLessThan(count);
		for (const v of viewers) expectSameAsBefore(v);
		setArchived(shelf.id, 'u-ines', false);
		expect(sidebarHas(player(), r.toId)).toBe(true);
		expect(visibleRelationCount(data, player(), tide())).toBe(count);
	});

	it('a visibility downgrade, a delete and a restore reach counts and the tree at once', () => {
		const r = related();
		const id = r.fromId;
		const count = visibleRelationCount(data, player(), tide());
		store.mutate((d) => (d.entries.find((e) => e.id === id)!.visibility = 'gm'));
		expect(visibleRelationCount(data, player(), tide())).toBeLessThan(count);
		expect(visibleEntries(data, player(), tide()).some((e) => e.id === id)).toBe(false);
		for (const v of viewers) expectSameAsBefore(v);
		store.mutate((d) => (d.entries.find((e) => e.id === id)!.visibility = 'members'));
		expect(visibleRelationCount(data, player(), tide())).toBe(count);
		deleteEntry(tide(), user('u-ines'), id);
		expect(visibleRelationCount(data, user('u-ines'), tide())).toBe(relationsFor(data, user('u-ines'), tide()).length);
		expect(canViewRelation(data, user('u-ines'), tide(), r)).toBe(false);
		restoreEntry(tide(), user('u-ines'), id);
		expect(canViewRelation(data, user('u-ines'), tide(), r)).toBe(true);
		expect(visibleRelationCount(data, player(), tide())).toBe(count);
	});

	it('one tree per request: the shared copy follows a change made in between', () => {
		const c = tide();
		const visible = visibleEntries(data, user('u-ines'), c);
		const first = worldTree(data, user('u-ines'), c, null, visible);
		expect(worldTree(data, user('u-ines'), c, null, visible)).toEqual(first);
		const shelf = createDirectory(data, W, 'u-ines', null, input('Late shelf'));
		if ('error' in shelf) throw new Error(shelf.error);
		expect(ids(worldTree(data, user('u-ines'), c, null, visible))).toContain(shelf.id);
		const rootsFor = (u: User) => ids(refDirectoryTreeOf(data, W, visible, { open: new Set(data.directories.filter((d) => canViewDirectory(u, c, d.id)).map((d) => d.id)), closed: new Set() }).tree);
		// a player's tree for the same list is worked out for the player, not reused
		expect(ids(worldTree(data, player(), c, null, visible))).toEqual(rootsFor(player()));
		expect(ids(worldTree(data, user('u-ines'), c, null, visible))).toEqual(rootsFor(user('u-ines')));
	});
});

// ---------- Phase 4: the sidebar skeleton and its folders' entries ----------

describe('sidebar skeleton', () => {
	const folders = (t: ReturnType<typeof sidebarTree>) => {
		const out: ReturnType<typeof sidebarTree>['folders'] = [];
		const walk = (fs: typeof out) => fs.forEach((f) => (out.push(f), walk(f.children)));
		walk(t.folders);
		return out;
	};
	it.each(viewers.map((v) => [v.label, v] as const))('%s: counts and on-demand entries match the full tree', (_, v) => {
		v.run(() => {
			const who = v.who();
			const full = sidebarTree(data, who, tide());
			const skeleton = sidebarTree(data, who, tide(), undefined, { skeleton: true });
			expect(skeleton.loose).toEqual(full.loose);
			const all = folders(full);
			expect(folders(skeleton).map((f) => [f.id, f.count, f.entries.length])).toEqual(all.map((f) => [f.id, f.entries.length, 0]));
			const byId = sidebarEntries(data, who, tide(), all.map((f) => f.id));
			for (const f of all) expect(byId[f.id]).toEqual(f.entries);
		});
	});

	it('leaves out folders the viewer cannot see, and follows a change at once', () => {
		for (const d of data.directories) if (d.worldId === W && !d.parentId && ['Calendars', 'Events', 'Timelines'].includes(d.name)) d.archivedAt = '2026-12-01T00:00:00Z';
		const sealed = createDirectory(data, W, 'u-ines', null, (() => {
			const f = new FormData();
			f.set('name', 'Sealed shelf');
			const r = readDirectoryForm(f);
			if ('error' in r) throw new Error(r.error);
			return r;
		})(), { private: true });
		if ('error' in sealed) throw new Error(sealed.error);
		const page = data.entries.find((e) => e.worldId === W && e.visibility === 'members' && !e.deletedAt)!;
		updatePagePlacement(data, 'u-ines', page.id, { directoryId: sealed.id });
		expect(sidebarEntries(data, user('u-ines'), tide(), [sealed.id])[sealed.id].map((e) => e.id)).toContain(page.id);
		expect(sidebarEntries(data, user('u-dana'), tide(), [sealed.id])).toEqual({});
		withPlayerPreview([tide().id], () => expect(sidebarEntries(data, user('u-ines'), tide(), [sealed.id])).toEqual({}));
		store.mutate((d) => (d.directories.find((x) => x.id === sealed.id)!.permissions = { synced: false, overrides: [] }));
		expect(sidebarEntries(data, user('u-dana'), tide(), [sealed.id])[sealed.id].map((e) => e.id)).toContain(page.id);
	});
});

describe('backlinks ("Mentioned in")', () => {
	const ref = (entryId: string) => ({ type: 'paragraph', content: [{ type: 'ref', attrs: { entryId, label: null } }] });
	const setBody = (id: string, content: unknown[]) =>
		store.mutate((d) => {
			d.entries.find((e) => e.id === id)!.body = { type: 'doc', content } as Entry['body'];
		});
	const backlinks = (who: User, id: string) => ids(entryDetail(data, who, tide(), id)!.backlinks);
	/** a shared, non-session page both the GM and the player can see, other than `not` */
	const shared = (not?: string) => data.entries.find((e) => e.id !== not && e.kind !== 'session' && e.kind !== 'calendar' && inScope(e, tide()) && canView(player(), tide(), e))!;
	const player = () => user('u-dana');

	it('follow text changes, and keep GM secrets from players', () => {
		const target = shared();
		const source = shared(target.id);
		expect(backlinks(user('u-ines'), target.id)).not.toContain(source.id);
		setBody(source.id, [ref(target.id)]);
		expect(backlinks(user('u-ines'), target.id)).toContain(source.id);
		expect(backlinks(player(), target.id)).toContain(source.id);
		setBody(source.id, [{ type: 'secret', content: [ref(target.id)] }]);
		expect(backlinks(user('u-ines'), target.id)).toContain(source.id);
		expect(backlinks(player(), target.id)).not.toContain(source.id);
		withPlayerPreview([tide().id], () => expect(backlinks(user('u-ines'), target.id)).not.toContain(source.id));
		setBody(source.id, []);
		expect(backlinks(user('u-ines'), target.id)).not.toContain(source.id);
	});
});
