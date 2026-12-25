// The World: how the folder tree (./directories, managed in Campaign
// settings → Directory Manager) is presented inside the campaign: the World
// section of the sidebar, the /w pages, the directory selector in the entry
// editor, and the homepage builder's directory blocks.
//
// Legacy: before the single-campaign release a campaign could also keep
// "World directory" encyclopedia categories (Campaign.directory), a separate
// list of references to entries. That editor is gone; the data is kept as it
// was, and a homepage block or link that still names a category id keeps
// resolving through the legacy functions at the bottom of this file.

import { childrenOf, normalizeDirectory } from '#lib/home/directory';
import type { DirectoryNode } from '#lib/home/view';
import { KINDS, type IconName } from '#lib/nav';
import type { Campaign, Directory, DirectoryCategory, Entry, EntryKind, LedgerData, User, WorldDirectory } from '#lib/types';
import { canViewDirectory, isPublicViewer, may, visibleEntries } from './access';
import { directoryPath, directoryTreeOf, sortByName, type DirNode } from './directories';
import { generation, mutate } from './store';

/** Icons a directory can have. */
/** Kinds with their own sidebar groups (Time, Sessions): listed in the World only when filed in a directory. */
export const OWN_GROUP_KINDS: EntryKind[] = ['session', 'calendar', 'event', 'timeline'];


/** May this viewer open this directory? View Directory there, and View GM-only Content when it is archived. */
export function canSeeFolder(campaign: Campaign, viewer: User, d: Directory): boolean {
	if (d.worldId !== campaign.worldId) return false;
	return canViewDirectory(viewer, campaign, d.id);
}

/** A directory by id, address or old address, if this viewer may open it. */
export function findFolder(data: LedgerData, viewer: User, campaign: Campaign, key: string): Directory | null {
	const w = campaign.worldId;
	const d =
		data.directories.find((x) => x.worldId === w && x.id === key) ??
		data.directories.find((x) => x.worldId === w && x.slug === key) ??
		(() => {
			const r = data.slugRedirects.find((x) => x.worldId === w && x.type === 'directory' && x.slug === key);
			return r ? data.directories.find((x) => x.id === r.targetId) : undefined;
		})();
	return d && canSeeFolder(campaign, viewer, d) ? d : null;
}

/** Entries filed directly in one directory (null: unfiled, at the World root), A to Z. */
export function folderEntries(folderId: string | null, visible: Entry[]): Entry[] {
	return sortByName(visible.filter((e) => (e.directoryId ?? null) === folderId));
}

const toNode = (n: DirNode): DirectoryNode => ({
	id: n.id,
	name: n.name,
	icon: n.icon,
	description: n.description,
	count: n.pages.length,
	total: n.total,
	gmOnly: n.gmOnly,
	children: n.children.map(toNode)
});

// The tree for one list of visible entries, shared by the calls a request
// makes with that list (a directory page asks for its own branch and for the
// whole tree) and by later requests that see exactly the same entries. A hit
// needs the same ledger generation, world and GM flag, and a list holding the
// same entry objects in the same order, so another viewer with other entries
// never sees it. A few lists are kept per world and role (players can differ).
// Callers copy the nodes, never edit them.
type TreeHit = { gen: number; data: LedgerData; visible: Entry[]; result: ReturnType<typeof directoryTreeOf> };
const trees = new Map<string, TreeHit[]>();
let treesGen = -1;
const TREES_PER_KEY = 4;

const sameList = (a: Entry[], b: Entry[]) => {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
};

function sharedTree(data: LedgerData, viewer: User, campaign: Campaign, visible: Entry[]) {
	const open = data.directories.filter((d) => canSeeFolder(campaign, viewer, d)).map((d) => d.id);
	// viewers who can open the same directories share a tree
	const key = `${campaign.worldId}\u0000${open.join()}`;
	const gen = generation();
	if (treesGen !== gen) (trees.clear(), (treesGen = gen));
	let list = trees.get(key);
	if (list && list.some((h) => h.gen !== gen || h.data !== data)) list = list.filter((h) => h.gen === gen && h.data === data);
	const hit = list?.find((h) => sameList(h.visible, visible));
	if (hit) return hit.result;
	const result = directoryTreeOf(data, campaign.worldId, visible, { open: new Set(open) });
	trees.set(key, [{ gen, data, visible, result }, ...(list ?? [])].slice(0, TREES_PER_KEY));
	return result;
}

function folderTree(data: LedgerData, viewer: User, campaign: Campaign, visible: Entry[]): DirNode[] {
	return sharedTree(data, viewer, campaign, visible).tree;
}

