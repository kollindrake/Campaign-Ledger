import { error, fail, redirect } from '@sveltejs/kit';
import { partsFor } from '#lib/calendar';
import { mayEdit, mayEntry, seesHidden } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { deleteEntry, entryFormOptions, entryFormValues, readEntryForm, updateEntry, withNameLinks } from '#lib/server/entries';
import { canonicalEntryUrl, entryByKey, entryHref } from '#lib/server/identifiers';
import type { CalendarDateParts } from '#lib/types';
import { canLoadUpload } from '#lib/server/entry-images';
import { saveBannerUpload } from '#lib/server/themes';
import { setEntryBanner, setEntryFigure } from '#lib/server/entries';
import { bannerFromForm, normalizeBanner } from '#lib/entry-banner';
import { figureFromForm, normalizeFigure } from '#lib/entry-figure';
import { hasUpload, listUploads, savePicture } from '#lib/server/thumbnails';

function editable(slug: string, viewer: App.Locals['viewer'], key: string) {
	const ctx = campaignContext(slug, viewer);
	const entry = entryByKey(ctx.data, ctx.campaign, key);
	if (!entry || !mayEdit(ctx.viewer, ctx.campaign, entry)) error(404, 'Not found');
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
	return {
		entry: { id: entry.id, slug: entry.slug, name: entry.name, kind: entry.kind, summary: entry.summary },
		values: entryFormValues(campaign, entry, (md) => withNameLinks(data, viewer, campaign, md)),
		options,
		can: { hidden: seesHidden(viewer, campaign, entry), delete: mayEntry(viewer, campaign, 'delete_entries', entry) },
		eventDates,
		// the Banner section; it picks from the same uploads as the Entry image section
		banner: { value: normalizeBanner(entry.banner), art: !entry.picture && entry.image?.type === 'scene' ? entry.image : null },
		// the Entry image section
		image: {
			picture: entry.picture ?? null,
			figure: normalizeFigure(entry.figure, entry.kind),
			// images already uploaded to the campaign, to pick from (loaded with the page; GMs only)
			uploads: listUploads(campaign.id).map((u) => u.file).filter((f) => canLoadUpload(data, viewer, campaign, f))
		}
	};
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
	/**
	 * The Entry image section: a new upload (`file`), a campaign image picked
	 * from the uploads (`existing`), or `clear` to remove it; plus its
	 * description and display settings.
	 */
	image: async ({ params, locals, request }) => {
		const { data, campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
		const form = await request.formData();
		if (form.get('clear') !== null) {
			const err = setEntryFigure(campaign, viewer, entry.id, { picture: null });
			if (err) return fail(400, { imageError: err });
			return { imageSaved: 'removed' };
		}
		let picture: string | undefined;
		const file = form.get('file');
		const existing = String(form.get('existing') ?? '');
		if (file instanceof File && file.size > 0) {
			const saved = await savePicture(campaign.id, Buffer.from(await file.arrayBuffer()));
			if ('error' in saved) return fail(400, { imageError: saved.error });
			picture = saved.file;
		} else if (existing && existing !== entry.picture) {
			if (!hasUpload(campaign.id, existing) || !canLoadUpload(data, viewer, campaign, existing)) return fail(400, { imageError: 'That image is no longer in the campaign’s uploads.' });
			picture = existing;
		}
		if (!picture && !entry.picture) return fail(400, { imageError: 'Choose an image first.' });
		const figure = figureFromForm(form, entry.kind);
		if ('error' in figure) return fail(400, { imageError: figure.error });
		const err = setEntryFigure(campaign, viewer, entry.id, { picture, figure });
		if (err) return fail(400, { imageError: err });
		return { imageSaved: 'saved' };
	},
	/**
	 * The Banner section: a new upload (`file`), a campaign image (`image`) or
	 * neither for the shared artwork; plus how the banner is shown.
	 */
	banner: async ({ params, locals, request }) => {
		const { data, campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
		const form = await request.formData();
		let image: string | null = String(form.get('image') ?? '') || null;
		const file = form.get('file');
		if (file instanceof File && file.size > 0) {
			const saved = await savePicture(campaign.id, Buffer.from(await file.arrayBuffer()));
			if ('error' in saved) return fail(400, { bannerError: saved.error });
			image = saved.file;
		} else if (image && image !== entry.banner?.image && (!hasUpload(campaign.id, image) || !canLoadUpload(data, viewer, campaign, image))) {
			return fail(400, { bannerError: 'That image is no longer in the campaign’s uploads.' });
		}
		const err = setEntryBanner(campaign, viewer, entry.id, bannerFromForm(form, image));
		if (err) return fail(400, { bannerError: err });
		return { bannerSaved: true };
	},
	delete: async ({ params, locals }) => {
		const { campaign, viewer, entry } = editable(params.campaign, locals.viewer, params.id);
		if (!mayEntry(viewer, campaign, 'delete_entries', entry)) return fail(403, { error: 'You need Delete Entries here.' });
		deleteEntry(campaign, viewer, entry.id);
		redirect(303, `/c/${campaign.slug}/k/${entry.kind}?deleted=${encodeURIComponent(entry.id)}`);
	}
};
