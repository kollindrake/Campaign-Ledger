import { error, fail, redirect } from '@sveltejs/kit';
import { partsFor } from '#lib/calendar';
import { canView } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { deleteEntry, entryFormOptions, entryFormValues, isGm, readEntryForm, updateEntry, withNameLinks } from '#lib/server/entries';
import { canonicalEntryUrl, entryByKey, entryHref } from '#lib/server/identifiers';
import type { CalendarDateParts } from '#lib/types';
import { saveBannerUpload } from '#lib/server/themes';

function editable(slug: string, viewer: App.Locals['viewer'], key: string) {
	const ctx = campaignContext(slug, viewer);
	const entry = entryByKey(ctx.data, ctx.campaign, key);
	if (!isGm(ctx.campaign, ctx.viewer) || !entry || !canView(ctx.viewer, ctx.campaign, entry)) error(404, 'Not found');
	return { ...ctx, entry };
}

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
	const moved = canonicalEntryUrl(url, params.id, entry);
	if (moved) redirect(308, moved);
	const options = entryFormOptions(data, viewer, campaign, entry.kind, entry.id);
	const eventDates: Record<string, CalendarDateParts> = {};
	if (entry.event)
		for (const cid of entry.event.calendarIds) {
			const c = data.entries.find((e) => e.id === cid)?.calendar;
			if (c) eventDates[cid] = partsFor(c, entry.event.day);
		}
	return { entry: { id: entry.id, slug: entry.slug, name: entry.name, kind: entry.kind }, values: entryFormValues(campaign, entry, (md) => withNameLinks(data, viewer, campaign, md)), options, eventDates };
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { data, campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
		const input = readEntryForm(data, viewer, campaign, await request.formData(), entry);
		if ('error' in input) return fail(400, { error: input.error });
		const saved = updateEntry(campaign, viewer, entry.id, input);
		redirect(303, `${entryHref(campaign, saved)}?saved=1`);
	},
	/** An image for the entry's text, stored with the campaign's other uploads. */
	upload: async ({ params, locals, request }) => {
		const { campaign } = editable(params.campaign, locals.viewer, params.id);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const saved = saveBannerUpload(campaign.id, Buffer.from(await file.arrayBuffer()), 8 * 1024 * 1024);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { file: saved.file };
	},
	delete: async ({ params, locals }) => {
		const { campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
		deleteEntry(campaign, viewer, entry.id);
		redirect(303, `/c/${campaign.slug}/k/${entry.kind}?deleted=${encodeURIComponent(entry.id)}`);
	}
};
