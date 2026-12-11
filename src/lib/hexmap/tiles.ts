import type { CustomTile, PinShape, TileLayer } from '#lib/types';

// Built-in starter tiles, drawn as small vector decorations in a 100×100 box
// centred on the hex (radius 50). The same markup feeds the sidebar swatches
// (inline SVG) and the canvas renderer (as an SVG image), so a tile looks the
// same everywhere and PNG export needs nothing from the network.

export interface ResolvedTile {
	id: string;
	name: string;
	layer: TileLayer;
	color: string;
	/** inline SVG markup for built-ins (viewBox -50 -50 100 100) */
	svg?: string;
	/** data URL for custom tiles */
	image?: string;
	mode: 'texture' | 'icon' | 'decor';
	groupId: string | null;
	custom: boolean;
}

export interface BuiltinGroup {
	id: string;
	name: string;
	layer: TileLayer;
}

export const DEFAULT_TILE = 'ocean';

export const BUILTIN_GROUPS: BuiltinGroup[] = [
	{ id: 'g-water', name: 'Water', layer: 'terrain' },
	{ id: 'g-lowland', name: 'Lowlands', layer: 'terrain' },
	{ id: 'g-highland', name: 'Highlands', layer: 'terrain' },
	{ id: 'g-dry', name: 'Dry & frozen', layer: 'terrain' },
	{ id: 'g-settle', name: 'Settlements', layer: 'icon' },
	{ id: 'g-landmark', name: 'Landmarks', layer: 'icon' }
];

// ---- decoration helpers --------------------------------------------------

const wave = (y: number, c = '#ffffff', o = 0.55) =>
	`<path d="M-26 ${y}q6.5-7 13 0t13 0 13 0 13 0" fill="none" stroke="${c}" stroke-opacity="${o}" stroke-width="3.2" stroke-linecap="round"/>`;
const tree = (x: number, y: number, s = 1, c = '#2c6b25') =>
	`<g transform="translate(${x} ${y}) scale(${s})"><rect x="-1.6" y="6" width="3.2" height="7" fill="#5b3b1f"/><path d="M0-14L10 7H-10Z" fill="${c}" stroke="#1d3d18" stroke-width="1.4" stroke-linejoin="round"/></g>`;
const palm = (x: number, y: number) =>
	`<g transform="translate(${x} ${y})"><path d="M0 12q1-9 0-16" stroke="#6b4a26" stroke-width="2.6" fill="none"/><path d="M0-4q-9-4-13 3M0-4q9-4 13 3M0-4q-4-8-11-8M0-4q4-8 11-8" stroke="#1f6b2a" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
const peak = (x: number, y: number, s: number, fill: string, snow?: string) =>
	`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-16 12L0-16L16 12Z" fill="${fill}" stroke="#3b2f22" stroke-width="1.6" stroke-linejoin="round"/>${
		snow ? `<path d="M-6.3 -5L0-16L6.3-5L3-6.5L0-3.5L-3-6.5Z" fill="${snow}"/>` : '<path d="M0-16L4 12" stroke="#3b2f22" stroke-opacity=".35" stroke-width="2"/>'
	}</g>`;
const hill = (x: number, y: number, c = '#7d8a3e') =>
	`<path d="M${x - 13} ${y}q13-17 26 0" fill="${c}" stroke="#4b5326" stroke-width="1.6"/>`;
const tuft = (x: number, y: number, c = '#4d7a2a') =>
	`<path d="M${x - 4} ${y}l1.5-7M${x} ${y}v-9M${x + 4} ${y}l-1.5-7" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
const dots = (pts: [number, number][], c: string, r = 2.2) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');

// glyph helpers for location icons: dark ink with a pale halo for contrast
const INK = '#2a241d';
const HALO = '#fbf6ea';
const glyph = (d: string, extra = '') =>
	`<g stroke-linejoin="round" stroke-linecap="round"><path d="${d}" fill="none" stroke="${HALO}" stroke-width="9"/><path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="2.5"/>${extra}</g>`;

interface Builtin {
	id: string;
	name: string;
	layer: TileLayer;
	color: string;
	group: string;
	svg: string;
}

