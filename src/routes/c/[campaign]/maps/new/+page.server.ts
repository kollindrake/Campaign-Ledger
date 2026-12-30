import { fail, redirect } from '@sveltejs/kit';
import { mapImageFromForm } from '#lib/server/maps/assets';
import { manageContext } from '#lib/server/maps/context';
import { DEFAULT_BOUNDS, defaultGrid, mapKindChoices } from '#lib/server/maps/defaults';
import { createMap, readMapForm } from '#lib/server/maps/maps';
import { folderViews } from '#lib/server/maps/views';

export const load = ({ params, locals, url }) => {
	const { data, campaign } = manageContext(params.campaign, locals.viewer);
	const folderId = url.searchParams.get('folder');
	return {
		folders: folderViews(data, campaign, null),
		kinds: mapKindChoices(),
		values: {
			name: '',
			summary: '',
			kind: 'world' as const,
			folderId: folderId && data.mapFolders.some((f) => f.id === folderId) ? folderId : null,
			gmOnly: false,
			scale: null,
			bounds: DEFAULT_BOUNDS,
			grid: defaultGrid('world'),
			imageUrl: null,
			width: 0,
			height: 0
		}
	};
};

export const actions = {
	default: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = manageContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const input = readMapForm(data, campaign, form);
		if ('error' in input) return fail(400, { error: input.error });
		const image = await mapImageFromForm(campaign.worldId, form);
		if (image && 'error' in image) return fail(400, { error: image.error });
		if (!image) return fail(400, { error: 'Choose a map image.' });
		const id = createMap(campaign, viewer, input, image);
		redirect(303, `/c/${campaign.slug}/maps/${id}?created=1`);
	}
};
