import { json } from '@sveltejs/kit';
import { cleanNewMap, createMap } from '#lib/server/maps';
import { mutate } from '#lib/server/store';
import { body, gmContext } from './guard';

/** Create a map. */
export const POST = async ({ params, locals, request }) => {
	const { data, campaign, viewer } = gmContext(params.campaign, locals.viewer);
	const res = cleanNewMap(data, campaign, await body(request));
	if (!res.ok) return json({ message: res.message }, { status: 400 });
	const { name, cols, rows, defaultTile } = res.value;
	const map = createMap(campaign, viewer, name, cols, rows, defaultTile);
	mutate((d) => d.maps.push(map));
	return json({ id: map.id }, { status: 201 });
};