const T = (id: string, name: string, color: string, group: string, svg = ''): Builtin => ({ id, name, layer: 'terrain', color, group, svg });
const I = (id: string, name: string, group: string, svg: string): Builtin => ({ id, name, layer: 'icon', color: 'transparent', group, svg });

const BUILTINS: Builtin[] = [
	T('ocean', 'Ocean', '#3b7be6', 'g-water'),
	T('deep-ocean', 'Deep ocean', '#2552a8', 'g-water', wave(-8, '#9cc2ff', 0.5) + wave(10, '#9cc2ff', 0.5)),
	T('shallows', 'Shallows', '#62a9ec', 'g-water', wave(0, '#ffffff', 0.6)),
	T('lake', 'Lake', '#4b93d8', 'g-water', '<ellipse cx="0" cy="0" rx="24" ry="14" fill="#2f6fb8" stroke="#bfe0ff" stroke-width="2"/>'),
	T('reef', 'Reef', '#45b5c5', 'g-water', dots([[-14, -6], [-4, 8], [10, -10], [16, 6], [2, -2]], '#f3a6a0', 3)),
	T('grassland', 'Grassland', '#8cc152', 'g-lowland', tuft(-14, -2) + tuft(8, -10) + tuft(2, 14) + tuft(18, 8)),
	T('plains', 'Plains', '#c6d67a', 'g-lowland', tuft(-10, 4, '#8a9a3a') + tuft(12, -4, '#8a9a3a')),
	T('farmland', 'Farmland', '#d9c56a', 'g-lowland', '<path d="M-24-12h48M-28 0h56M-24 12h48" stroke="#a8862f" stroke-width="3" stroke-dasharray="6 4"/>'),
	T('forest', 'Forest', '#5aa042', 'g-lowland', tree(-13, -4) + tree(10, -10) + tree(2, 10) + tree(20, 8, 0.8)),
	T('jungle', 'Jungle', '#2f8a3a', 'g-lowland', palm(-12, -2) + palm(12, 2) + palm(0, 14)),
	T('swamp', 'Swamp', '#6f8c4e', 'g-lowland', '<ellipse cx="-6" cy="6" rx="16" ry="6" fill="#4f6f6a"/>' + tuft(-16, 0, '#3b5a22') + tuft(14, -6, '#3b5a22') + tuft(10, 14, '#3b5a22')),
	T('beach', 'Beach', '#efdb9c', 'g-lowland', dots([[-12, -8], [6, -12], [14, 6], [-4, 10], [-18, 8]], '#c9ae66', 1.8)),
	T('hills', 'Hills', '#a9b862', 'g-highland', hill(-8, 6) + hill(12, -4) + hill(6, 16)),
	T('mountains', 'Mountains', '#a68e6c', 'g-highland', peak(-8, 2, 1.1, '#8a7356') + peak(13, 8, 0.8, '#7a654b')),
	T('snow-peaks', 'Snowy peaks', '#c9d3da', 'g-highland', peak(-7, 2, 1.15, '#8e9aa4', '#ffffff') + peak(14, 8, 0.8, '#7e8a94', '#ffffff')),
	T('volcano', 'Volcano', '#7d4a34', 'g-highland', '<path d="M-20 14L-6-10H6L20 14Z" fill="#4a2e22" stroke="#2a1a12" stroke-width="1.6" stroke-linejoin="round"/><path d="M-6-10q6 5 12 0" fill="#ff6a2a"/><path d="M-2-14q-4-8 2-12M3-14q4-6 0-11" stroke="#9a9a9a" stroke-width="2.5" fill="none" stroke-linecap="round"/>'),
	T('desert', 'Desert', '#e8c47c', 'g-dry', '<path d="M-26 4q10-10 20 0t20 0M-14 16q8-7 16 0" stroke="#b98d3e" stroke-width="2.6" fill="none" stroke-linecap="round"/>'),
	T('badlands', 'Badlands', '#c4733f', 'g-dry', '<path d="M-22 12v-10h10v-8h14v8h8v10Z" fill="#9a4f27" stroke="#5e2f17" stroke-width="1.6" stroke-linejoin="round"/>'),
	T('tundra', 'Tundra', '#c2cfbf', 'g-dry', tuft(-12, 4, '#7c8c76') + tuft(10, -6, '#7c8c76') + dots([[4, 12], [-18, -8]], '#ffffff', 2.4)),
	T('ice', 'Ice', '#eaf4fb', 'g-dry', '<path d="M-18-6l10 6-6 10M6-14l12 8M8 6l-4 12" stroke="#9fc4dd" stroke-width="2" fill="none" stroke-linecap="round"/>'),
	T('wasteland', 'Wasteland', '#9b9085', 'g-dry', dots([[-14, -4], [10, -10], [4, 10], [16, 4], [-6, 14]], '#6b625a', 2.6)),

	I('capital', 'Capital', 'g-settle', glyph('M0-22l6 13 14 1-11 9 4 14-13-8-13 8 4-14-11-9 14-1Z')),
	I('city', 'City', 'g-settle', glyph('M-20 18V-2h10v-12h10v-8h8v8h12v32Z', `<path d="M-14 4h4M2-8h4M-4 6h4M8 2h4" stroke="${HALO}" stroke-width="2.4"/>`)),
	I('town', 'Town', 'g-settle', glyph('M-18 16V0l10-10 10 10V16ZM2 16V-2h16v18Z')),
	I('village', 'Village', 'g-settle', glyph('M-12 14V0L0-12 12 0v14Z', `<rect x="-3" y="4" width="6" height="10" fill="${HALO}"/>`)),
	I('castle', 'Castle', 'g-settle', glyph('M-20 18V-14h7v5h5v-5h6v5h5v-5h6v5h5v-5h6V18H6V8a6 6 0 0 0-12 0v10Z')),
	I('port', 'Port', 'g-settle', glyph('M0-20v32M-9-12h18M-16 2q2 16 16 16t16-16', `<circle cx="0" cy="-22" r="3.5" fill="${INK}"/>`)),
	I('camp', 'Camp', 'g-settle', glyph('M-20 16L0-18 20 16Z', `<path d="M0 16L-5 4h10Z" fill="${HALO}"/>`)),
	I('tower', 'Tower', 'g-landmark', glyph('M-8 20V-10h-4v-10h24v10h-4v30Z')),
	I('ruins', 'Ruins', 'g-landmark', glyph('M-20 18v-22h7v22ZM-6 18V-14h7v32ZM9 18V2l8-4v20Z')),
	I('temple', 'Temple', 'g-landmark', glyph('M-22-6L0-20 22-6ZM-18-2h36v4h-36ZM-14 4v12M-5 4v12M5 4v12M14 4v12M-20 18h40')),
	I('cave', 'Cave', 'g-landmark', glyph('M-22 16q4-34 22-34t22 34Z', `<path d="M-9 16q0-16 9-16t9 16Z" fill="${HALO}"/>`)),
	I('mine', 'Mine', 'g-landmark', glyph('M-16-16L16 16M16-16L-16 16M-20-10q8-12 18-8M20-10q-8-12-18-8')),
	I('lighthouse', 'Lighthouse', 'g-landmark', glyph('M-6 20l2-30h8l2 30ZM-7-14h14v-6h-14Z', `<path d="M10-18l12-5M10-14l12 4" stroke="#f0b52a" stroke-width="3"/>`)),
	I('bridge', 'Bridge', 'g-landmark', glyph('M-24 2h48M-24 12V2M24 12V2M-14 12q14-16 28 0')),
	I('danger', 'Danger', 'g-landmark', glyph('M-14-4a14 14 0 1 1 28 0v8h-6v8h-16v-8h-6Z', `<circle cx="-6" cy="-2" r="4" fill="${HALO}"/><circle cx="6" cy="-2" r="4" fill="${HALO}"/>`)),
	I('portal', 'Portal', 'g-landmark', '<ellipse cx="0" cy="0" rx="14" ry="20" fill="#7a3fd1" stroke="#fbf6ea" stroke-width="5"/><ellipse cx="0" cy="0" rx="7" ry="12" fill="#c9a6ff"/>'),
	I('treasure', 'Treasure', 'g-landmark', glyph('M-18-6h36v22h-36ZM-18-6q0-12 18-12t18 12', `<rect x="-3" y="-2" width="6" height="8" fill="#f0b52a"/>`))
];

