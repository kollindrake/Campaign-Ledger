import crypto from 'node:crypto';
import type { Campaign, LedgerData, LedgerMap, MapFolder, MapImage, MapGrid, MapMarker, MapMarkerCategory, MapMarkerProperty, User, Visibility } from '#lib/types';
import { isMarkerIcon } from '#lib/map/icons';
import { canView, inScope } from '../access';
import { mutate } from '../store';
import { canManageMaps, mapSettings } from './access';
import { isMapAssetName, readMapAsset } from './assets';
import { DEFAULT_BOUNDS, defaultGrid, isMapKind } from './defaults';

// Creating and changing maps, map categories (folders), marker categories and
// markers. Callers check canManageMaps first (the route helpers in
// ./context do); these functions still refuse rows outside the campaign's
// world, so a forged id can never reach another world's data.

export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const nowIso = () => new Date().toISOString();
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, fallback: number) => {
	const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
	return Number.isFinite(n) ? n : fallback;
};
const vis = (v: unknown): Visibility => (v === 'gm' ? 'gm' : 'members');
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : fallback);

export function mapsOf(data: LedgerData, campaign: Campaign): LedgerMap[] {
	return (data.maps ?? []).filter((m) => inScope(m, campaign));
}
export function findMap(data: LedgerData, campaign: Campaign, id: string): LedgerMap | null {
	return mapsOf(data, campaign).find((m) => m.id === id) ?? null;
}
export function foldersOf(data: LedgerData, campaign: Campaign): MapFolder[] {
	return (data.mapFolders ?? []).filter((f) => f.worldId === campaign.worldId);
}

// ---------- maps ----------

export interface MapInput {
	name: string;
	summary: string;
	kind: LedgerMap['kind'];
	folderId: string | null;
	visibility: Visibility;
	scale: LedgerMap['scale'];
	bounds: LedgerMap['bounds'];
	grid: MapGrid;
}

/** Read the map details form (new map and map settings). */
export function readMapForm(data: LedgerData, campaign: Campaign, form: FormData, current?: LedgerMap): MapInput | { error: string } {
	const name = text(form.get('name'), 120);
	if (!name) return { error: 'Give the map a name.' };
	const kind = form.get('kind');
	if (!isMapKind(kind)) return { error: 'Choose what kind of map this is.' };
	const folderRaw = text(form.get('folderId'), 64);
	const folderId = folderRaw && foldersOf(data, campaign).some((f) => f.id === folderRaw) ? folderRaw : null;
	const across = num(form.get('scaleAcross'), 0);
	const unit = text(form.get('scaleUnit'), 24) || 'miles';
	const base = current?.grid ?? defaultGrid(kind);
	const gridType = form.get('gridType');
	const grid: MapGrid = form.has('gridType')
		? {
				type: gridType === 'square' || gridType === 'hex' ? gridType : 'none',
				size: clamp(num(form.get('gridSize'), base.size * 100) / 100, 0.005, 0.5),
				orientation: form.get('gridOrientation') === 'pointy' ? 'pointy' : 'flat',
				color: color(form.get('gridColor'), base.color),
				opacity: clamp(num(form.get('gridOpacity'), base.opacity * 100) / 100, 0.05, 1),
				visible: form.get('gridVisible') === 'on'
			}
		: base;
	const b = current?.bounds ?? DEFAULT_BOUNDS;
	return {
		name,
		summary: text(form.get('summary'), 600),
		kind,
		folderId,
		visibility: vis(form.get('visibility')),
		scale: across > 0 ? { across: Math.min(across, 1e9), unit } : null,
		bounds: form.has('padding')
			? {
					padding: clamp(num(form.get('padding'), b.padding * 100) / 100, 0, 1),
					minZoom: clamp(Math.round(num(form.get('minZoom'), b.minZoom)), -4, 0),
					maxZoom: clamp(Math.round(num(form.get('maxZoom'), b.maxZoom)), 0, 6)
				}
			: b,
		grid
	};
}

export function createMap(campaign: Campaign, viewer: User, input: MapInput, image: MapImage | null): string {
	const id = newId('map');
	const now = nowIso();
	mutate((d) => {
		d.maps ??= [];
		d.maps.push({
			id,
			worldId: campaign.worldId,
			campaignId: null,
			folderId: input.folderId,
			name: input.name,
			summary: input.summary,
			kind: input.kind,
			image,
			visibility: input.visibility,
			scale: input.scale,
			bounds: input.bounds,
			grid: input.grid,
			order: d.maps.length,
			archivedAt: null,
			createdAt: now,
			updatedAt: now,
			updatedBy: viewer.id
		});
		// the first map becomes the default
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		if (!mapSettings(c).defaultMapId) c.maps = { ...mapSettings(c), defaultMapId: id };
	});
	return id;
}

