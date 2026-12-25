import { error } from '@sveltejs/kit';
import type { Campaign, Entry, LedgerData, User, World, WorldRole } from '#lib/types';
import { canView, isMember, may, seesHidden } from './access';
import { isMaster } from './auth/roles';
import { db } from './store';

// The world around the campaign, for the old /worlds and /admin addresses.
// There is no second set of rules here: an entry is readable in the world
// when it is readable in one of the world's campaigns (see ./access).

export function campaignsOfWorld(data: LedgerData, worldId: string): Campaign[] {
	return data.campaigns.filter((c) => c.worldId === worldId);
}

/** What the viewer is in the world: null when they are in none of its campaigns. */
export function worldRole(data: LedgerData, world: World, viewer: User): WorldRole | null {
	const mine = campaignsOfWorld(data, world.id).filter((c) => isMember(c, viewer));
	if (!mine.length) return null;
	if (!mine.some((c) => may(viewer, c, 'view_hidden'))) return 'member';
	return isMaster(viewer) ? 'owner' : 'gm';
}

export const isWorldGm = (role: WorldRole | null) => role === 'gm' || role === 'owner';

export function worldsFor(data: LedgerData, viewer: User): World[] {
	return data.worlds.filter((w) => !w.archivedAt && worldRole(data, w, viewer));
}

export function canViewInWorld(data: LedgerData, viewer: User, world: World, e: Entry): boolean {
	return e.worldId === world.id && campaignsOfWorld(data, world.id).some((c) => canView(viewer, c, e));
}

/** The GM side of an entry: secrets, GM-only fields. */
export const seesHiddenInWorld = (data: LedgerData, viewer: User, world: World, e: Entry): boolean => campaignsOfWorld(data, world.id).some((c) => seesHidden(viewer, c, e));

export function visibleInWorld(data: LedgerData, viewer: User, world: World): Entry[] {
	return data.entries.filter((e) => canViewInWorld(data, viewer, world, e));
}

/** Resolve /worlds/:slug for this viewer, or 404 (same for missing, archived and non-member). */
export function worldContext(slug: string, viewer: User) {
	const data = db();
	const world = data.worlds.find((w) => w.slug === slug && !w.archivedAt);
	const role = world ? worldRole(data, world, viewer) : null;
	if (!world || !role) error(404, 'Not found');
	return { data, world, role, viewer, gm: isWorldGm(role) };
}

/** The knowledge base's templates and relationship types: Manage Templates in one of the world's campaigns, else 404. */
export function worldAdminContext(id: string, viewer: User) {
	const data = db();
	const world = data.worlds.find((w) => w.id === id);
	if (!world || !campaignsOfWorld(data, world.id).some((c) => may(viewer, c, 'manage_structure'))) error(404, 'Not found');
	return { data, world, role: worldRole(data, world, viewer)!, viewer };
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
