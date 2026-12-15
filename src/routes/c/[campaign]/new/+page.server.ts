import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { folderOptions } from '#lib/server/directory';
import { createEntry, entryFormOptions, isGm, readEntryForm } from '#lib/server/entries';
import { applyKitToEntries } from '#lib/server/properties';
import type { EntryKind } from '#lib/types';
import { entryKey } from '#lib/entry-url';

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!isGm(campaign, viewer)) error(404, 'Not found');
	// "New entry here" from a directory files the entry there and starts from the directory's default kind.
	const options0 = folderOptions(data, viewer, campaign);
	const dirParam = url.searchParams.get('directory') ?? '';
	const dir = options0.some((f) => f.id === dirParam && !f.archived) ? data.directories.find((d) => d.id === dirParam)! : null;
	const k = url.searchParams.get('kind') ?? dir?.defaultKind ?? 'article';
	const kind = (k in KINDS ? k : 'article') as EntryKind;
	return {
		kind,
		directoryId: dir?.id ?? '',
		kinds: Object.keys(KINDS) as EntryKind[],
		options: entryFormOptions(data, viewer, campaign, kind)
	};
};

export const actions = {
	default: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!isGm(campaign, viewer)) return fail(404);
		const form = await request.formData();
		const input = readEntryForm(data, viewer, campaign, form);
		if ('error' in input) return fail(400, { error: input.error });
		const entry = createEntry(campaign, viewer, input);
		const kitId = String(form.get('kitId') ?? '');
		if (kitId) applyKitToEntries(data, campaign, viewer, kitId, [entry.id], false);
		redirect(303, `/c/${campaign.slug}/e/${entryKey(entry)}?created=1`);
	}
};
