import type { Campaign, Entry, LedgerData, Relation, Role, User } from '#lib/types';
import { previewingAsPlayer } from './view-mode';
import { db, generation } from './store';

// The one visibility rule (engineering brief, "visibleEntries"):
//   in scope AND not deleted AND viewer is a member AND (role = gm OR shared with players)
// "In scope" (data version 8): same world, and either world-level
// (campaignId null, shared by every campaign of the world) or this campaign.
// "Shared with players": visibility = members, and no directory or parent
// page above it is GM only or archived (see restrictedForPlayers).
// Every read path — dashboard sections, search, activity, entry pages,
// references inside rich text, backlinks, bookmarks — goes through canView.
// Hidden, deleted, other-campaign and non-member all look the same: not found.

export function roleIn(campaign: Campaign, viewer: User): Role | null {
	const role = realRoleIn(campaign, viewer);
	// Player preview (see ./view-mode): a GM reads as a player for this request.
	return role === 'gm' && previewingAsPlayer(campaign) ? 'player' : role;
}

/** The viewer's actual role, ignoring Player preview. Only for showing the mode switch. */
export function realRoleIn(campaign: Campaign, viewer: User): Role | null {
	return campaign.members.find((m) => m.userId === viewer.id)?.role ?? null;
}

/** A world-level row (campaignId null) belongs to every campaign of its world; a campaign row only to its own. */
export function inScope(row: { worldId: string; campaignId: string | null }, campaign: Campaign): boolean {
	return row.worldId === campaign.worldId && (row.campaignId === null || row.campaignId === campaign.id);
}

export function canView(viewer: User, campaign: Campaign, entry: Entry): boolean {
	if (!inScope(entry, campaign)) return false;
	if (entry.deletedAt) return false;
	const role = roleIn(campaign, viewer);
	if (!role) return false;
	return role === 'gm' || (entry.visibility === 'members' && !restrictedForPlayers(entry.id));
}

// ---------- inherited restrictions ----------
// A GM-only or archived directory hides everything under it from players, and
// a GM-only page hides its child pages. Worked out once per ledger change.

let restricted: { gen: number; data: LedgerData; dirs: Set<string>; pages: Set<string> } | null = null;

function restrictions() {
	const data = db();
	const gen = generation();
	if (restricted && restricted.gen === gen && restricted.data === data) return restricted;
	const dirById = new Map((data.directories ?? []).map((d) => [d.id, d]));
	const dirs = new Set<string>();
	for (const d of data.directories ?? []) {
		let c: typeof d | undefined = d;
		for (let depth = 0; c && depth < 64; depth++, c = c.parentId ? dirById.get(c.parentId) : undefined) {
			if (c.visibility === 'gm' || c.archivedAt) {
				dirs.add(d.id);
				break;
			}
		}
	}
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	const pages = new Set<string>();
	for (const e of data.entries) {
		let c: Entry | undefined = e;
		for (let depth = 0; c && depth < 64; depth++) {
			if ((c !== e && (c.visibility === 'gm' || c.deletedAt)) || (c.directoryId && dirs.has(c.directoryId))) {
				pages.add(e.id);
				break;
			}
			c = c.parentId ? byId.get(c.parentId) : undefined;
		}
	}
	restricted = { gen, data, dirs, pages };
	return restricted;
}

/** True when a directory or parent page above this entry keeps it from players, whatever its own visibility. */
export function restrictedForPlayers(entryId: string): boolean {
	return restrictions().pages.has(entryId);
}

/** Directories hidden from players: GM only or archived, themselves or through a parent. */
export function directoryRestricted(directoryId: string): boolean {
	return restrictions().dirs.has(directoryId);
}

export function visibleEntries(data: LedgerData, viewer: User, campaign: Campaign): Entry[] {
	return data.entries.filter((e) => canView(viewer, campaign, e));
}

/** Campaigns the viewer belongs to. Non-members get the same 404 as a missing campaign. */
export function campaignsFor(data: LedgerData, viewer: User): Campaign[] {
	return data.campaigns.filter((c) => roleIn(c, viewer));
}

/** GM notes are a separate table read only through this function. */
export function gmNoteFor(data: LedgerData, viewer: User, campaign: Campaign, entry: Entry): string | null {
	if (roleIn(campaign, viewer) !== 'gm' || !canView(viewer, campaign, entry)) return null;
	return data.gmNotes.find((n) => n.entryId === entry.id)?.text ?? null;
}

/**
 * Relations follow the same rule, plus their own flag: a viewer sees a
 * relation only when they can see BOTH ends, and players only when it is shared.
 * A shared relation to a GM-only entry stays hidden from players, so a line in
 * the web never reveals that a hidden entry exists.
 */
export function canViewRelation(data: LedgerData, viewer: User, campaign: Campaign, r: Relation): boolean {
	if (!inScope(r, campaign)) return false;
	const role = roleIn(campaign, viewer);
	if (!role || (role !== 'gm' && r.visibility !== 'members')) return false;
	const from = entryById(data, r.fromId);
	const to = entryById(data, r.toId);
	return !!from && !!to && canView(viewer, campaign, from) && canView(viewer, campaign, to);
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