export const BUILTIN_TILES: ResolvedTile[] = BUILTINS.map((b) => ({
	id: b.id,
	name: b.name,
	layer: b.layer,
	color: b.color,
	// icon glyphs are drawn small in their box; enlarge them to read at map zoom
	svg: b.layer === 'icon' ? `<g transform="scale(1.4)">${b.svg}</g>` : b.svg,
	mode: 'decor',
	groupId: b.group,
	custom: false
}));

export const BUILTIN_IDS = new Set(BUILTIN_TILES.map((t) => t.id));

export function resolveCustom(t: CustomTile): ResolvedTile {
	return { id: t.id, name: t.name, layer: t.layer, color: t.color, image: t.image, mode: t.mode, groupId: t.groupId, custom: true };
}

export function tileIndex(custom: CustomTile[]): Map<string, ResolvedTile> {
	const m = new Map<string, ResolvedTile>();
	for (const t of BUILTIN_TILES) m.set(t.id, t);
	for (const t of custom) m.set(t.id, resolveCustom(t));
	return m;
}

/** An image source for the canvas renderer, or null for a plain colour fill. */
export function tileImageSrc(t: ResolvedTile): string | null {
	if (t.image) return t.image;
	if (t.svg) return svgDataUrl(t.svg);
	return null;
}

