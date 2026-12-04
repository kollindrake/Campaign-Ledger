import type { EntryKind, MapGrid, MapKind, MapMarkerProperty } from '#lib/types';

// What the map pages send to the browser. Built on the server by
// #lib/server/maps/views, already filtered for the viewer.

export interface MapSummaryView {
	id: string;
	name: string;
	summary: string;
	kind: MapKind;
	kindLabel: string;
	folderId: string | null;
	gmOnly: boolean;
	archived: boolean;
	isDefault: boolean;
	imageUrl: string | null;
	width: number;
	height: number;
	markerCount: number;
	updatedAt: string;
}

export interface MapFolderView {
	id: string;
	parentId: string | null;
	name: string;
}

export interface MarkerCategoryView {
	id: string;
	name: string;
	description: string;
	icon: string;
	color: string;
}

export interface MarkerEntryView {
	id: string;
	name: string;
	kind: EntryKind;
	kindLabel: string;
	summary: string;
	href: string;
	gmOnly: boolean;
}

export interface MarkerView {
	id: string;
	x: number;
	y: number;
	/** the marker's own name (may be empty when it shows a linked entry's name) */
	name: string;
	/** what to show: the name, else the linked entry's name (when visible), else "Unnamed place" */
	label: string;
	description: string;
	icon: string;
	color: string;
	/** the marker's own icon/colour overrides, for the editor */
	ownIcon: string | null;
	ownColor: string | null;
	image: string | null;
	imageUrl: string | null;
	categoryId: string | null;
	tags: string[];
	properties: MapMarkerProperty[];
	gmOnly: boolean;
	entry: MarkerEntryView | null;
}

export interface MapView {
	id: string;
	name: string;
	summary: string;
	kind: MapKind;
	kindLabel: string;
	imageUrl: string | null;
	width: number;
	height: number;
	scale: { across: number; unit: string } | null;
	bounds: { padding: number; minZoom: number; maxZoom: number };
	grid: MapGrid;
	gmOnly: boolean;
	archived: boolean;
	isDefault: boolean;
	folderPath: MapFolderView[];
}