function findNode(nodes: DirNode[], id: string): DirNode | null {
	for (const n of nodes) {
		if (n.id === id) return n;
		const hit = findNode(n.children, id);
		if (hit) return hit;
	}
	return null;
}

/**
 * The World's directories as one viewer may see them, from the top or from
 * inside one directory. A legacy category id falls back to the old categories.
 */
export function worldTree(data: LedgerData, viewer: User, campaign: Campaign, rootId: string | null = null, visible = visibleEntries(data, viewer, campaign)): DirectoryNode[] {
	if (rootId && !data.directories.some((d) => d.id === rootId && d.worldId === campaign.worldId) && legacyCategoryIds(campaign).has(rootId))
		return directoryTree(data, viewer, campaign, rootId, visible);
	const tree = folderTree(data, viewer, campaign, visible);
	if (!rootId) return tree.map(toNode);
	return findNode(tree, rootId)?.children.map(toNode) ?? [];
}

// ---------- the World section of the sidebar ----------

export interface SidebarEntry {
	id: string;
	/** the unique identifier, the entry's address */
	slug: string;
	name: string;
	icon: IconName;
	gmOnly: boolean;
}
export interface SidebarFolder {
	id: string;
	slug: string;
	name: string;
	icon: string;
	color: string | null;
	gmOnly: boolean;
	children: SidebarFolder[];
	/** empty in the skeleton the layout sends: sidebarEntries() gives them when the folder is opened */
	entries: SidebarEntry[];
	/** entries filed directly here that this viewer may open */
	count: number;
}

/**
 * Directories in their hand order, sub-directories before entries, entries A
 * to Z. Only what the viewer may open. Unfiled entries sit at the World root,
 * except kinds that have their own sidebar group.
 */
export function sidebarTree(
	data: LedgerData,
	viewer: User,
	campaign: Campaign,
	visible = visibleEntries(data, viewer, campaign),
	opts: { skeleton?: boolean } = {}
): { folders: SidebarFolder[]; loose: SidebarEntry[] } {
	const { tree, loose } = sharedTree(data, viewer, campaign, visible);
	const folder = (n: DirNode): SidebarFolder => ({
		id: n.id,
		slug: n.slug,
		name: n.name,
		icon: n.icon,
		color: n.color,
		gmOnly: n.gmOnly,
		children: n.children.map(folder),
		entries: opts.skeleton ? [] : n.pages.map(sidebarEntry),
		count: n.pages.length
	});
	return { folders: tree.map(folder), loose: loose.filter((p) => !OWN_GROUP_KINDS.includes(p.kind)).map(sidebarEntry) };
}

const sidebarEntry = (p: DirNode['pages'][number]): SidebarEntry => ({ id: p.id, slug: p.slug, name: p.name, icon: KINDS[p.kind].icon, gmOnly: p.gmOnly });

/** At most this many folders' entries per request (the sidebar asks for the ones open). */
export const SIDEBAR_FOLDERS_MAX = 64;

/**
 * The entries of some sidebar folders, exactly as the full sidebar tree would
 * list them (same visibility, same order). Folders this viewer can't see in
 * the sidebar are left out, as if they didn't exist.
 */
export function sidebarEntries(data: LedgerData, viewer: User, campaign: Campaign, ids: string[], visible = visibleEntries(data, viewer, campaign)): Record<string, SidebarEntry[]> {
	const want = new Set(ids.slice(0, SIDEBAR_FOLDERS_MAX));
	const out: Record<string, SidebarEntry[]> = {};
	const walk = (nodes: DirNode[]) => {
		for (const n of nodes) {
			if (want.has(n.id)) out[n.id] = n.pages.map(sidebarEntry);
			walk(n.children);
		}
	};
	walk(sharedTree(data, viewer, campaign, visible).tree);
	return out;
}

// ---------- the directory selector ----------

export interface FolderOption {
	/** '' is the World root (unfiled) */
	id: string;
	/** the full path, "Places / Harbours" */
	path: string;
	depth: number;
	archived: boolean;
}

/** Every directory this viewer may file an entry in, in tree order, with its full path. */
export function folderOptions(data: LedgerData, viewer: User, campaign: Campaign): FolderOption[] {
	const all = data.directories.filter((d) => d.worldId === campaign.worldId);
	const out: FolderOption[] = [];
	const walk = (parentId: string | null, trail: string[], depth: number) => {
		if (depth > 40) return;
		for (const d of all.filter((x) => x.parentId === parentId).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))) {
			// one they can't open is left out of the path, but what is inside it may still be theirs
			if (!canSeeFolder(campaign, viewer, d)) {
				walk(d.id, trail, depth);
				continue;
			}
			const path = [...trail, d.name];
			out.push({ id: d.id, path: path.join(' / '), depth, archived: !!d.archivedAt });
			walk(d.id, path, depth + 1);
		}
	};
	walk(null, [], 0);
	return out;
}

