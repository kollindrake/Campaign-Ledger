import { KINDS } from '#lib/nav';
import { docFromShorthand } from '#lib/richtext';
import { resolveTitleLinks, type LinkTarget } from '#lib/wikilinks';
import { SLUG_RE, uniqueSlug } from '#lib/slug';
import type { Directory, DirectoryOverride, DirectorySort, Entry, EntryKind, LedgerData, User } from '#lib/types';
import { bit, EVERYONE_ID, maskOf, permissionsIn } from '#lib/permissions';
import { everyoneSeesDirectory } from './access';
import { applyOverrides, cloneOverrides, directoriesById, effectiveOverrides, everyoneRole, permissionsAfterMove, roleMask, rolesOf } from './auth/roles';
import { rememberSlug } from './pages';
import { db, mutate } from './store';
import { emptyDoc } from './worldify';

// Directories: the folder tree of a world's knowledge base (data version 8).
// A directory is a record, not a path. Pages point at it by id, so renaming,
// moving or archiving a directory never changes a page's id, slug, links,
// relations or bookmarks. Who may do what in one is in its permissions (see
// ./auth/roles): its own overrides, or its parent's while it is synced.

export const DIR_NAME_MAX = 80;
export const DIR_DESCRIPTION_MAX = 400;
export const DIR_LANDING_MAX = 20_000;
export const DIR_DEPTH_MAX = 32;
/**
 * At most this many live (not archived) directories at the top level, and at
 * most this many directly inside any one directory. Enforced here, so every
 * route that creates, moves or restores a directory is covered. A ledger that
 * already has more (from before the limit) keeps them all; it just can't add
 * to that level until someone tidies it up.
 */
export const DIR_CHILD_MAX = 6;
export const DIRECTORY_SORTS: { value: DirectorySort; label: string }[] = [
	{ value: 'manual', label: 'By hand' },
	{ value: 'name', label: 'Name, A to Z' },
	{ value: 'updated', label: 'Recently updated first' },
	{ value: 'created', label: 'Newest first' }
];

export function directoriesOf(data: LedgerData, worldId: string): Directory[] {
	return data.directories.filter((d) => d.worldId === worldId);
}

export function childDirectories(data: LedgerData, worldId: string, parentId: string | null, includeArchived = false): Directory[] {
	return directoriesOf(data, worldId)
		.filter((d) => d.parentId === parentId && (includeArchived || !d.archivedAt))
		.sort((a, b) => a.order - b.order || DEFAULT_ORDER.compare(a.name, b.name));
}

/** Live directories directly under a parent (the top level for null). */
export function liveChildCount(data: LedgerData, worldId: string, parentId: string | null, exceptId?: string): number {
	return data.directories.filter((d) => d.worldId === worldId && d.parentId === parentId && !d.archivedAt && d.id !== exceptId).length;
}

/** Why nothing more can go at this level, or null when there is room. */
export function levelFull(data: LedgerData, worldId: string, parentId: string | null, exceptId?: string): string | null {
	if (liveChildCount(data, worldId, parentId, exceptId) < DIR_CHILD_MAX) return null;
	const parent = parentId ? data.directories.find((d) => d.id === parentId) : null;
	return parent
		? `“${parent.name}” already has ${DIR_CHILD_MAX} directories inside it. Move, archive or delete one first.`
		: `The World already has ${DIR_CHILD_MAX} top-level directories. Move, archive or delete one first.`;
}

// Reused collators. `x.localeCompare(y, locales, options)` builds a collator
// on every call, which dominated page loads on large ledgers; a collator made
// once with the same (default) locale and options compares identically.
/** Same as localeCompare(…, undefined, { sensitivity: 'base' }): case and accents ignored. */
const NAME_ORDER = new Intl.Collator(undefined, { sensitivity: 'base' });
/** Same as a plain localeCompare(…). */
export const DEFAULT_ORDER = new Intl.Collator();

