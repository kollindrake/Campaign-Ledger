import type { Campaign, Entry, ImportRun, LedgerData, User } from '#lib/types';
import type { Permission } from '#lib/permissions';
import { directoryIdOf, may, mayEdit, placementBlocked, seesHidden } from '../access';

// Who may import data (Campaign Settings → Data Management): Import Data, a
// server-wide permission. What an import may touch is narrower. It writes
// entries with their GM notes, so in each directory it adds to or changes it
// also needs Create or Edit Entries together with View GM-only Content. Every
// load, action and endpoint checks this on the server; hiding the menu is
// only navigation.

export const canImport = (viewer: User, campaign: Campaign): boolean => may(viewer, campaign, 'import_data');

/** May an import put entries in this directory (null: in none)? */
export const canImportInto = (viewer: User, campaign: Campaign, directoryId: string | null): boolean =>
	!placementBlocked(viewer, campaign, directoryId) && may(viewer, campaign, 'view_hidden', directoryId);

/** May an import change this entry, or link it to another? */
export const canImportOver = (viewer: User, campaign: Campaign, entry: Entry): boolean => mayEdit(viewer, campaign, entry) && seesHidden(viewer, campaign, entry);

/**
 * May this viewer open a finished import (its records, files and rollback)?
 * Only when they may edit, delete and read the GM side of every entry it
 * touched, trashed ones included.
 */
export function canOpenRun(data: LedgerData, viewer: User, campaign: Campaign, run: ImportRun): boolean {
	if (run.campaignId !== campaign.id || !canImport(viewer, campaign)) return false;
	const touched = new Set(run.items.map((it) => it.entryId));
	const ok = new Map<string | null, boolean>();
	const need: Permission[] = ['edit_entries', 'delete_entries', 'view_hidden'];
	return data.entries.every((e) => {
		if (!touched.has(e.id)) return true;
		const dir = directoryIdOf(e);
		if (!ok.has(dir)) ok.set(dir, need.every((p) => may(viewer, campaign, p, dir)));
		return ok.get(dir)!;
	});
}
