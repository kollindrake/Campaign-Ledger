import type { Campaign, CampaignMapSettings, Entry, LedgerData, LedgerMap, MapMarker, MapMarkerCategory, User } from '#lib/types';
import { canView, inScope, isMember, may } from '../access';

// Who may see and change world maps. Every map read goes through these
// functions on the server; nothing is filtered in the browser.
//
// - Manage Maps creates, edits, archives and deletes them, and sees them all;
//   View GM-only Content (server-wide) sees them all.
// - Everyone else, and staff previewing as a player, see a map only when it
//   is shared (visibility "members") and not archived, and a marker only when
//   its map is visible to them and the marker itself is shared.
// - A marker's linked entry is a separate check (canView): a player can see
//   a shared marker without learning anything about a GM-only entry behind
//   it. Its name then shows only the marker's own name.

export function mapSettings(campaign: Campaign): CampaignMapSettings {
	return { defaultMapId: campaign.maps?.defaultMapId ?? null };
}

/** May this viewer create, edit, archive and delete maps and markers in this campaign? */
export function canManageMaps(viewer: User, campaign: Campaign): boolean {
	return may(viewer, campaign, 'manage_maps');
}

/** GM-only and archived maps, and GM-only markers. */
const seesHiddenMaps = (viewer: User, campaign: Campaign) => may(viewer, campaign, 'manage_maps') || may(viewer, campaign, 'view_hidden');

export function canViewMap(viewer: User, campaign: Campaign, map: LedgerMap): boolean {
	if (!inScope(map, campaign)) return false;
	if (!isMember(campaign, viewer)) return false;
	if (seesHiddenMaps(viewer, campaign)) return true;
	return map.visibility === 'members' && !map.archivedAt;
}

export function visibleMaps(data: LedgerData, viewer: User, campaign: Campaign): LedgerMap[] {
	return (data.maps ?? []).filter((m) => canViewMap(viewer, campaign, m));
}

/** The marker, if this viewer may see it (its map included). */
export function canViewMarker(data: LedgerData, viewer: User, campaign: Campaign, marker: MapMarker, map?: LedgerMap): boolean {
	const m = map ?? (data.maps ?? []).find((x) => x.id === marker.mapId);
	if (!m || m.id !== marker.mapId || !canViewMap(viewer, campaign, m)) return false;
	if (!inScope(marker, campaign)) return false;
	return seesHiddenMaps(viewer, campaign) || marker.visibility === 'members';
}

export function visibleMarkers(data: LedgerData, viewer: User, campaign: Campaign, map: LedgerMap): MapMarker[] {
	if (!canViewMap(viewer, campaign, map)) return [];
	return (data.mapMarkers ?? []).filter((mk) => mk.mapId === map.id && canViewMarker(data, viewer, campaign, mk, map));
}

export function categoriesFor(data: LedgerData, campaign: Campaign): MapMarkerCategory[] {
	return (data.mapMarkerCategories ?? []).filter((c) => c.worldId === campaign.worldId).sort((a, b) => a.order - b.order);
}

/** The entry a marker links to, only when this viewer may see it. */
export function linkedEntry(data: LedgerData, viewer: User, campaign: Campaign, marker: MapMarker): Entry | null {
	if (!marker.entryId) return null;
	const e = data.entries.find((x) => x.id === marker.entryId);
	return e && canView(viewer, campaign, e) ? e : null;
}

/** Is this uploaded file used by a map or marker the viewer can see? Decides whether /map-assets serves it. */
export function canViewAsset(data: LedgerData, viewer: User, campaign: Campaign, file: string): boolean {
	for (const m of data.maps ?? []) if ((m.image?.file === file || m.image?.thumb === file) && canViewMap(viewer, campaign, m)) return true;
	for (const mk of data.mapMarkers ?? []) if (mk.image === file && canViewMarker(data, viewer, campaign, mk)) return true;
	return false;
}