/** Pages are always listed by name, A to Z (directories keep their hand order). Equal names keep id order. */
export function sortByName(pages: Entry[]): Entry[] {
	return [...pages].sort((a, b) => NAME_ORDER.compare(a.name, b.name) || DEFAULT_ORDER.compare(a.id, b.id));
}

/** Pages in one directory, in the directory's own order. */
export function sortPages(dir: Pick<Directory, 'sort'> | null, pages: Entry[]): Entry[] {
	const by = dir?.sort ?? 'name';
	const name = (a: Entry, b: Entry) => DEFAULT_ORDER.compare(a.name, b.name);
	return [...pages].sort((a, b) =>
		by === 'manual'
			? (a.order ?? 1e9) - (b.order ?? 1e9) || name(a, b)
			: by === 'updated'
				? b.updatedAt.localeCompare(a.updatedAt) || name(a, b)
				: by === 'created'
					? b.createdAt.localeCompare(a.createdAt) || name(a, b)
					: name(a, b)
	);
}

/** Root first: the directory and every parent above it. */
export function directoryPath(data: LedgerData, id: string | null): Directory[] {
	const byId = new Map(data.directories.map((d) => [d.id, d]));
	const out: Directory[] = [];
	for (let d = id ? byId.get(id) : undefined, n = 0; d && n < DIR_DEPTH_MAX * 2; n++, d = d.parentId ? byId.get(d.parentId) : undefined) out.unshift(d);
	return out;
}

/** Ids of a directory and everything below it. */
export function subtreeIds(data: LedgerData, id: string): Set<string> {
	const out = new Set([id]);
	let grew = true;
	while (grew) {
		grew = false;
		for (const d of data.directories) if (d.parentId && out.has(d.parentId) && !out.has(d.id)) (out.add(d.id), (grew = true));
	}
	return out;
}

export function directoryBySlug(data: LedgerData, worldId: string, slug: string): { dir: Directory; redirected: boolean } | null {
	const live = data.directories.find((d) => d.worldId === worldId && d.slug === slug);
	if (live) return { dir: live, redirected: false };
	const r = data.slugRedirects.find((x) => x.worldId === worldId && x.type === 'directory' && x.slug === slug);
	const target = r && data.directories.find((d) => d.id === r.targetId);
	return target ? { dir: target, redirected: true } : null;
}

/** Directories as a flat, indented list for <select>s, root first. */
export function directoryOptions(data: LedgerData, worldId: string, exclude?: Set<string>) {
	const all = directoriesOf(data, worldId);
	const out: { id: string; label: string; archived: boolean }[] = [];
	const walk = (parentId: string | null, depth: number) => {
		for (const d of all.filter((x) => x.parentId === parentId).sort((a, b) => a.order - b.order)) {
			if (exclude?.has(d.id)) continue;
			out.push({ id: d.id, label: `${'  '.repeat(depth)}${depth ? '└ ' : ''}${d.name}`, archived: !!d.archivedAt });
			walk(d.id, depth + 1);
		}
	};
	walk(null, 0);
	return out;
}

// ---------- tree view model ----------

export interface DirNode {
	id: string;
	name: string;
	slug: string;
	icon: string;
	color: string | null;
	description: string;
	/** members with no roles can't open it */
	gmOnly: boolean;
	/** follows its parent's permissions */
	synced: boolean;
	archived: boolean;
	sort: DirectorySort;
	defaultKind: EntryKind | null;
	pages: { id: string; name: string; slug: string; kind: EntryKind; gmOnly: boolean; campaignId: string | null; parentId: string | null }[];
	children: DirNode[];
	/** pages here and below */
	total: number;
}

/**
 * The directory tree with the pages `visible` allows and the directories in
 * `open`. A directory the viewer can't open is left out; ones inside it that
 * they can open move up to the nearest directory they can, so its name is
 * never given away.
 */
