import type { Campaign, CustomTile, HexBorder, HexMap, LedgerData, MapPin, PinShape, TileGroup, TileLayer, User } from '#lib/types';
import { canonicalEdge, inBounds, mapSize, parseKey } from '#lib/hexmap/geometry';
import { BUILTIN_GROUPS, BUILTIN_TILES, DEFAULT_TILE } from '#lib/hexmap/tiles';
import { canView, roleIn } from './access';

// Hex maps: members read, GMs write. Pins may link to entries; a linked entry
// the viewer cannot see removes the pin from that viewer's copy of the map, so
// a GM-only place never leaks through a label or a position.

export const MAP_LIMITS = { minSize: 3, maxSize: 80, maxPins: 300, maxBorders: 6000, maxTiles: 400, maxGroups: 60, maxImage: 120_000 };

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/i;
const SHAPES: PinShape[] = ['pin', 'circle', 'diamond', 'star', 'flag'];
const LAYERS: TileLayer[] = ['terrain', 'icon'];

export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function mapsIn(data: LedgerData, campaign: Campaign) {
	return data.maps.filter((m) => m.campaignId === campaign.id);
}

/** The map as this viewer may see it. */
export function mapFor(data: LedgerData, viewer: User, campaign: Campaign, map: HexMap): HexMap {
	const isGm = roleIn(campaign, viewer) === 'gm';
	const pins: MapPin[] = [];
	for (const p of map.pins) {
		if (!p.entryId) {
			pins.push(p);
			continue;
		}
		const entry = data.entries.find((e) => e.id === p.entryId);
		const ok = !!entry && canView(viewer, campaign, entry);
		if (ok) pins.push(p);
		else if (isGm) pins.push({ ...p, entryId: null }); // deleted entry: keep the pin, drop the link
	}
	return { ...map, pins };
}

export interface EntryMapPin {
	mapId: string;
	mapName: string;
	pinId: string;
	label: string;
}

/** Visible map pins linking to an entry, using the same visibility rules as mapFor. */
export function pinsForEntry(data: LedgerData, viewer: User, campaign: Campaign, entryId: string): EntryMapPin[] {
	const out: EntryMapPin[] = [];
	for (const map of mapsIn(data, campaign)) {
		for (const p of mapFor(data, viewer, campaign, map).pins) {
			if (p.entryId === entryId) {
				out.push({ mapId: map.id, mapName: map.name, pinId: p.id, label: p.label });
			}
		}
	}
	return out;
}

export function tilesIn(data: LedgerData, campaign: Campaign) {
	return {
		tiles: data.customTiles.filter((t) => t.campaignId === campaign.id),
		groups: data.tileGroups.filter((g) => g.campaignId === campaign.id)
	};
}

function knownTile(data: LedgerData, campaign: Campaign, id: unknown, layer?: TileLayer): id is string {
	if (typeof id !== 'string') return false;
	const builtin = BUILTIN_TILES.find((t) => t.id === id);
	if (builtin) return !layer || builtin.layer === layer;
	return data.customTiles.some((t) => t.id === id && t.campaignId === campaign.id && (!layer || t.layer === layer));
}

const clampInt = (v: unknown, lo: number, hi: number) => {
	const n = Math.round(Number(v));
	return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};

type Result<T> = { ok: true; value: T } | { ok: false; message: string };

export interface MapInput {
	name: string;
	cols: number;
	rows: number;
	defaultTile: string;
	cells: Record<string, string>;
	icons: Record<string, string>;
	borders: HexBorder[];
	pins: MapPin[];
}

