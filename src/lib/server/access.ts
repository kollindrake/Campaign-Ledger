import { ALL_MASK, bit, DIRECTORY_MASK, has, maskOf, type Permission } from '#lib/permissions';
import type { Campaign, Directory, Entry, LedgerData, Relation, User } from '#lib/types';
import { applyOverrides, directoriesById, effectiveOverrides, everyoneRole, ownOverride, roleGrants, serverMask, type OverrideMember } from './auth/roles';
import { isPreviewing } from './view-mode';
import { db, generation } from './store';

// Who may read and do what, for one request. Roles and directory overrides
// are worked out in ./auth/roles; this file applies them to entries and keeps
// the answers per ledger generation.
//
// The one visibility rule (every read path goes through canView: dashboard
// sections, search, activity, entry pages, references inside rich text,
// backlinks, bookmarks, images):
//
//   in scope AND not deleted AND viewer is a member
//   AND View Directory in the entry's directory (and its parent pages')
//   AND (shared with members OR View GM-only Content there)
//
// "In scope" (data version 8): same world, and either world-level
// (campaignId null, shared by every campaign of the world) or this campaign.
// "Shared with members": visibility = members, no parent page above it is
// GM only, and no directory above it is archived.
//
// Visitors who are not signed in are PUBLIC_VIEWER: they hold no permission
// at all and read exactly the entries published to the public site.
//
// Hidden, deleted, other-campaign and non-member all look the same: not found.

/** The viewer of the public site, whoever is looking: published entries only, no permissions. */
export const PUBLIC_VIEWER: User = Object.freeze({ id: 'u-public', name: 'Visitor', handle: '', status: 'disabled', accountType: 'standard_user' }) as User;
export const isPublicViewer = (viewer: User) => viewer.id === PUBLIC_VIEWER.id;

const VIEW = bit('view_directory');
const HIDDEN = bit('view_hidden');

/** A signed-in member of the campaign. Every account is one (see syncMembership in ./auth/accounts). */
export const isMember = (campaign: Campaign, viewer: User): boolean => campaign.members.some((m) => m.userId === viewer.id);

/** May this viewer be shown anything of the campaign at all: members, and the public site's visitor. */
export const canEnter = (campaign: Campaign, viewer: User): boolean => isPublicViewer(viewer) || isMember(campaign, viewer);

/** A world-level row (campaignId null) belongs to every campaign of its world; a campaign row only to its own. */
export function inScope(row: { worldId: string; campaignId: string | null }, campaign: Campaign): boolean {
	return row.worldId === campaign.worldId && (row.campaignId === null || row.campaignId === campaign.id);
}

// ---------- permissions, kept per ledger generation ----------

interface Grants {
	server: number;
	/** effective mask per directory */
	dirs: Map<string, number>;
}

interface Index {
	gen: number;
	data: LedgerData;
	directories: Directory[];
	byDir: Map<string, Directory>;
	archived: Set<string>;
	places: Map<string, Place>;
	grants: Map<string, Grants>;
}

/** Where an entry sits: the directories whose permissions apply, and whether something above it hides it. */
interface Place {
	/** its own directory, or the nearest one of its parent pages; null = none */
	directoryId: string | null;
	/** directories of its parent pages, which must be viewable too */
	above: string[];
	/** a GM-only or deleted parent page, or an archived directory */
	hidden: boolean;
}

let cached: Index | null = null;

function index(): Index {
	const data = db();
	const gen = generation();
	if (cached && cached.gen === gen && cached.data === data && cached.directories === data.directories) return cached;
	const byDir = directoriesById(data);
	const archived = new Set<string>();
	for (const d of data.directories ?? []) {
		let c: Directory | undefined = d;
		for (let depth = 0; c && depth < 64; depth++, c = c.parentId ? byDir.get(c.parentId) : undefined)
			if (c.archivedAt) {
				archived.add(d.id);
				break;
			}
	}
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	const places = new Map<string, Place>();
	for (const e of data.entries) {
		const chain: string[] = [];
		let hidden = false;
		let c: Entry | undefined = e;
		for (let depth = 0; c && depth < 64; depth++, c = c.parentId ? byId.get(c.parentId) : undefined) {
			if (c !== e && (c.visibility === 'gm' || c.deletedAt)) hidden = true;
			// a directory that no longer exists counts as none
			if (c.directoryId && byDir.has(c.directoryId)) {
				chain.push(c.directoryId);
				if (archived.has(c.directoryId)) hidden = true;
			}
		}
		places.set(e.id, { directoryId: chain[0] ?? null, above: chain.slice(1), hidden });
	}
	return (cached = { gen, data, directories: data.directories, byDir, archived, places, grants: new Map() });
}