export function directoryTreeOf(data: LedgerData, worldId: string, visible: Entry[], opts: { open: ReadonlySet<string>; includeArchived?: boolean }): { tree: DirNode[]; loose: DirNode['pages'] } {
	const pageRow = (e: Entry) => ({ id: e.id, name: e.name, slug: e.slug, kind: e.kind, gmOnly: e.visibility === 'gm', campaignId: e.campaignId, parentId: e.parentId });
	const dirIds = new Set(data.directories.map((d) => d.id));
	const byDir = new Map<string | null, Entry[]>();
	for (const e of visible) {
		const k = e.directoryId && dirIds.has(e.directoryId) ? e.directoryId : null;
		(byDir.get(k) ?? byDir.set(k, []).get(k)!).push(e);
	}
	// each level's directories, in the same order childDirectories gives
	const archivedToo = !!opts.includeArchived;
	const byParent = new Map<string | null, Directory[]>();
	for (const d of data.directories)
		if (d.worldId === worldId && (archivedToo || !d.archivedAt)) (byParent.get(d.parentId) ?? byParent.set(d.parentId, []).get(d.parentId)!).push(d);
	for (const list of byParent.values()) list.sort((a, b) => a.order - b.order || DEFAULT_ORDER.compare(a.name, b.name));
	// the directories shown at a level: open ones, and what is open inside closed ones
	const shown = (parentId: string | null, depth: number): Directory[] =>
		depth > DIR_DEPTH_MAX ? [] : (byParent.get(parentId) ?? []).flatMap((d) => (opts.open.has(d.id) ? [d] : shown(d.id, depth + 1)));
	const build = (parentId: string | null, depth: number): DirNode[] =>
		depth > DIR_DEPTH_MAX
			? []
			: shown(parentId, depth).map((d) => {
					const children = build(d.id, depth + 1);
					const pages = sortByName(byDir.get(d.id) ?? []).map(pageRow);
					return {
						id: d.id,
						name: d.name,
						slug: d.slug,
						icon: d.icon,
						color: d.color,
						description: d.description,
						gmOnly: !everyoneSeesDirectory(d.id),
						synced: !!d.parentId && d.permissions?.synced !== false,
						archived: !!d.archivedAt,
						sort: d.sort,
						defaultKind: d.defaultKind,
						pages,
						children,
						total: pages.length + children.reduce((n, c) => n + c.total, 0)
					};
				});
	return { tree: build(null, 0), loose: sortByName(byDir.get(null) ?? []).map(pageRow) };
}

// ---------- forms ----------

export interface DirectoryInput {
	name: string;
	slug: string | null;
	icon: string;
	color: string | null;
	description: string;
	defaultKind: EntryKind | null;
	sort: DirectorySort;
	showIndex: boolean;
	/** only when the form has the field */
	defaultTemplateId?: string | null;
}

const COLOR_RE = /^#[0-9a-f]{6}$/i;

export function readDirectoryForm(form: FormData): DirectoryInput | { error: string } {
	const s = (k: string) => String(form.get(k) ?? '').trim();
	const name = s('name').replace(/\s+/g, ' ');
	if (!name) return { error: 'Give the directory a name.' };
	if (name.length > DIR_NAME_MAX) return { error: `Keep the name under ${DIR_NAME_MAX} characters.` };
	const description = s('description').replace(/\s+/g, ' ');
	if (description.length > DIR_DESCRIPTION_MAX) return { error: `Keep the description under ${DIR_DESCRIPTION_MAX} characters.` };
	const slugRaw = s('slug').toLowerCase();
	if (slugRaw && (!SLUG_RE.test(slugRaw) || slugRaw.length > 80)) return { error: 'Use lowercase letters, digits and dashes for the address.' };
	const color = s('color');
	if (color && !COLOR_RE.test(color)) return { error: 'Pick a colour like #3f7486.' };
	const kind = s('defaultKind');
	const sort = DIRECTORY_SORTS.find((x) => x.value === s('sort'))?.value ?? 'name';
	// a Lucide id from the icon picker (or an older Campaign Ledger name)
	const icon = s('icon').slice(0, 48) || 'folder';
	return {
		name,
		slug: slugRaw || null,
		icon: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(icon) ? icon : 'folder',
		color: color ? color.toLowerCase() : null,
		description,
		defaultKind: kind in KINDS ? (kind as EntryKind) : null,
		sort,
		// a hidden 'false' followed by the checkbox: checked sends both
		showIndex: form.getAll('showIndex').length ? form.getAll('showIndex').some((v) => v === 'on' || v === 'true') : true,
		...(form.has('defaultTemplateId') ? { defaultTemplateId: s('defaultTemplateId') || null } : {})
	};
}