export function updateMap(campaign: Campaign, viewer: User, id: string, input: MapInput, image?: MapImage | null): boolean {
	return mutate((d) => {
		const m = findMap(d, campaign, id);
		if (!m) return false;
		Object.assign(m, input, { updatedAt: nowIso(), updatedBy: viewer.id });
		if (image) m.image = image;
		return true;
	});
}

/** A copy of the map and all its markers, unarchived and not the default. */
export function duplicateMap(campaign: Campaign, viewer: User, id: string): string | null {
	return mutate((d) => {
		const m = findMap(d, campaign, id);
		if (!m) return null;
		const now = nowIso();
		const copy: LedgerMap = { ...structuredClone(m), id: newId('map'), name: `${m.name} (copy)`.slice(0, 120), archivedAt: null, createdAt: now, updatedAt: now, updatedBy: viewer.id };
		d.maps.push(copy);
		const markers = (d.mapMarkers ?? []).filter((mk) => mk.mapId === m.id);
		d.mapMarkers.push(...markers.map((mk) => ({ ...structuredClone(mk), id: newId('mk'), mapId: copy.id, createdAt: now, updatedAt: now, updatedBy: viewer.id })));
		return copy.id;
	});
}

export function setMapArchived(campaign: Campaign, viewer: User, id: string, archived: boolean): boolean {
	return mutate((d) => {
		const m = findMap(d, campaign, id);
		if (!m) return false;
		m.archivedAt = archived ? nowIso() : null;
		m.updatedAt = nowIso();
		m.updatedBy = viewer.id;
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		if (archived && mapSettings(c).defaultMapId === id) c.maps = { ...mapSettings(c), defaultMapId: null };
		return true;
	});
}

/** Delete the map and its markers. Uploaded files stay in the asset store (another map may use them). */
export function deleteMap(campaign: Campaign, id: string): boolean {
	return mutate((d) => {
		const m = findMap(d, campaign, id);
		if (!m) return false;
		d.maps = d.maps.filter((x) => x.id !== id);
		d.mapMarkers = (d.mapMarkers ?? []).filter((mk) => mk.mapId !== id);
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		if (mapSettings(c).defaultMapId === id) c.maps = { ...mapSettings(c), defaultMapId: null };
		return true;
	});
}

export function setDefaultMap(campaign: Campaign, id: string | null): boolean {
	return mutate((d) => {
		if (id) {
			const m = findMap(d, campaign, id);
			if (!m || m.archivedAt) return false;
		}
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		c.maps = { ...mapSettings(c), defaultMapId: id };
		return true;
	});
}

export function setAssistantsManage(campaign: Campaign, allowed: boolean) {
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		c.maps = { ...mapSettings(c), assistantsManage: allowed };
	});
}

// ---------- map categories (folders) ----------

export const FOLDER_DEPTH_MAX = 6;

function folderDepth(folders: MapFolder[], id: string | null): number {
	let n = 0;
	for (let f = folders.find((x) => x.id === id); f && n < 100; f = folders.find((x) => x.id === f!.parentId)) n++;
	return n;
}

export function createFolder(campaign: Campaign, name: string, parentId: string | null): { id: string } | { error: string } {
	const clean = name.trim().slice(0, 80);
	if (!clean) return { error: 'Give the category a name.' };
	return mutate((d) => {
		d.mapFolders ??= [];
		const folders = foldersOf(d, campaign);
		if (parentId && !folders.some((f) => f.id === parentId)) return { error: 'That parent category no longer exists.' };
		if (folderDepth(folders, parentId) >= FOLDER_DEPTH_MAX) return { error: `Categories can be nested ${FOLDER_DEPTH_MAX} deep.` };
		const now = nowIso();
		const id = newId('mf');
		d.mapFolders.push({ id, worldId: campaign.worldId, parentId, name: clean, order: folders.length, createdAt: now, updatedAt: now });
		return { id };
	});
}

