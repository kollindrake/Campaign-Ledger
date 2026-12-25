import type { Campaign, LedgerData, LedgerMap, MapMarker, User } from '#lib/types';
import { KINDS } from '#lib/nav';
import type { MapFolderView, MapSummaryView, MapView, MarkerCategoryView, MarkerView } from '#lib/map/types';
import { categoriesFor, linkedEntry, mapSettings, visibleMaps, visibleMarkers } from './access';
import { foldersOf } from './maps';
import { MAP_KIND_LABEL } from './defaults';
import { entryKey } from '#lib/entry-url';

// Server → browser shapes for the map pages. Everything here is already
// filtered for the viewer (see ./access); the browser never receives a map,
// marker or linked entry it may not see.

export const assetUrl = (campaign: Campaign, file: string | null | undefined) => (file ? `/c/${campaign.slug}/map-assets/${file}` : null);

export function mapSummaries(data: LedgerData, viewer: User, campaign: Campaign): MapSummaryView[] {
	const def = mapSettings(campaign).defaultMapId;
	return visibleMaps(data, viewer, campaign)
		.map((m) => ({
			id: m.id,
			name: m.name,
			summary: m.summary,
			kind: m.kind,
			kindLabel: MAP_KIND_LABEL[m.kind],
			folderId: m.folderId,
			gmOnly: m.visibility === 'gm',
			archived: !!m.archivedAt,
			isDefault: m.id === def,
			imageUrl: assetUrl(campaign, m.image?.thumb ?? m.image?.file),
			width: m.image?.width ?? 0,
			height: m.image?.height ?? 0,
			markerCount: visibleMarkers(data, viewer, campaign, m).length,
			updatedAt: m.updatedAt
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** Map categories. Players only see the ones that lead to a map they can see. */
export function folderViews(data: LedgerData, campaign: Campaign, maps: MapSummaryView[] | null): MapFolderView[] {
	const all = foldersOf(data, campaign);
	let keep = all;
	if (maps) {
		const byId = new Map(all.map((f) => [f.id, f]));
		const used = new Set<string>();
		for (const m of maps) for (let f = m.folderId ? byId.get(m.folderId) : undefined; f && !used.has(f.id); f = f.parentId ? byId.get(f.parentId) : undefined) used.add(f.id);
		keep = all.filter((f) => used.has(f.id));
	}
	return keep.map((f) => ({ id: f.id, parentId: f.parentId, name: f.name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function categoryViews(data: LedgerData, campaign: Campaign): MarkerCategoryView[] {
	return categoriesFor(data, campaign).map((c) => ({ id: c.id, name: c.name, description: c.description, icon: c.icon, color: c.color }));
}

export function mapView(data: LedgerData, campaign: Campaign, m: LedgerMap): MapView {
	const folders = foldersOf(data, campaign);
	const path: MapFolderView[] = [];
	for (let f = folders.find((x) => x.id === m.folderId); f && path.length < 20; f = folders.find((x) => x.id === f!.parentId)) path.unshift({ id: f.id, parentId: f.parentId, name: f.name });
	return {
		id: m.id,
		name: m.name,
		summary: m.summary,
		kind: m.kind,
		kindLabel: MAP_KIND_LABEL[m.kind],
		imageUrl: assetUrl(campaign, m.image?.file),
		width: m.image?.width ?? 0,
		height: m.image?.height ?? 0,
		scale: m.scale,
		bounds: m.bounds,
		grid: m.grid,
		gmOnly: m.visibility === 'gm',
		archived: !!m.archivedAt,
		isDefault: mapSettings(campaign).defaultMapId === m.id,
		folderPath: path
	};
}

export function markerViews(data: LedgerData, viewer: User, campaign: Campaign, map: LedgerMap): MarkerView[] {
	const cats = new Map(categoriesFor(data, campaign).map((c) => [c.id, c]));
	return visibleMarkers(data, viewer, campaign, map).map((mk) => markerView(data, viewer, campaign, mk, cats.get(mk.categoryId ?? '')));
}

function markerView(data: LedgerData, viewer: User, campaign: Campaign, mk: MapMarker, cat?: { icon: string; color: string }): MarkerView {
	const e = linkedEntry(data, viewer, campaign, mk);
	return {
		id: mk.id,
		x: mk.x,
		y: mk.y,
		name: mk.name,
		label: mk.name || e?.name || 'Unnamed place',
		description: mk.description,
		icon: mk.icon ?? cat?.icon ?? 'pin',
		color: mk.color ?? cat?.color ?? '#2c6623',
		ownIcon: mk.icon,
		ownColor: mk.color,
		image: mk.image,
		imageUrl: assetUrl(campaign, mk.image),
		categoryId: cat ? mk.categoryId : null,
		tags: mk.tags,
		properties: mk.properties,
		gmOnly: mk.visibility === 'gm',
		entry: e
			? { id: e.id, name: e.name, kind: e.kind, kindLabel: KINDS[e.kind].singular, summary: e.summary, href: `/c/${campaign.slug}/e/${entryKey(e)}`, gmOnly: e.visibility === 'gm' }
			: null
	};
}
