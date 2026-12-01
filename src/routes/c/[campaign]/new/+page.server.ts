import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { createEntry, entryFormOptions, isGm, readEntryForm } from '#lib/server/entries';
import { applyKitToEntries } from '#lib/server/properties';
import type { EntryKind } from '#lib/types';

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!isGm(campaign, viewer)) error(404, 'Not found');
	const k = url.searchParams.get('kind') ?? 'character';
	const kind = (k in KINDS ? k : 'character') as EntryKind;
	return {
		kind,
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
		redirect(303, `/c/${campaign.slug}/e/${entry.id}?created=1`);
	}
};