// ---------- mutations ----------

type Result<T> = T | { error: string };

function validParent(data: LedgerData, worldId: string, parentId: string | null, selfId?: string): string | null {
	if (!parentId) return null;
	const p = data.directories.find((d) => d.id === parentId);
	if (!p || p.worldId !== worldId) return 'That parent directory is not in this world.';
	if (selfId && subtreeIds(data, selfId).has(parentId)) return 'A directory cannot move inside itself or one of its subdirectories.';
	if (directoryPath(data, parentId).length >= DIR_DEPTH_MAX) return `Directories nest up to ${DIR_DEPTH_MAX} levels deep.`;
	return null;
}

const VIEW = bit('view_directory');
const HIDDEN = bit('view_hidden');

/**
 * `base` with the directory closed to members without a role: @everyone is
 * denied View Directory, and each role that could already read GM-only
 * content here is allowed it. "Private" on a new directory uses this.
 */
export function privateOverrides(data: LedgerData, base: readonly DirectoryOverride[]): DirectoryOverride[] {
	const out = cloneOverrides(base);
	const at = (id: string) => {
		let o = out.find((x) => x.type === 'role' && x.id === id);
		if (!o) out.push((o = { type: 'role', id, allow: [], deny: [] }));
		return o;
	};
	for (const r of rolesOf(data)) {
		if (r.id === EVERYONE_ID) continue;
		const m = roleMask(data, r, base);
		if (!(m & VIEW) || !(m & HIDDEN)) continue;
		const o = at(r.id);
		o.allow = permissionsIn(maskOf(o.allow) | VIEW);
	}
	const e = at(EVERYONE_ID);
	e.allow = permissionsIn(maskOf(e.allow) & ~VIEW);
	e.deny = permissionsIn(maskOf(e.deny) | VIEW);
	return out;
}

/** A new directory follows its parent, or is private: closed to members without a role that reads GM-only content. `planned`: directories being made in the same change. */
export function newDirectoryPermissions(data: LedgerData, parentId: string | null, isPrivate: boolean, planned: readonly Directory[] = []): NonNullable<Directory['permissions']> {
	const byId = directoriesById(data);
	for (const d of planned) byId.set(d.id, d);
	const parent = parentId ? byId.get(parentId) : undefined;
	const base = parent ? effectiveOverrides(parent, byId) : [];
	const everyone = applyOverrides(maskOf(everyoneRole(data)?.permissions), base, { userId: null, roleIds: new Set() });
	// a parent that is private already keeps it private
	if (!isPrivate || (parent && !(everyone & VIEW))) return { synced: !!parentId, overrides: [] };
	return { synced: false, overrides: privateOverrides(data, base) };
}

