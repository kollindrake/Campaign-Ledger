import { error, fail, redirect } from '@sveltejs/kit';
import { toSource } from '#lib/richtext';
import { canView, gmNoteFor } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { parseEntryForm, updateEntry, type EntryFormValues } from '#lib/server/entries';

function gmEntryContext(slug: string, entryId: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	const entry = ctx.data.entries.find((e) => e.id === entryId);
	if (!entry || !canView(ctx.viewer, ctx.campaign, entry)) error(404, 'Not found');
	return { ...ctx, entry };
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, entry } = gmEntryContext(params.campaign, params.id, locals.viewer);
	const initial: EntryFormValues = {
		kind: entry.kind,
		name: entry.name,
		summary: entry.summary,
		body: toSource(entry.body),
		visibility: entry.visibility,
		gmNote: gmNoteFor(data, viewer, campaign, entry) ?? '',
		characterRole: entry.character?.role ?? 'npc',
		characterTitle: entry.character?.title ?? ''
	};

	return {
		entryId: entry.id,
		initial,
		cancelHref: `/c/${campaign.slug}/e/${entry.id}`
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign, viewer, entry } = gmEntryContext(params.campaign, params.id, locals.viewer);
		const parsed = parseEntryForm(await request.formData(), entry.kind);
		if (!parsed.ok) {
			return fail(400, { message: parsed.message, values: { ...parsed.values, kind: entry.kind } });
		}

		const updated = updateEntry(campaign.id, entry.id, viewer.id, { ...parsed.values, kind: entry.kind });
		if (!updated) error(404, 'Not found');
		redirect(303, `/c/${campaign.slug}/e/${entry.id}`);
	}
};