export function svgDataUrl(inner: string, box = '-50 -50 100 100') {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="100" height="100">${inner}</svg>`)}`;
}

// ---- borders & pins --------------------------------------------------------

export const BORDER_COLORS = [
	{ color: '#d23c3c', name: 'Crimson' },
	{ color: '#f2c230', name: 'Gold' },
	{ color: '#7b3fc4', name: 'Violet' },
	{ color: '#ffffff', name: 'White' },
	{ color: '#1c1a17', name: 'Black' },
	{ color: '#2f9d55', name: 'Green' },
	{ color: '#e8792b', name: 'Orange' },
	{ color: '#1e6fd9', name: 'Blue' }
];

export const PIN_SHAPES: { shape: PinShape; label: string }[] = [
	{ shape: 'pin', label: 'Pin' },
	{ shape: 'circle', label: 'Circle' },
	{ shape: 'diamond', label: 'Diamond' },
	{ shape: 'star', label: 'Star' },
	{ shape: 'flag', label: 'Flag' }
];

/**
 * Pin glyph in a 40×40 box. The anchor (the map point the pin marks) is the
 * box's bottom-centre for "pin" and "flag", and its centre for the others.
 */
export function pinMarkup(shape: PinShape, color: string) {
	const s = 'stroke="#1b1915" stroke-width="2.2" stroke-linejoin="round"';
	switch (shape) {
		case 'circle':
			return `<circle cx="20" cy="20" r="11" fill="${color}" ${s}/><circle cx="20" cy="20" r="4" fill="#fff"/>`;
		case 'diamond':
			return `<path d="M20 6L33 20 20 34 7 20Z" fill="${color}" ${s}/><circle cx="20" cy="20" r="3.5" fill="#fff"/>`;
		case 'star':
			return `<path d="M20 5l4.4 9.6 10.4 1.1-7.8 7 2.2 10.3L20 27.8 10.8 33l2.2-10.3-7.8-7 10.4-1.1Z" fill="${color}" ${s}/>`;
		case 'flag':
			return `<path d="M11 39V4" stroke="#1b1915" stroke-width="3" stroke-linecap="round"/><path d="M12 5h20l-5 7 5 7H12Z" fill="${color}" ${s}/>`;
		default:
			return `<path d="M20 39s-12-11-12-21a12 12 0 1 1 24 0c0 10-12 21-12 21Z" fill="${color}" ${s}/><circle cx="20" cy="18" r="4.5" fill="#fff"/>`;
	}
}

export const pinAnchorsBottom = (shape: PinShape) => shape === 'pin' || shape === 'flag';