function grantsOf(viewer: User): Grants {
	const ix = index();
	const preview = isPreviewing();
	const own = ownOverride(viewer);
	// the roles and overrides are part of the key, so a viewer object that just changed is not answered from before
	const key = preview ? '\u0000everyone' : `${viewer.id}|${viewer.accountType ?? ''}|${viewer.status ?? ''}|${(viewer.roleIds ?? []).join()}|${own.allow}|${own.deny}`;
	let g = ix.grants.get(key);
	if (g) return g;
	const blocked = isPublicViewer(viewer) || viewer.status === 'suspended' || viewer.status === 'disabled';
	const server = blocked ? 0 : preview ? maskOf(everyoneRole(ix.data)?.permissions) : serverMask(ix.data, viewer);
	const dirs = new Map<string, number>();
	const admin = has(server, 'administrator');
	// role rules first, then the member's own overrides: so from the role grants, not from `server`
	const grants = blocked || preview ? server : roleGrants(ix.data, viewer);
	const who: OverrideMember = preview ? { userId: null, roleIds: new Set<string>() } : { userId: viewer.id, roleIds: new Set(viewer.roleIds ?? []), own };
	for (const d of ix.directories ?? []) dirs.set(d.id, blocked ? 0 : admin ? DIRECTORY_MASK : applyOverrides(grants, effectiveOverrides(d, ix.byDir), who));
	ix.grants.set(key, (g = { server, dirs }));
	return g;
}

const serverDirectoryMask = (server: number) => (server & VIEW ? server & DIRECTORY_MASK : 0);

/**
 * May this viewer use a permission? With `directoryId`, in that directory
 * (null: for entries in no directory, which use the server-wide grants).
 * Without it, server-wide. Player preview answers as a member with no roles.
 */
export function may(viewer: User, campaign: Campaign, permission: Permission, directoryId?: string | null): boolean {
	if (!isMember(campaign, viewer)) return false;
	const g = grantsOf(viewer);
	if (directoryId) return ((g.dirs.get(directoryId) ?? 0) & bit(permission)) !== 0;
	return ((directoryId === null ? serverDirectoryMask(g.server) : g.server) & bit(permission)) !== 0;
}

/** Server-wide or in at least one directory: for showing a button or page that then checks the exact place. */
export function mayAnywhere(viewer: User, campaign: Campaign, permission: Permission): boolean {
	if (!isMember(campaign, viewer)) return false;
	const g = grantsOf(viewer);
	if (serverDirectoryMask(g.server) & bit(permission)) return true;
	for (const m of g.dirs.values()) if (m & bit(permission)) return true;
	return false;
}

/** The mask that applies to an entry: its directory's, and nothing if a parent page's directory is closed to the viewer. */
function entryMask(viewer: User, entry: Entry): { mask: number; hidden: boolean } {
	const g = grantsOf(viewer);
	// an entry added inside the current change isn't in the index yet
	const place = index().places.get(entry.id) ?? { directoryId: entry.directoryId, above: [], hidden: false };
	const mask = place.directoryId ? (g.dirs.get(place.directoryId) ?? serverDirectoryMask(g.server)) : serverDirectoryMask(g.server);
	for (const d of place.above) if (!((g.dirs.get(d) ?? 0) & VIEW)) return { mask: 0, hidden: true };
	return { mask, hidden: place.hidden };
}

/** Something above the entry hides it from members: a GM-only or deleted parent page, or an archived directory. */
export const heldBack = (entry: Entry): boolean => index().places.get(entry.id)?.hidden ?? false;