/** "World / Places / Harbours" for an entry's directory. */
export function folderTrail(data: LedgerData, directoryId: string | null): { id: string; slug: string; name: string }[] {
	return directoryPath(data, directoryId).map((d) => ({ id: d.id, slug: d.slug, name: d.name }));
}

// ---------- legacy encyclopedia categories (read only) ----------

function legacyCategoryIds(campaign: Campaign): Set<string> {
	const dir = directoryOf(campaign);
	return new Set(dir.enabled ? dir.categories.map((c) => c.id) : []);
}

/** A legacy category this viewer may see, when the old directory was switched on. */
export function legacyCategory(campaign: Campaign, viewer: User, id: string): DirectoryCategory | null {
	const dir = directoryOf(campaign);
	return dir.enabled ? (visibleCategories(campaign, viewer, dir).find((c) => c.id === id) ?? null) : null;
}

export function directoryOf(campaign: Campaign): WorldDirectory {
	return normalizeDirectory(campaign.directory);
}

function canSeeCategory(campaign: Campaign, viewer: User, c: DirectoryCategory): boolean {
	return !isPublicViewer(viewer) && (c.visibility === 'members' || may(viewer, campaign, 'view_hidden'));
}

/** Categories this viewer can see: a hidden parent hides its whole branch. */
export function visibleCategories(campaign: Campaign, viewer: User, dir = directoryOf(campaign)): DirectoryCategory[] {
	const byId = new Map(dir.categories.map((c) => [c.id, c]));
	const ok = (c: DirectoryCategory): boolean => canSeeCategory(campaign, viewer, c) && (!c.parentId || ok(byId.get(c.parentId)!));
	return dir.categories.filter(ok);
}

/** Entries in one category (hand-picked first, in order, then the automatic ones A to Z). */
export function categoryEntries(cat: DirectoryCategory, visible: Entry[], byId?: Map<string, Entry>): Entry[] {
	const map = byId ?? new Map(visible.map((e) => [e.id, e]));
	const manual = cat.entryIds.map((id) => map.get(id)).filter((e): e is Entry => !!e);
	if (!cat.autoKinds.length && !cat.autoTags.length) return manual;
	const have = new Set(manual.map((e) => e.id));
	const auto = visible
		.filter((e) => !have.has(e.id) && (cat.autoKinds.includes(e.kind) || (e.tags ?? []).some((t) => cat.autoTags.includes(t.toLocaleLowerCase()))))
		.sort((a, b) => a.name.localeCompare(b.name));
	return [...manual, ...auto];
}

export function directoryTree(data: LedgerData, viewer: User, campaign: Campaign, rootId: string | null = null, visible = visibleEntries(data, viewer, campaign)): DirectoryNode[] {
	const dir = directoryOf(campaign);
	const cats = visibleCategories(campaign, viewer, dir);
	const allowed = new Set(cats.map((c) => c.id));
	const byId = new Map(visible.map((e) => [e.id, e]));
	const build = (parentId: string | null): DirectoryNode[] =>
		childrenOf(dir, parentId)
			.filter((c) => allowed.has(c.id))
			.map((c) => {
				const children = build(c.id);
				const own = categoryEntries(c, visible, byId);
				const all = new Set(own.map((e) => e.id));
				const collect = (nodes: DirectoryNode[]) => {
					for (const n of nodes) {
						const cat = cats.find((x) => x.id === n.id)!;
						for (const e of categoryEntries(cat, visible, byId)) all.add(e.id);
						collect(n.children);
					}
				};
				collect(children);
				return { id: c.id, name: c.name, icon: c.icon, description: c.description, count: own.length, total: all.size, gmOnly: c.visibility === 'gm', children };
			});
	return build(rootId);
}

/** Breadcrumb from the top of the directory to this category. */
export function categoryPath(dir: WorldDirectory, id: string): DirectoryCategory[] {
	const byId = new Map(dir.categories.map((c) => [c.id, c]));
	const path: DirectoryCategory[] = [];
	let c = byId.get(id);
	while (c && path.length < 10) {
		path.unshift(c);
		c = c.parentId ? byId.get(c.parentId) : undefined;
	}
	return path;
}

/** Kept for imports and tests of legacy data; nothing in the app edits categories any more. */
export function saveDirectory(campaignId: string, input: unknown): WorldDirectory {
	const dir = normalizeDirectory(input);
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		c.directory = dir;
	});
	return dir;
}
