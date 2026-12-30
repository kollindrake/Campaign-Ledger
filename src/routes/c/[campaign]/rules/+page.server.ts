import { CHUNK_BYTES } from '#lib/server/chunked-upload';
import { error, fail } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import {
	canManageRulebooks,
	createRulebook,
	deleteRulebook,
	maxRulebookBytes,
	MAX_COVER,
	readPages,
	readRulebookInput,
	rulebookView,
	saveCover,
	updateRulebook,
	visibleRulebooks
} from '#lib/server/rulebooks';

export const load = ({ params, locals }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const canManage = canManageRulebooks(viewer, campaign);
	return {
		rulebooks: visibleRulebooks(viewer, campaign).map((r) => rulebookView(campaign, r)),
		canManage,
		upload: canManage ? { maxBytes: maxRulebookBytes(), chunkBytes: CHUNK_BYTES } : null
	};
};

/** Rulebook changes need Manage Rules Library; anyone else gets a 404 like a missing page. */
function manage(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (!canManageRulebooks(viewer, ctx.campaign)) error(404, 'Not found');
	return ctx;
}

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');

export const actions = {
	create: async ({ params, locals, request }) => {
		const { campaign, viewer } = manage(params.campaign, locals.viewer);
		const f = await request.formData();
		const input = readRulebookInput(f);
		if ('error' in input) return fail(400, { error: input.error });
		let cover: string | null = null;
		const c = f.get('cover');
		if (c instanceof File && c.size && c.size <= MAX_COVER) cover = saveCover(campaign.id, Buffer.from(await c.arrayBuffer()));
		const r = createRulebook(campaign, viewer, input, {
			file: str(f.get('file')),
			pages: readPages(f.get('pages')),
			cover
		});
		if ('error' in r) return fail(400, { error: r.error });
		return { done: `“${input.title}” added to the library.`, id: r.id };
	},
	update: async ({ params, locals, request }) => {
		const { campaign, viewer } = manage(params.campaign, locals.viewer);
		const f = await request.formData();
		const input = readRulebookInput(f);
		if ('error' in input) return fail(400, { error: input.error });
		if (!updateRulebook(campaign, viewer, str(f.get('id')), input)) return fail(404, { error: 'That rulebook no longer exists.' });
		return { done: 'Rulebook saved.' };
	},
	delete: async ({ params, locals, request }) => {
		const { campaign } = manage(params.campaign, locals.viewer);
		if (!deleteRulebook(campaign, str((await request.formData()).get('id')))) return fail(404, { error: 'That rulebook no longer exists.' });
		return { done: 'Rulebook deleted.' };
	}
};
