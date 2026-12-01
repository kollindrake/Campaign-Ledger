import type { Campaign, Entry, LedgerData, Role, User } from '$lib/types';

// The one visibility rule (engineering brief, "visibleEntries"):
//   same campaign AND not deleted AND viewer is a member AND (role = gm OR visibility = members)
// Every read path — dashboard sections, search, activity, entry pages,
// references inside rich text, backlinks, bookmarks — goes through canView.
// Hidden, deleted, other-campaign and non-member all look the same: not found.

export function roleIn(campaign: Campaign, viewer: User): Role | null {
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
