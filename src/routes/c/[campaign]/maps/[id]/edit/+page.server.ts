import { error, fail, redirect } from '@sveltejs/kit';
import { mapImageFromForm } from '#lib/server/maps/assets';
import { manageContext } from '#lib/server/maps/context';
import { mapKindChoices } from '#lib/server/maps/defaults';
import { deleteMap, duplicateMap, findMap, readMapForm, setDefaultMap, setMapArchived, updateMap } from '#lib/server/maps/maps';
import { folderViews, mapView } from '#lib/server/maps/views';

function ctx(slug: string, id: string, viewer: App.Locals['viewer']) {
	const c = manageContext(slug, viewer);
	const map = findMap(c.data, c.campaign, id);
	if (!map) error(404, 'Not found');
	return { ...c, map };
}

export const load = ({ params, locals }) => {
	const { data, campaign, map } = ctx(params.campaign, params.id, locals.viewer);
	const view = mapView(data, campaign, map);
	return {
		map: view,
		markerCount: data.mapMarkers.filter((m) => m.mapId === map.id).length,
		folders: folderViews(data, campaign, null),
		kinds: mapKindChoices(map.kind),
		values: {
			name: map.name,
			summary: map.summary,
			kind: map.kind,
			folderId: map.folderId,
			gmOnly: map.visibility === 'gm',
			scale: map.scale,
			bounds: map.bounds,
			grid: map.grid,
			imageUrl: view.imageUrl,
			width: view.width,
			height: view.height
		}
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { data, campaign, viewer, map } = ctx(params.campaign, params.id, locals.viewer);
		const form = await request.formData();
		const input = readMapForm(data, campaign, form, map);
		if ('error' in input) return fail(400, { error: input.error });
		const image = await mapImageFromForm(campaign.worldId, form);
		if (image && 'error' in image) return fail(400, { error: image.error });
		updateMap(campaign, viewer, map.id, input, image);
		redirect(303, `/c/${campaign.slug}/maps/${map.id}?saved=1`);
	},
	duplicate: async ({ params, locals }) => {
		const { campaign, viewer, map } = ctx(params.campaign, params.id, locals.viewer);
		const id = duplicateMap(campaign, viewer, map.id);
		if (!id) return fail(404, { error: 'That map no longer exists.' });
		redirect(303, `/c/${campaign.slug}/maps/${id}/edit?duplicated=1`);
	},
	archive: async ({ params, locals }) => {
		const { campaign, viewer, map } = ctx(params.campaign, params.id, locals.viewer);
		setMapArchived(campaign, viewer, map.id, true);
		return { done: 'Map archived. Players can no longer see it.' };
	},
	restore: async ({ params, locals }) => {
		const { campaign, viewer, map } = ctx(params.campaign, params.id, locals.viewer);
		setMapArchived(campaign, viewer, map.id, false);
		return { done: 'Map restored.' };
	},
	makeDefault: async ({ params, locals }) => {
		const { campaign, map } = ctx(params.campaign, params.id, locals.viewer);
		if (!setDefaultMap(campaign, map.id)) return fail(400, { error: 'An archived map can’t be the default.' });
		return { done: 'This is now the default map.' };
	},
	delete: async ({ params, locals, request }) => {
		const { campaign, map } = ctx(params.campaign, params.id, locals.viewer);
		const f = await request.formData();
		if (f.get('confirm') !== map.name) return fail(400, { deleteError: 'Type the map’s name to confirm.' });
		deleteMap(campaign, map.id);
		redirect(303, `/c/${campaign.slug}/maps?deleted=1`);
	}
};