export function createDirectory(data: LedgerData, worldId: string, actorId: string, parentId: string | null, input: DirectoryInput, opts: { private?: boolean } = {}): Result<Directory> {
	const bad = validParent(data, worldId, parentId) ?? levelFull(data, worldId, parentId);
	if (bad) return { error: bad };
	const taken = (s: string) => data.directories.some((d) => d.worldId === worldId && d.slug === s);
	if (input.slug && taken(input.slug)) return { error: `Another directory in this world already uses “${input.slug}”.` };
	const now = new Date().toISOString();
	const dir: Directory = {
		id: `d-${crypto.randomUUID().slice(0, 8)}`,
		worldId,
		parentId,
		name: input.name,
		slug: input.slug ?? uniqueSlug(input.name, taken),
		icon: input.icon,
		color: input.color,
		description: input.description,
		landing: emptyDoc(),
		showIndex: input.showIndex,
		sort: input.sort,
		order: childDirectories(data, worldId, parentId, true).reduce((m, d) => Math.max(m, d.order), -1) + 1,
		defaultKind: input.defaultKind,
		permissions: newDirectoryPermissions(data, parentId, !!opts.private),
		archivedAt: null,
		createdAt: now,
		updatedAt: now,
		updatedBy: actorId
	};
	mutate((d) => {
		d.directories.push(dir);
		// a new slug owns its address: drop an old redirect that used it
		d.slugRedirects = d.slugRedirects.filter((r) => !(r.worldId === worldId && r.type === 'directory' && r.slug === dir.slug));
	});
	return structuredClone(dir);
}

export function updateDirectory(data: LedgerData, id: string, actorId: string, input: DirectoryInput): Result<Directory> {
	const dir = data.directories.find((d) => d.id === id);
	if (!dir) return { error: 'That directory no longer exists.' };
	const slug = input.slug ?? dir.slug;
	if (slug !== dir.slug && data.directories.some((d) => d.worldId === dir.worldId && d.slug === slug && d.id !== id))
		return { error: `Another directory in this world already uses “${slug}”.` };
	if (input.defaultTemplateId) {
		const t = data.templates.find((x) => x.id === input.defaultTemplateId);
		if (!t || t.worldId !== dir.worldId) return { error: 'That template is not in this world.' };
		if (input.defaultKind && t.kind !== input.defaultKind) return { error: `“${t.name}” is for another kind of page than this directory’s default.` };
	}
	return mutate((d) => {
		const x = d.directories.find((y) => y.id === id)!;
		if (slug !== x.slug) rememberSlug(d, x.worldId, 'directory', x.slug, slug, x.id);
		Object.assign(x, { ...input, slug, updatedAt: new Date().toISOString(), updatedBy: actorId });
		return structuredClone(x);
	});
}

/**
 * Move under another parent (or to the top), placed before `beforeId` or last.
 * A synced directory follows its new parent when the actor may change its
 * permissions, and otherwise keeps the ones it had (see permissionsAfterMove).
 */
export function moveDirectory(data: LedgerData, id: string, actor: User, parentId: string | null, beforeId: string | null = null): Result<Directory> {
	const dir = data.directories.find((d) => d.id === id);
	if (!dir) return { error: 'That directory no longer exists.' };
	const bad = validParent(data, dir.worldId, parentId, id);
	if (bad) return { error: bad };
	// reordering inside the same parent is always allowed; moving in needs room
	if (parentId !== dir.parentId && !dir.archivedAt) {
		const full = levelFull(data, dir.worldId, parentId, id);
		if (full) return { error: full };
	}
	return mutate((d) => {
		const x = d.directories.find((y) => y.id === id)!;
		x.permissions = permissionsAfterMove(d, actor, x, parentId);
		x.parentId = parentId;
		const siblings = childDirectories(d, x.worldId, parentId, true).filter((s) => s.id !== id);
		const at = beforeId ? siblings.findIndex((s) => s.id === beforeId) : -1;
		siblings.splice(at < 0 ? siblings.length : at, 0, x);
		siblings.forEach((s, i) => (s.order = i));
		x.updatedAt = new Date().toISOString();
		x.updatedBy = actor.id;
		return structuredClone(x);
	});
}

