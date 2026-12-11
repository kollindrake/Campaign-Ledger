import { campaignContext } from '#lib/server/context';
import { mapFor, mapsIn, tilesIn } from '#lib/server/maps';
import { visibleEntries } from '#lib/server/access';
import { KINDS } from '#lib/nav';

export const load = ({ params, locals, url }) => {
	const { data, campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
	const maps = mapsIn(data, campaign);
	const wanted = url.searchParams.get('map');
	const active = maps.find((m) => m.id === wanted) ?? maps[0] ?? null;
	const { tiles, groups } = tilesIn(data, campaign);
	const map = active ? mapFor(data, viewer, campaign, active) : null;
	const wantedPin = url.searchParams.get('pin');
	const focusPin = map && wantedPin && map.pins.some((p) => p.id === wantedPin) ? wantedPin : null;
	const entries = visibleEntries(data, viewer, campaign)
		.map((e) => ({ id: e.id, name: e.name, kind: e.kind, kindLabel: KINDS[e.kind].singular, summary: e.summary, visibility: e.visibility }))
		.sort((a, b) => a.name.localeCompare(b.name));
	const wantedPinEntry = url.searchParams.get('pinEntry');
	const pinEntry = role === 'gm' && map && wantedPinEntry && entries.some((e) => e.id === wantedPinEntry) ? wantedPinEntry : null;
	return {
		role,
		maps: maps.map((m) => ({ id: m.id, name: m.name })),
		map,
		focusPin,
		pinEntry,
		tiles,
		groups,
		entries
	};
};