export function updateFolder(campaign: Campaign, id: string, name: string, parentId: string | null): { ok: true } | { error: string } {
	const clean = name.trim().slice(0, 80);
	if (!clean) return { error: 'Give the category a name.' };
	return mutate((d) => {
		const folders = foldersOf(d, campaign);
		const f = folders.find((x) => x.id === id);
		if (!f) return { error: 'That category no longer exists.' };
		if (parentId) {
			if (!folders.some((x) => x.id === parentId)) return { error: 'That parent category no longer exists.' };
			// no loops: the new parent can't be this folder or inside it
			for (let p = folders.find((x) => x.id === parentId); p; p = folders.find((x) => x.id === p!.parentId)) if (p.id === id) return { error: 'A category can’t go inside itself.' };
			if (folderDepth(folders, parentId) >= FOLDER_DEPTH_MAX) return { error: `Categories can be nested ${FOLDER_DEPTH_MAX} deep.` };
		}
		f.name = clean;
		f.parentId = parentId;
		f.updatedAt = nowIso();
		return { ok: true };
	});
}

/** Delete a category; its maps and subcategories move up to its parent. */
export function deleteFolder(campaign: Campaign, id: string): boolean {
	return mutate((d) => {
		const f = foldersOf(d, campaign).find((x) => x.id === id);
		if (!f) return false;
		for (const c of d.mapFolders) if (c.parentId === id) c.parentId = f.parentId;
		for (const m of d.maps) if (m.folderId === id && m.worldId === campaign.worldId) m.folderId = f.parentId;
		d.mapFolders = d.mapFolders.filter((x) => x.id !== id);
		return true;
	});
}

// ---------- marker categories ----------

export function readCategoryForm(form: FormData): Pick<MapMarkerCategory, 'name' | 'description' | 'icon' | 'color'> | { error: string } {
	const name = text(form.get('name'), 60);
	if (!name) return { error: 'Give the marker category a name.' };
	const icon = form.get('icon');
	return { name, description: text(form.get('description'), 200), icon: isMarkerIcon(icon) ? icon : 'pin', color: color(form.get('color'), '#655d52') };
}

export function saveCategory(campaign: Campaign, id: string | null, input: Pick<MapMarkerCategory, 'name' | 'description' | 'icon' | 'color'>): string | null {
	return mutate((d) => {
		d.mapMarkerCategories ??= [];
		const now = nowIso();
		if (id) {
			const c = d.mapMarkerCategories.find((x) => x.id === id && x.worldId === campaign.worldId);
			if (!c) return null;
			Object.assign(c, input, { updatedAt: now });
			return c.id;
		}
		const order = Math.max(-1, ...d.mapMarkerCategories.filter((c) => c.worldId === campaign.worldId).map((c) => c.order)) + 1;
		const nid = newId('mc');
		d.mapMarkerCategories.push({ id: nid, worldId: campaign.worldId, ...input, order, createdAt: now, updatedAt: now });
		return nid;
	});
}

/** Delete a marker category; its markers become uncategorised. */
export function deleteCategory(campaign: Campaign, id: string): boolean {
	return mutate((d) => {
		const c = (d.mapMarkerCategories ?? []).find((x) => x.id === id && x.worldId === campaign.worldId);
		if (!c) return false;
		d.mapMarkerCategories = d.mapMarkerCategories.filter((x) => x.id !== id);
		for (const mk of d.mapMarkers ?? []) if (mk.categoryId === id) mk.categoryId = null;
		return true;
	});
}