/** Validate a full map save from the editor. Unknown tiles and out-of-range cells are dropped. */
export function cleanMap(data: LedgerData, viewer: User, campaign: Campaign, raw: unknown): Result<MapInput> {
	if (!raw || typeof raw !== 'object') return { ok: false, message: 'Map data is missing.' };
	const m = raw as Record<string, unknown>;
	const name = String(m.name ?? '').trim().slice(0, 80);
	if (!name) return { ok: false, message: 'Give the map a name.' };
	const cols = clampInt(m.cols, MAP_LIMITS.minSize, MAP_LIMITS.maxSize);
	const rows = clampInt(m.rows, MAP_LIMITS.minSize, MAP_LIMITS.maxSize);
	if (cols === null || rows === null) return { ok: false, message: 'Map size must be a number.' };
	const defaultTile = knownTile(data, campaign, m.defaultTile, 'terrain') ? (m.defaultTile as string) : DEFAULT_TILE;

	const layer = (src: unknown, kind: TileLayer, skip?: string) => {
		const out: Record<string, string> = {};
		if (!src || typeof src !== 'object') return out;
		for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
			if (!/^\d+,\d+$/.test(k)) continue;
			const { c, r } = parseKey(k);
			if (!inBounds(c, r, cols, rows) || v === skip || !knownTile(data, campaign, v, kind)) continue;
			out[k] = v;
		}
		return out;
	};

	const borders: HexBorder[] = [];
	const seen = new Set<string>();
	for (const b of Array.isArray(m.borders) ? m.borders : []) {
		if (borders.length >= MAP_LIMITS.maxBorders) break;
		const c = clampInt(b?.c, 0, cols - 1);
		const r = clampInt(b?.r, 0, rows - 1);
		const e = clampInt(b?.e, 0, 5);
		if (c === null || r === null || e === null || c !== b.c || r !== b.r || e !== b.e || !HEX.test(String(b?.color))) continue;
		const k = canonicalEdge(c, r, e, cols, rows);
		const id = `${k.c},${k.r},${k.e}`;
		if (seen.has(id)) continue;
		seen.add(id);
		borders.push({ ...k, color: String(b.color).toLowerCase() });
	}

	const size = mapSize(cols, rows);
	const visible = new Set(data.entries.filter((e) => canView(viewer, campaign, e)).map((e) => e.id));
	const pins: MapPin[] = [];
	for (const p of Array.isArray(m.pins) ? m.pins : []) {
		if (pins.length >= MAP_LIMITS.maxPins) break;
		const x = Number(p?.x);
		const y = Number(p?.y);
		if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > size.w || y > size.h) continue;
		const sizeN = Number(p?.size);
		pins.push({
			id: typeof p?.id === 'string' && ID.test(p.id) ? p.id : newId('pin'),
			x: Math.round(x * 1000) / 1000,
			y: Math.round(y * 1000) / 1000,
			label: String(p?.label ?? '').trim().slice(0, 80),
			shape: SHAPES.includes(p?.shape) ? p.shape : 'pin',
			color: HEX.test(String(p?.color)) ? String(p.color).toLowerCase() : '#d23c3c',
			size: Number.isFinite(sizeN) ? Math.min(2, Math.max(0.6, sizeN)) : 1,
			entryId: typeof p?.entryId === 'string' && visible.has(p.entryId) ? p.entryId : null
		});
	}

	return {
		ok: true,
		value: { name, cols, rows, defaultTile, cells: layer(m.cells, 'terrain', defaultTile), icons: layer(m.icons, 'icon'), borders, pins }
	};
}

export const MAP_CONFLICT_MESSAGE = 'This map changed elsewhere — reload';

/** True when a save was based on an older (or missing) version of the map. */
export function isStaleMapSave(map: HexMap, expectedUpdatedAt: unknown): boolean {
	return typeof expectedUpdatedAt !== 'string' || expectedUpdatedAt !== map.updatedAt;
}

/**
 * Apply a GM save. Pins the GM's view hid (none today, since GMs see every
 * entry) are kept; pins linked to entries that vanished keep their place.
 */
export function applyMap(map: HexMap, input: MapInput, viewer: User) {
	const nowMs = Date.now();
	const prevMs = Date.parse(map.updatedAt);
	const updatedAt = new Date(Number.isFinite(prevMs) && nowMs <= prevMs ? prevMs + 1 : nowMs).toISOString();
	Object.assign(map, input, { updatedAt, updatedBy: viewer.id });
}