/** Set the order of a parent's subdirectories (ids not listed keep their relative order after the listed ones). */
export function reorderDirectories(data: LedgerData, worldId: string, parentId: string | null, ids: string[]) {
	const pos = new Map(ids.map((x, i) => [x, i]));
	mutate((d) => {
		childDirectories(d, worldId, parentId, true)
			.sort((a, b) => (pos.get(a.id) ?? 1e6 + a.order) - (pos.get(b.id) ?? 1e6 + b.order))
			.forEach((s, i) => (s.order = i));
	});
}

/** Set the hand order of pages in a directory (and switch it to "By hand"). */
export function reorderPages(data: LedgerData, worldId: string, directoryId: string | null, ids: string[]) {
	const pos = new Map(ids.map((x, i) => [x, i]));
	mutate((d) => {
		const pages = d.entries.filter((e) => e.worldId === worldId && (e.directoryId ?? null) === directoryId);
		sortPages({ sort: 'manual' }, pages)
			.sort((a, b) => (pos.get(a.id) ?? 1e6 + (a.order ?? 0)) - (pos.get(b.id) ?? 1e6 + (b.order ?? 0)))
			.forEach((e, i) => (e.order = i));
		const dir = directoryId ? d.directories.find((x) => x.id === directoryId) : null;
		if (dir) dir.sort = 'manual';
	});
}

/**
 * Archive or restore a directory. Its pages stay where they are; players stop
 * seeing them until it is restored. Restoring needs room at its level.
 */
export function setArchived(id: string, actorId: string, archived: boolean, data: LedgerData = db()): boolean | { error: string } {
	if (!archived) {
		const dir = data.directories.find((y) => y.id === id);
		const full = dir?.archivedAt ? levelFull(data, dir.worldId, dir.parentId, id) : null;
		if (full) return { error: full };
	}
	return mutate((d) => {
		const x = d.directories.find((y) => y.id === id);
		if (!x || !!x.archivedAt === archived) return false;
		x.archivedAt = archived ? new Date().toISOString() : null;
		x.updatedAt = new Date().toISOString();
		x.updatedBy = actorId;
		return true;
	});
}

/** Delete an empty directory (no pages and no subdirectories, archived or not). */
export function deleteDirectory(data: LedgerData, id: string): Result<true> {
	const dir = data.directories.find((d) => d.id === id);
	if (!dir) return { error: 'That directory no longer exists.' };
	if (data.directories.some((d) => d.parentId === id)) return { error: 'Move or delete its subdirectories first, or archive it instead.' };
	if (data.entries.some((e) => e.directoryId === id)) return { error: 'Move its pages out first, or archive it instead.' };
	mutate((d) => {
		d.directories = d.directories.filter((x) => x.id !== id);
		d.slugRedirects = d.slugRedirects.filter((r) => !(r.type === 'directory' && r.targetId === id));
	});
	return true;
}

/** Landing page text, from Markdown. References are kept only to pages the author can see. */
export function saveLanding(id: string, actorId: string, markdown: string, canSee: (pageId: string) => boolean, targets: LinkTarget[] = []): Result<true> {
	if (markdown.length > DIR_LANDING_MAX) return { error: 'The landing text is too long.' };
	const landing = docFromShorthand(resolveTitleLinks(markdown, targets).text, canSee);
	return mutate((d) => {
		const x = d.directories.find((y) => y.id === id);
		if (!x) return { error: 'That directory no longer exists.' };
		x.landing = landing;
		x.updatedAt = new Date().toISOString();
		x.updatedBy = actorId;
		return true as const;
	});
}

/** What a move did to a directory's permissions, for the message after it. */
export function movedNote(before: { parentId: string | null; synced: boolean }, after: Directory): string {
	if (before.parentId === after.parentId) return '';
	if (after.permissions?.synced && after.parentId) return ' It follows the permissions of the directory it is in now.';
	return before.synced && before.parentId ? ' It keeps the permissions it had, as its own.' : '';
}