/** Published, and nothing about the entry or what it sits under makes it private again. */
export function isPublic(entry: Entry): boolean {
	return !!entry.published && !entry.deletedAt && entry.visibility === 'members' && !(index().places.get(entry.id)?.hidden ?? false);
}

export function canView(viewer: User, campaign: Campaign, entry: Entry): boolean {
	if (!inScope(entry, campaign)) return false;
	if (entry.deletedAt) return false;
	if (isPublicViewer(viewer)) return isPublic(entry);
	if (!isMember(campaign, viewer)) return false;
	const { mask, hidden } = entryMask(viewer, entry);
	if (!(mask & VIEW)) return false;
	return (mask & HIDDEN) !== 0 || (entry.visibility === 'members' && !hidden);
}

/** May this viewer do this to an entry they can see (edit, delete, publish…)? */
export function mayEntry(viewer: User, campaign: Campaign, permission: Permission, entry: Entry): boolean {
	return !isPublicViewer(viewer) && canView(viewer, campaign, entry) && (entryMask(viewer, entry).mask & bit(permission)) !== 0;
}

/** Does this viewer read the GM side of an entry: its secrets, GM note and GM-only fields? */
export const seesHidden = (viewer: User, campaign: Campaign, entry: Entry): boolean => mayEntry(viewer, campaign, 'view_hidden', entry);

/** Does the text have a GM secret block in it? */
export function hasSecret(nodes: unknown): boolean {
	return Array.isArray(nodes) && (nodes as { type?: string; content?: unknown }[]).some((n) => !!n && typeof n === 'object' && (n.type === 'secret' || hasSecret(n.content)));
}

/**
 * May this viewer edit an entry? Edit Entries in its directory, and, when its
 * text holds GM secrets, View GM-only Content too: the editor works on the
 * whole text, so it would either show the secrets or lose them.
 */
export const mayEdit = (viewer: User, campaign: Campaign, entry: Entry): boolean =>
	mayEntry(viewer, campaign, 'edit_entries', entry) && (seesHidden(viewer, campaign, entry) || !hasSecret(entry.body?.content));

/** May this viewer bring a deleted entry back (and see that it was there)? */
export function mayRestore(viewer: User, campaign: Campaign, entry: Entry): boolean {
	if (!entry.deletedAt || !inScope(entry, campaign) || !isMember(campaign, viewer)) return false;
	const { mask, hidden } = entryMask(viewer, entry);
	return (mask & bit('delete_entries')) !== 0 && ((mask & HIDDEN) !== 0 || (entry.visibility === 'members' && !hidden));
}

/** Why an entry can't be put in this directory by this viewer, or null. */
export function placementBlocked(viewer: User, campaign: Campaign, directoryId: string | null): string | null {
	return may(viewer, campaign, 'create_entries', directoryId) ? null : directoryId ? 'You can’t add entries to that directory.' : 'You can’t add entries outside a directory. Pick one.';
}

/** The directory whose permissions apply to an entry (its own, or a parent page's). */
export const directoryIdOf = (entry: Entry): string | null => index().places.get(entry.id)?.directoryId ?? entry.directoryId ?? null;

/** May this viewer open the directory? Archived ones (or anything inside one) need View GM-only Content. */
export function canViewDirectory(viewer: User, campaign: Campaign, directoryId: string): boolean {
	if (!may(viewer, campaign, 'view_directory', directoryId)) return false;
	return !index().archived.has(directoryId) || may(viewer, campaign, 'view_hidden', directoryId);
}

/** Would a member with no roles see this directory? Drives the "GM only" marks. */
export function everyoneSeesDirectory(directoryId: string): boolean {
	const ix = index();
	const dir = ix.byDir.get(directoryId);
	if (!dir || ix.archived.has(directoryId)) return false;
	return (applyOverrides(maskOf(everyoneRole(ix.data)?.permissions), effectiveOverrides(dir, ix.byDir), { userId: null, roleIds: new Set() }) & VIEW) !== 0;
}

