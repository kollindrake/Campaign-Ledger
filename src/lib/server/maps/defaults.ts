import type { MapGrid, MapKind, MapMarkerCategory } from '#lib/types';

// Defaults for world maps, and the data upgrade that adds them (v12 -> v13).

export const MAP_KINDS: { id: MapKind; label: string; hint: string }[] = [
	{ id: 'world', label: 'World map', hint: 'The whole world or a continent' },
	{ id: 'region', label: 'Regional map', hint: 'A kingdom, province or wilderness' },
	{ id: 'settlement', label: 'Settlement map', hint: 'A city, town or village' },
	{ id: 'interior', label: 'Interior map', hint: 'A building, ship or floor plan' },
	{ id: 'dungeon', label: 'Dungeon map', hint: 'Caves, ruins and vaults' },
	{ id: 'hex', label: 'Hex map', hint: 'A hexcrawl or grid-based region' }
];

export const MAP_KIND_LABEL = Object.fromEntries(MAP_KINDS.map((k) => [k.id, k.label])) as Record<MapKind, string>;

/** Kinds no longer offered. Maps that already have one keep it, so their labels and data stay valid. */
const RETIRED_MAP_KINDS: MapKind[] = ['interior', 'dungeon'];

/** The kinds the map form offers: the current ones, plus the map's own if that is retired. */
export const mapKindChoices = (current?: MapKind) => MAP_KINDS.filter((k) => k.id === current || !RETIRED_MAP_KINDS.includes(k.id));

export function defaultGrid(kind: MapKind): MapGrid {
	return { type: kind === 'hex' ? 'hex' : 'none', size: 0.04, orientation: 'flat', color: '#1d1a16', opacity: 0.35, visible: kind === 'hex' };
}

export const DEFAULT_BOUNDS = { padding: 0.25, minZoom: -1, maxZoom: 3 };

/** The marker categories every world starts with. GMs can rename, recolour, add and delete them. */
const STARTER_CATEGORIES: { key: string; name: string; description: string; icon: string; color: string }[] = [
	{ key: 'settlements', name: 'Settlements', description: 'Cities, villages, outposts', icon: 'castle', color: '#8a3a2a' },
	{ key: 'locations', name: 'Locations', description: 'Ruins, landmarks, vaults', icon: 'ruins', color: '#5b4a8a' },
	{ key: 'organizations', name: 'Organizations', description: 'Faction headquarters, territories', icon: 'flag', color: '#1f6a85' },
	{ key: 'encounters', name: 'Encounters', description: 'Points of interest, encounter sites', icon: 'sword', color: '#b0382a' },
	{ key: 'quests', name: 'Quests', description: 'Objectives, destinations', icon: 'star', color: '#b07d12' },
	{ key: 'travel', name: 'Travel', description: 'Roads, checkpoints, camps', icon: 'tent', color: '#2e7a4c' },
	{ key: 'custom', name: 'Custom', description: 'Anything else', icon: 'pin', color: '#655d52' }
];

export function starterCategories(worldId: string, now: string): MapMarkerCategory[] {
	return STARTER_CATEGORIES.map((c, i) => ({
		id: `mc-${worldId.replace(/^w-/, '')}-${c.key}`,
		worldId,
		name: c.name,
		description: c.description,
		icon: c.icon,
		color: c.color,
		order: i,
		createdAt: now,
		updatedAt: now
	}));
}

type Raw = Record<string, unknown> & { version: number };

/**
 * v12 -> v13: world maps. Four new collections; every world gets the starter
 * marker categories. Nothing existing changes (campaigns read missing map
 * settings as the defaults).
 */
export function mapsUpgrade(d: Raw, now = new Date().toISOString()): Raw {
	const worlds = (d.worlds as { id: string }[] | undefined) ?? [];
	const existing = (d.mapMarkerCategories as MapMarkerCategory[] | undefined) ?? [];
	const have = new Set(existing.map((c) => c.worldId));
	return {
		...d,
		version: 13,
		maps: d.maps ?? [],
		mapFolders: d.mapFolders ?? [],
		mapMarkerCategories: [...existing, ...worlds.filter((w) => !have.has(w.id)).flatMap((w) => starterCategories(w.id, now))],
		mapMarkers: d.mapMarkers ?? []
	};
}
