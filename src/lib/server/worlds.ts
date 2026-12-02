import { error } from '@sveltejs/kit';
import type { Campaign, Entry, LedgerData, User, World, WorldRole } from '#lib/types';
import { restrictedForPlayers } from './access';
import { previewingAsPlayer } from './view-mode';
import { db } from './store';

// Worlds: who belongs to one, and what they may read outside a campaign
// (the /worlds pages and /admin). Inside a campaign the campaign rules in
// ./access still decide; this module adds the world-level view:
//
//   world role = explicit world membership, else derived from the world's
//   campaigns (a campaign GM is a world GM, a player is a world member).
//
// A world member reads world-level pages shared with players and the pages
// of the campaigns they play in. World GMs and owners read everything in the
// world. Anyone else gets the same 404 as a missing world.

const RANK: Record<WorldRole, number> = { member: 1, gm: 2, owner: 3 };

export function campaignsOfWorld(data: LedgerData, worldId: string): Campaign[] {
	return data.campaigns.filter((c) => c.worldId === worldId);
}

/** The viewer's role in the world, ignoring Player preview. */
export function realWorldRole(data: LedgerData, world: World, viewer: User): WorldRole | null {
	let best: WorldRole | null = world.members.find((m) => m.userId === viewer.id)?.role ?? null;
	for (const c of campaignsOfWorld(data, world.id)) {
		const r = c.members.find((m) => m.userId === viewer.id)?.role;
		const derived: WorldRole | null = r === 'gm' ? 'gm' : r === 'player' ? 'member' : null;
		if (derived && (!best || RANK[derived] > RANK[best])) best = derived;
	}
	return best;
}

/**
 * The role used for reading: a GM who switched any of the world's campaigns
 * to Player preview reads the world as a member too.
 */
export function worldRole(data: LedgerData, world: World, viewer: User): WorldRole | null {
	const role = realWorldRole(data, world, viewer);
	if (role && role !== 'member' && campaignsOfWorld(data, world.id).some((c) => previewingAsPlayer(c))) return 'member';
	return role;
}

export const isWorldGm = (role: WorldRole | null) => role === 'gm' || role === 'owner';

export function worldsFor(data: LedgerData, viewer: User): World[] {
	return data.worlds.filter((w) => !w.archivedAt && realWorldRole(data, w, viewer));
}

/** World pages a viewer may read outside any campaign. */
export function canViewInWorld(data: LedgerData, viewer: User, world: World, e: Entry, role = worldRole(data, world, viewer)): boolean {
	if (e.worldId !== world.id || e.deletedAt || !role) return false;
	if (isWorldGm(role)) return true;
	if (e.visibility !== 'members' || restrictedForPlayers(e.id)) return false;
	if (e.campaignId === null) return true;
	const c = data.campaigns.find((x) => x.id === e.campaignId);
	return !!c && c.members.some((m) => m.userId === viewer.id);
}

export function visibleInWorld(data: LedgerData, viewer: User, world: World): Entry[] {
	const role = worldRole(data, world, viewer);
	return role ? data.entries.filter((e) => canViewInWorld(data, viewer, world, e, role)) : [];
}

/** Resolve /worlds/:slug for this viewer, or 404 (same for missing, archived and non-member). */
export function worldContext(slug: string, viewer: User) {
	const data = db();
	const world = data.worlds.find((w) => w.slug === slug && !w.archivedAt);
	const role = world ? worldRole(data, world, viewer) : null;
	if (!world || !role) error(404, 'Not found');
	return { data, world, role, viewer, gm: isWorldGm(role) };
}

/** Resolve /admin/worlds/:id: world GMs and owners only (by their real role, so preview doesn't lock them out). */
export function worldAdminContext(id: string, viewer: User) {
	const data = db();
	const world = data.worlds.find((w) => w.id === id);
	const role = world ? realWorldRole(data, world, viewer) : null;
	if (!world || !isWorldGm(role)) error(404, 'Not found');
	return { data, world, role: role!, viewer };
}

/** The campaign used to open a page in the campaign app: its own, else the first one the viewer belongs to. */
export function campaignFor(data: LedgerData, viewer: User, e: Entry): Campaign | null {
	if (e.campaignId) return data.campaigns.find((c) => c.id === e.campaignId) ?? null;
	return campaignsOfWorld(data, e.worldId).find((c) => c.members.some((m) => m.userId === viewer.id)) ?? null;
}

// ---------- the world record ----------
// One deployment is one campaign with one world; there is no way to create
// another world (more campaigns run as separate stacks). The world record
// stays as the container its pages, directories and templates point at.