/** Would a member with no roles see this entry? Webhooks treat everything else as private. */
export function everyoneSeesEntry(entry: Entry): boolean {
	const place = index().places.get(entry.id);
	if (entry.visibility !== 'members' || entry.deletedAt || place?.hidden) return false;
	const dirs = [place ? place.directoryId : entry.directoryId, ...(place?.above ?? [])].filter((d): d is string => !!d);
	return dirs.length ? dirs.every(everyoneSeesDirectory) : (maskOf(everyoneRole(db())?.permissions) & VIEW) !== 0;
}

/** Holds more than @everyone does: shown the "Preview as player" switch. */
export function isStaff(data: LedgerData, viewer: User): boolean {
	const all = maskOf(everyoneRole(data)?.permissions) & ALL_MASK;
	return (serverMask(data, viewer) & ~all) !== 0;
}

export function visibleEntries(data: LedgerData, viewer: User, campaign: Campaign): Entry[] {
	return data.entries.filter((e) => canView(viewer, campaign, e));
}

/** Campaigns the viewer belongs to. Non-members get the same 404 as a missing campaign. */
export function campaignsFor(data: LedgerData, viewer: User): Campaign[] {
	return data.campaigns.filter((c) => isMember(c, viewer));
}

/** GM notes are a separate table read only through this function. */
export function gmNoteFor(data: LedgerData, viewer: User, campaign: Campaign, entry: Entry): string | null {
	if (!seesHidden(viewer, campaign, entry)) return null;
	return data.gmNotes.find((n) => n.entryId === entry.id)?.text ?? null;
}

/**
 * Relations follow the same rule, plus their own flag: a viewer sees a
 * relation only when they can see BOTH ends, and a GM-only one only with View
 * GM-only Content at both. A shared relation to a GM-only entry stays hidden
 * from players, so a line in the web never reveals that a hidden entry
 * exists. The public site shows no relations.
 */
export function canViewRelation(data: LedgerData, viewer: User, campaign: Campaign, r: Relation): boolean {
	if (!inScope(r, campaign) || !isMember(campaign, viewer)) return false;
	const from = entryById(data, r.fromId);
	const to = entryById(data, r.toId);
	if (!from || !to || !canView(viewer, campaign, from) || !canView(viewer, campaign, to)) return false;
	return r.visibility === 'members' || (seesHidden(viewer, campaign, from) && seesHidden(viewer, campaign, to));
}

/** How many relations this viewer may see: the same rule as relationsFor, without building each row. */
export function visibleRelationCount(data: LedgerData, viewer: User, campaign: Campaign): number {
	let n = 0;
	for (const r of data.relations) if (canViewRelation(data, viewer, campaign, r)) n++;
	return n;
}

// ---------- entry lookup by id ----------
// One id -> entry map per ledger, rebuilt when the ledger changes: a new
// generation (every mutate), or a different entries array or length (a
// change made inside the current mutate, or test data edited in place).

const indexes = new WeakMap<LedgerData, { gen: number; entries: Entry[]; length: number; byId: Map<string, Entry> }>();

/** The entry with this id (deleted ones too), like data.entries.find, from a map kept per ledger generation. */
export function entryById(data: LedgerData, id: string): Entry | undefined {
	const gen = generation();
	let ix = indexes.get(data);
	if (!ix || ix.gen !== gen || ix.entries !== data.entries || ix.length !== data.entries.length) {
		const byId = new Map<string, Entry>();
		// first match wins, as with find()
		for (const e of data.entries) if (!byId.has(e.id)) byId.set(e.id, e);
		ix = { gen, entries: data.entries, length: data.entries.length, byId };
		indexes.set(data, ix);
	}
	return ix.byId.get(id);
}

/**
 * The scope for a new row that points at these entries (a relation, a
 * timeline element…): their world, and world-level unless one of them belongs
 * to a campaign, in which case the row belongs to that campaign too.
 */
export function rowScope(data: LedgerData, ...entryIds: (string | null | undefined)[]): { worldId: string; campaignId: string | null } {
	const list = entryIds.map((id) => (id ? data.entries.find((e) => e.id === id) : undefined)).filter((e): e is Entry => !!e);
	if (!list.length) throw new Error('rowScope needs at least one existing entry');
	return { worldId: list[0].worldId, campaignId: list.find((e) => e.campaignId)?.campaignId ?? null };
}