export function moveCategory(campaign: Campaign, id: string, dir: -1 | 1): void {
	mutate((d) => {
		const list = (d.mapMarkerCategories ?? []).filter((c) => c.worldId === campaign.worldId).sort((a, b) => a.order - b.order);
		const i = list.findIndex((c) => c.id === id);
		const j = i + dir;
		if (i < 0 || j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
		list.forEach((c, n) => (c.order = n));
	});
}

// ---------- markers ----------

export interface MarkerInput {
	x: number;
	y: number;
	name: string;
	description: string;
	icon: string | null;
	color: string | null;
	image: string | null;
	entryId: string | null;
	categoryId: string | null;
	tags: string[];
	properties: MapMarkerProperty[];
	visibility: Visibility;
}

/**
 * Read a marker sent by the map editor (JSON). The linked entry must be one
 * the editor can see in this campaign; the category must be this world's; the
 * image must already be in the asset store.
 */
export function readMarkerInput(data: LedgerData, viewer: User, campaign: Campaign, raw: unknown): MarkerInput | { error: string } {
	if (!raw || typeof raw !== 'object') return { error: 'The marker could not be read.' };
	const o = raw as Record<string, unknown>;
	const x = num(o.x, NaN);
	const y = num(o.y, NaN);
	if (!Number.isFinite(x) || !Number.isFinite(y)) return { error: 'The marker has no position.' };
	let entryId: string | null = null;
	if (typeof o.entryId === 'string' && o.entryId) {
		const e = data.entries.find((x) => x.id === o.entryId);
		if (!e || !canView(viewer, campaign, e)) return { error: 'The linked entry no longer exists.' };
		entryId = e.id;
	}
	let categoryId: string | null = null;
	if (typeof o.categoryId === 'string' && o.categoryId) {
		if (!(data.mapMarkerCategories ?? []).some((c) => c.id === o.categoryId && c.worldId === campaign.worldId)) return { error: 'That marker category no longer exists.' };
		categoryId = o.categoryId;
	}
	let image: string | null = null;
	if (typeof o.image === 'string' && o.image) {
		if (!isMapAssetName(o.image) || !readMapAsset(campaign.worldId, o.image)) return { error: 'The marker image could not be found. Upload it again.' };
		image = o.image;
	}
	const name = text(o.name, 120);
	if (!name && !entryId) return { error: 'Give the marker a name or link it to an entry.' };
	const tags = [...new Set((Array.isArray(o.tags) ? o.tags : typeof o.tags === 'string' ? o.tags.split(',') : []).map((t) => text(t, 40).toLowerCase()).filter(Boolean))].slice(0, 20);
	const properties = (Array.isArray(o.properties) ? o.properties : [])
		.map((p) => ({ name: text((p as MapMarkerProperty)?.name, 60), value: text((p as MapMarkerProperty)?.value, 500) }))
		.filter((p) => p.name)
		.slice(0, 30);
	return {
		x: clamp(x, 0, 1),
		y: clamp(y, 0, 1),
		name,
		description: text(o.description, 4000),
		icon: isMarkerIcon(o.icon) ? o.icon : null,
		color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : null,
		image,
		entryId,
		categoryId,
		tags,
		properties,
		visibility: vis(o.visibility)
	};
}

function markerScope(data: LedgerData, map: LedgerMap, entryId: string | null): string | null {
	const e = entryId ? data.entries.find((x) => x.id === entryId) : null;
	return map.campaignId ?? e?.campaignId ?? null;
}

export function createMarker(campaign: Campaign, viewer: User, mapId: string, input: MarkerInput): string | null {
	return mutate((d) => {
		const map = findMap(d, campaign, mapId);
		if (!map) return null;
		d.mapMarkers ??= [];
		const now = nowIso();
		const id = newId('mk');
		d.mapMarkers.push({ id, worldId: map.worldId, campaignId: markerScope(d, map, input.entryId), mapId: map.id, ...input, createdAt: now, updatedAt: now, updatedBy: viewer.id });
		return id;
	});
}

function findMarker(d: LedgerData, campaign: Campaign, mapId: string, id: string): { map: LedgerMap; marker: MapMarker } | null {
	const map = findMap(d, campaign, mapId);
	const marker = map && (d.mapMarkers ?? []).find((mk) => mk.id === id && mk.mapId === map.id);
	return map && marker ? { map, marker } : null;
}

export function updateMarker(campaign: Campaign, viewer: User, mapId: string, id: string, input: MarkerInput): boolean {
	return mutate((d) => {
		const f = findMarker(d, campaign, mapId, id);
		if (!f) return false;
		Object.assign(f.marker, input, { campaignId: markerScope(d, f.map, input.entryId), updatedAt: nowIso(), updatedBy: viewer.id });
		return true;
	});
}

export function moveMarker(campaign: Campaign, viewer: User, mapId: string, id: string, x: number, y: number): boolean {
	if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
	return mutate((d) => {
		const f = findMarker(d, campaign, mapId, id);
		if (!f) return false;
		f.marker.x = clamp(x, 0, 1);
		f.marker.y = clamp(y, 0, 1);
		f.marker.updatedAt = nowIso();
		f.marker.updatedBy = viewer.id;
		return true;
	});
}

export function deleteMarker(campaign: Campaign, mapId: string, id: string): boolean {
	return mutate((d) => {
		const f = findMarker(d, campaign, mapId, id);
		if (!f) return false;
		d.mapMarkers = d.mapMarkers.filter((mk) => mk !== f.marker);
		return true;
	});
}

export { canManageMaps };
