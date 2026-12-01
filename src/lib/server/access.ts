import type { Campaign, Entry, LedgerData, Relation, Role, User } from '#lib/types';
import { previewingAsPlayer } from './view-mode';

// The one visibility rule (engineering brief, "visibleEntries"):
//   same campaign AND not deleted AND viewer is a member AND (role = gm OR visibility = members)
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

export function canView(viewer: User, campaign: Campaign, entry: Entry): boolean {
	if (entry.campaignId !== campaign.id) return false;
	if (entry.deletedAt) return false;
	const role = roleIn(campaign, viewer);
	if (!role) return false;
	return role === 'gm' || entry.visibility === 'members';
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
	if (r.campaignId !== campaign.id) return false;
	const role = roleIn(campaign, viewer);
	if (!role || (role !== 'gm' && r.visibility !== 'members')) return false;
	const from = data.entries.find((e) => e.id === r.fromId);
	const to = data.entries.find((e) => e.id === r.toId);
	return !!from && !!to && canView(viewer, campaign, from) && canView(viewer, campaign, to);
}