export function createMap(campaign: Campaign, viewer: User, name: string, cols: number, rows: number, defaultTile: string): HexMap {
	const now = new Date().toISOString();
	return {
		id: newId('map'),
		campaignId: campaign.id,
		name,
		cols,
		rows,
		defaultTile,
		cells: {},
		icons: {},
		borders: [],
		pins: [],
		createdAt: now,
		updatedAt: now,
		updatedBy: viewer.id
	};
}

export function cleanNewMap(data: LedgerData, campaign: Campaign, raw: Record<string, unknown>): Result<{ name: string; cols: number; rows: number; defaultTile: string }> {
	const name = String(raw.name ?? '').trim().slice(0, 80);
	if (!name) return { ok: false, message: 'Give the map a name.' };
	const cols = clampInt(raw.cols, MAP_LIMITS.minSize, MAP_LIMITS.maxSize);
	const rows = clampInt(raw.rows, MAP_LIMITS.minSize, MAP_LIMITS.maxSize);
	if (cols === null || rows === null) return { ok: false, message: 'Map size must be a number.' };
	const defaultTile = knownTile(data, campaign, raw.defaultTile, 'terrain') ? (raw.defaultTile as string) : DEFAULT_TILE;
	return { ok: true, value: { name, cols, rows, defaultTile } };
}

export function cleanTile(data: LedgerData, campaign: Campaign, raw: unknown, existing?: CustomTile): Result<CustomTile> {
	if (!raw || typeof raw !== 'object') return { ok: false, message: 'Tile data is missing.' };
	const t = raw as Record<string, unknown>;
	const name = String(t.name ?? '').trim().slice(0, 60);
	if (!name) return { ok: false, message: 'Every tile needs a name.' };
	const layer = existing?.layer ?? (LAYERS.includes(t.layer as TileLayer) ? (t.layer as TileLayer) : null);
	if (!layer) return { ok: false, message: 'Unknown tile layer.' };
	const color = HEX.test(String(t.color)) ? String(t.color).toLowerCase() : '#8cc152';
	let image: string | undefined;
	if (t.image != null && t.image !== '') {
		const s = String(t.image);
		if (!/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/.test(s)) return { ok: false, message: `“${name}”: the image must be a PNG, JPEG, WebP or SVG.` };
		if (s.length > MAP_LIMITS.maxImage) return { ok: false, message: `“${name}”: the image is too large. Try a smaller picture.` };
		image = s;
	}
	const groupId =
		typeof t.groupId === 'string' && data.tileGroups.some((g) => g.id === t.groupId && g.campaignId === campaign.id && g.layer === layer) ? t.groupId : null;
	return {
		ok: true,
		value: {
			id: existing?.id ?? newId('tile'),
			campaignId: campaign.id,
			layer,
			name,
			color,
			image,
			mode: t.mode === 'icon' ? 'icon' : 'texture',
			groupId
		}
	};
}

/** Replace the campaign's custom groups with an edited list (order preserved). */
export function cleanGroups(campaign: Campaign, raw: unknown): Result<TileGroup[]> {
	if (!Array.isArray(raw)) return { ok: false, message: 'Group list is missing.' };
	if (raw.length > MAP_LIMITS.maxGroups) return { ok: false, message: 'Too many groups.' };
	const out: TileGroup[] = [];
	for (const g of raw) {
		const name = String(g?.name ?? '').trim().slice(0, 40);
		if (!name) return { ok: false, message: 'Every group needs a name.' };
		if (!LAYERS.includes(g?.layer)) return { ok: false, message: 'Unknown group layer.' };
		const id = typeof g?.id === 'string' && ID.test(g.id) && !BUILTIN_GROUPS.some((b) => b.id === g.id) ? g.id : newId('grp');
		out.push({ id, campaignId: campaign.id, layer: g.layer, name });
	}
	return { ok: true, value: out };
}
