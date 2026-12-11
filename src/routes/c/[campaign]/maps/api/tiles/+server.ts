import { json } from '@sveltejs/kit';
import { cleanTile, MAP_LIMITS } from '#lib/server/maps';
import { mutate } from '#lib/server/store';
import { DEFAULT_TILE } from '#lib/hexmap/tiles';
import type { CustomTile } from '#lib/types';
import { body, gmContext } from '../guard';

/** Create or update custom tiles. Body: { tiles: [...] } — a tile with a known id is an edit. */
export const POST = async ({ params, locals, request }) => {
	const { data, campaign } = gmContext(params.campaign, locals.viewer);
	const raw = (await body(request)).tiles;
	if (!Array.isArray(raw) || raw.length === 0) return json({ message: 'No tiles to save.' }, { status: 400 });
	const mine = data.customTiles.filter((t) => t.campaignId === campaign.id);
	const out: CustomTile[] = [];
	for (const r of raw) {
		const existing = mine.find((t) => t.id === r?.id);
		const res = cleanTile(data, campaign, r, existing);
		if (!res.ok) return json({ message: res.message }, { status: 400 });
		out.push(res.value);
	}
	const added = out.filter((t) => !mine.some((m) => m.id === t.id)).length;
	if (mine.length + added > MAP_LIMITS.maxTiles) return json({ message: `A campaign can hold up to ${MAP_LIMITS.maxTiles} custom tiles.` }, { status: 400 });
	mutate((d) => {
		for (const t of out) {
			const i = d.customTiles.findIndex((x) => x.id === t.id);
			if (i >= 0) d.customTiles[i] = t;
			else d.customTiles.push(t);
		}
	});
	return json({ tiles: out });
};

/** Delete custom tiles and wipe them from every map in the campaign. Body: { ids: [...] } */
export const DELETE = async ({ params, locals, request }) => {
	const { campaign } = gmContext(params.campaign, locals.viewer);
	const ids = (await body(request)).ids;
	if (!Array.isArray(ids)) return json({ message: 'No tiles named.' }, { status: 400 });
	const gone = new Set(ids.map(String));
	mutate((d) => {
		d.customTiles = d.customTiles.filter((t) => !(t.campaignId === campaign.id && gone.has(t.id)));
		for (const m of d.maps) {
			if (m.campaignId !== campaign.id) continue;
			if (gone.has(m.defaultTile)) m.defaultTile = DEFAULT_TILE;
			for (const layer of [m.cells, m.icons]) for (const k of Object.keys(layer)) if (gone.has(layer[k])) delete layer[k];
		}
	});
	return json({ ok: true });
};
