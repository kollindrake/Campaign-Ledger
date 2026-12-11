import { error, json } from '@sveltejs/kit';
import { applyMap, cleanMap, isStaleMapSave, MAP_CONFLICT_MESSAGE, mapFor } from '#lib/server/maps';
import { mutate } from '#lib/server/store';
import { body, gmContext } from '../guard';

function find(slug: string, id: string, viewer: App.Locals['viewer']) {
	const ctx = gmContext(slug, viewer);
	const map = ctx.data.maps.find((m) => m.id === id && m.campaignId === ctx.campaign.id);
	if (!map) error(404, 'Map not found');
	return { ...ctx, map };
}

/** Save the whole map: name, size, default tile, terrain, icons, borders, pins. */
export const PUT = async ({ params, locals, request }) => {
	const { data, campaign, viewer, map } = find(params.campaign, params.id, locals.viewer);
	const raw = await body(request);
	const res = cleanMap(data, viewer, campaign, raw);
	if (!res.ok) return json({ message: res.message }, { status: 400 });
	if (!data.maps.includes(map)) error(404, 'Map not found');
	if (isStaleMapSave(map, raw.updatedAt)) {
		return json({ message: MAP_CONFLICT_MESSAGE, updatedAt: map.updatedAt }, { status: 409 });
	}
	mutate(() => applyMap(map, res.value, viewer));
	return json({ map: mapFor(data, viewer, campaign, map) });
};

export const DELETE = ({ params, locals }) => {
	const { map } = find(params.campaign, params.id, locals.viewer);
	mutate((d) => {
		d.maps = d.maps.filter((m) => m !== map);
	});
	return json({ ok: true });
};
