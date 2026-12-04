import { error, fail } from '@sveltejs/kit';
import { MAX_MARKER_IMAGE, saveMapAsset } from '#lib/server/maps/assets';
import { mapContext } from '#lib/server/maps/context';
import { createMarker, deleteMarker, moveMarker, readMarkerInput, updateMarker } from '#lib/server/maps/maps';
import { pickableEntries } from '#lib/server/relations';
import { categoryViews, mapView, markerViews } from '#lib/server/maps/views';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, map, canManage } = mapContext(params.campaign, params.id, locals.viewer);
	return {
		map: mapView(data, campaign, map),
		markers: markerViews(data, viewer, campaign, map),
		categories: categoryViews(data, campaign),
		canManage,
		entries: canManage ? pickableEntries(data, viewer, campaign) : []
	};
};

/** Marker changes: only for viewers who may manage maps; anyone else gets a 404 like a missing page. */
function manage(params: { campaign: string; id: string }, viewer: App.Locals['viewer']) {
	const ctx = mapContext(params.campaign, params.id, viewer);
	if (!ctx.canManage) error(404, 'Not found');
	return ctx;
}

const parse = (v: FormDataEntryValue | null): unknown => {
	try {
		return typeof v === 'string' ? JSON.parse(v) : null;
	} catch {
		return null;
	}
};

export const actions = {
	saveMarker: async ({ params, locals, request }) => {
		const { data, campaign, viewer, map } = manage(params, locals.viewer);
		const f = await request.formData();
		const input = readMarkerInput(data, viewer, campaign, parse(f.get('marker')));
		if ('error' in input) return fail(400, { error: input.error });
		const id = typeof f.get('id') === 'string' && f.get('id') ? String(f.get('id')) : null;
		if (id) {
			if (!updateMarker(campaign, viewer, map.id, id, input)) return fail(404, { error: 'That marker no longer exists.' });
			return { saved: id };
		}
		const created = createMarker(campaign, viewer, map.id, input);
		if (!created) return fail(404, { error: 'This map no longer exists.' });
		return { saved: created };
	},
	moveMarker: async ({ params, locals, request }) => {
		const { campaign, viewer, map } = manage(params, locals.viewer);
		const f = await request.formData();
		if (!moveMarker(campaign, viewer, map.id, String(f.get('id') ?? ''), Number(f.get('x')), Number(f.get('y')))) return fail(404, { error: 'That marker no longer exists.' });
		return { moved: true };
	},
	deleteMarker: async ({ params, locals, request }) => {
		const { campaign, map } = manage(params, locals.viewer);
		const f = await request.formData();
		if (!deleteMarker(campaign, map.id, String(f.get('id') ?? ''))) return fail(404, { error: 'That marker no longer exists.' });
		return { deleted: true };
	},
	uploadImage: async ({ params, locals, request }) => {
		const { campaign } = manage(params, locals.viewer);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { error: 'Choose an image file.' });
		const saved = saveMapAsset(campaign.worldId, Buffer.from(await file.arrayBuffer()), MAX_MARKER_IMAGE);
		if ('error' in saved) return fail(400, { error: saved.error });
		return { file: saved.file };
	}
};
