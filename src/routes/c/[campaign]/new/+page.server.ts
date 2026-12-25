import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { may, mayAnywhere } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { folderOptions } from '#lib/server/directory';
import { createEntry, creationBlocked, entryFormOptions, readEntryForm } from '#lib/server/entries';
import { applyKitToEntries } from '#lib/server/properties';
import { saveBannerUpload } from '#lib/server/themes';
import type { EntryKind } from '#lib/types';
import { entryKey } from '#lib/entry-url';

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!mayAnywhere(viewer, campaign, 'create_entries')) error(404, 'Not found');
	// "New entry here" from a directory files the entry there and starts from the directory's default kind.
	const options0 = folderOptions(data, viewer, campaign);
	const dirParam = url.searchParams.get('directory') ?? '';
	const dir = options0.some((f) => f.id === dirParam && !f.archived && may(viewer, campaign, 'create_entries', f.id)) ? data.directories.find((d) => d.id === dirParam)! : null;
	const k = url.searchParams.get('kind') ?? dir?.defaultKind ?? 'article';
	const kind = (k in KINDS ? k : 'article') as EntryKind;
	return {
		kind,
		directoryId: dir?.id ?? '',
		canHide: mayAnywhere(viewer, campaign, 'view_hidden'),
		kinds: Object.keys(KINDS) as EntryKind[],
		options: entryFormOptions(data, viewer, campaign, kind)
	};
};

export const actions = {
	create: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'create_entries')) return fail(404);
		const form = await request.formData();
		const input = readEntryForm(data, viewer, campaign, form);
		if ('error' in input) return fail(400, { error: input.error });
		const blocked = creationBlocked(data, campaign, viewer, input);
		if (blocked) return fail(400, { error: blocked });
		const entry = createEntry(campaign, viewer, input);
		const kitId = String(form.get('kitId') ?? '');
		if (kitId) applyKitToEntries(data, campaign, viewer, kitId, [entry.id], false);
		redirect(303, `/c/${campaign.slug}/e/${entryKey(entry)}?created=1`);
	},
	/** An image for the new entry's text, stored with the campaign's other uploads. */
	upload: async ({ params, locals, request }) => {
		const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
		if (!mayAnywhere(viewer, campaign, 'create_entries')) return fail(404, { message: 'Not found.' });
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const saved = saveBannerUpload(campaign.id, Buffer.from(await file.arrayBuffer()), 8 * 1024 * 1024);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { file: saved.file };
	}
};
