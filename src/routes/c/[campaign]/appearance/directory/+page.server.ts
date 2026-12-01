import { error, fail } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { directoryOf, saveDirectory } from '#lib/server/directory';
import { pickableEntries } from '#lib/server/relations';
import { visibleEntries } from '#lib/server/access';

// Appearance → World directory (GMs only): categories that organise
// references to existing entries.
function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
	return {
		directory: directoryOf(campaign),
		entries: pickableEntries(data, viewer, campaign),
		tags: [...new Set(visibleEntries(data, viewer, campaign).flatMap((e) => (e.tags ?? []).map((t) => t.toLocaleLowerCase())))].sort()
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		let raw: unknown;
		try {
			raw = JSON.parse(String(form.get('directory') ?? '{}'));
		} catch {
			return fail(400, { message: 'The directory could not be read.' });
		}
		saveDirectory(campaign.id, raw);
		return { saved: true };
	}
};
