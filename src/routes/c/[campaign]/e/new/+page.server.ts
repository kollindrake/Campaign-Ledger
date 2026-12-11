import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { createEntry, parseEntryForm, type EntryFormValues } from '#lib/server/entries';
import type { EntryKind } from '#lib/types';

function gmContext(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	return ctx;
}

function safeReturnHref(slug: string, from: string | null, kind: EntryKind): string {
	const base = `/c/${slug}`;
	if (from && (from === base || from.startsWith(`${base}/`)) && !from.includes('//')) return from;
	return `${base}/k/${kind}`;
}

export const load = ({ params, locals, url }) => {
	const { campaign } = gmContext(params.campaign, locals.viewer);
	const rawKind = url.searchParams.get('kind') ?? 'article';
	const kind = (rawKind in KINDS ? rawKind : 'article') as EntryKind;
	const cancelHref = safeReturnHref(campaign.slug, url.searchParams.get('from'), kind);

	const initial: EntryFormValues = {
		kind,
		name: '',
		summary: '',
		body: '',
		visibility: 'members',
		gmNote: '',
		characterRole: 'npc',
		characterTitle: ''
	};

	return { initial, cancelHref };
};

export const actions = {
	create: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const parsed = parseEntryForm(await request.formData(), 'article');
		if (!parsed.ok) {
			return fail(400, { message: parsed.message, values: parsed.values });
		}

		const created = createEntry(campaign.id, campaign.slug, viewer.id, parsed.values);
		redirect(303, `/c/${campaign.slug}/e/${created.id}`);
	}
};
