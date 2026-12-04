import type { DirectoryCategory, EntryKind, WorldDirectory } from '#lib/types';
import { ALL_KINDS, newId } from './registry';

// World directory model, shared by the server and the directory editor.
// Categories form a tree through parentId; their order among siblings is their
// order in the array. A category only references entries.

export const MAX_CATEGORIES = 200;
export const MAX_DEPTH = 5;

export const CATEGORY_ICONS = ['globe', 'pin', 'flag', 'user', 'scroll', 'book', 'hourglass', 'calendar', 'clock', 'dice', 'web', 'link', 'image', 'file', 'list', 'bookmark', 'palette', 'settings'];

const ID = /^[a-z0-9-]{1,80}$/i;
const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export function emptyDirectory(): WorldDirectory {
	return { enabled: false, title: 'World encyclopedia', showInSidebar: true, categories: [] };
}

export function normalizeDirectory(raw: unknown): WorldDirectory {
	const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<WorldDirectory>;
	const cats: DirectoryCategory[] = (Array.isArray(d.categories) ? d.categories : []).slice(0, MAX_CATEGORIES).map((c) => ({
		id: typeof c?.id === 'string' && ID.test(c.id) ? c.id : newId('cat'),
		parentId: typeof c?.parentId === 'string' && ID.test(c.parentId) ? c.parentId : null,
		name: s(c?.name, 80).trim() || 'Untitled category',
		icon: CATEGORY_ICONS.includes(c?.icon as string) ? (c.icon as string) : 'book',
		description: s(c?.description, 400),
		entryIds: Array.isArray(c?.entryIds) ? [...new Set(c.entryIds.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 500) : [],
		autoKinds: Array.isArray(c?.autoKinds) ? [...new Set(c.autoKinds.filter((k): k is EntryKind => ALL_KINDS.includes(k as EntryKind)))] : [],
		autoTags: Array.isArray(c?.autoTags) ? [...new Set(c.autoTags.map((t) => s(t, 40).trim().toLocaleLowerCase()).filter(Boolean))].slice(0, 20) : [],
		visibility: c?.visibility === 'gm' ? 'gm' : 'members'
	}));
	// Drop duplicate ids, parents that don't exist, and cycles (a category can't sit inside itself).
	const seen = new Set<string>();
	const unique = cats.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
	const byId = new Map(unique.map((c) => [c.id, c]));
	for (const c of unique) {
		if (c.parentId && !byId.has(c.parentId)) c.parentId = null;
		let p = c.parentId;
		let depth = 0;
		while (p) {
			if (p === c.id || ++depth > MAX_DEPTH) {
				c.parentId = null;
				break;
			}
			p = byId.get(p)?.parentId ?? null;
		}
	}
	return {
		enabled: d.enabled === true,
		title: s(d.title, 80).trim() || 'World encyclopedia',
		showInSidebar: d.showInSidebar !== false,
		categories: unique
	};
}

export function childrenOf(dir: WorldDirectory, parentId: string | null): DirectoryCategory[] {
	return dir.categories.filter((c) => c.parentId === parentId);
}

/** A starting tree, organised the way a world encyclopedia usually is. Every category starts empty or filled by kind. */
export function starterDirectory(): WorldDirectory {
	const cats: DirectoryCategory[] = [];
	const add = (name: string, icon: string, parentId: string | null, description = '', autoKinds: EntryKind[] = []) => {
		const c: DirectoryCategory = { id: newId('cat'), parentId, name, icon, description, entryIds: [], autoKinds, autoTags: [], visibility: 'members' };
		cats.push(c);
		return c.id;
	};
	const geo = add('Geography', 'globe', null, 'Lands, seas and the places people live.');
	add('Regions', 'pin', geo);
	add('Settlements', 'pin', geo, '', ['location']);
	const hist = add('History', 'hourglass', null, 'How the world came to be as it is.');
	add('Eras', 'calendar', hist, '', ['calendar']);
	add('Historical events', 'clock', hist, '', ['event']);
	const people = add('People', 'user', null, 'Who matters, and who they answer to.');
	add('Characters', 'user', people, '', ['character']);
	add('Organizations', 'flag', people, '', ['faction']);
	const culture = add('Culture', 'scroll', null, 'Beliefs, languages and customs.');
	add('Religions', 'book', culture);
	add('Languages', 'scroll', culture);
	add('Technology and magic', 'settings', null, 'What can be built, and what can be summoned.');
	return { enabled: true, title: 'World encyclopedia', showInSidebar: true, categories: cats };
}
