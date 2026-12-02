// The World directory: encyclopedia categories shown on the campaign website
// (presentation). Not the folder tree that pages live in; that is
// ./directories (data version 8). A category may list a page that lives in any
// directory, and one page may appear in many categories.

import { childrenOf, normalizeDirectory } from '#lib/home/directory';
import type { DirectoryNode } from '#lib/home/view';
import type { Campaign, DirectoryCategory, Entry, LedgerData, User, WorldDirectory } from '#lib/types';
import { roleIn, visibleEntries } from './access';
import { mutate } from './store';

// The world directory as one viewer may see it. Categories marked GM only are
// left out for players (with everything under them), and only entries the
// viewer can open are listed or counted.

export function directoryOf(campaign: Campaign): WorldDirectory {
	return normalizeDirectory(campaign.directory);
}

function canSeeCategory(campaign: Campaign, viewer: User, c: DirectoryCategory): boolean {
	return c.visibility === 'members' || roleIn(campaign, viewer) === 'gm';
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

export function saveDirectory(campaignId: string, input: unknown): WorldDirectory {
	const dir = normalizeDirectory(input);
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		c.directory = dir;
	});
	return dir;
}
