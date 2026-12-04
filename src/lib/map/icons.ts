// Icons for map markers, legends and the map toolbar, as SVG path data on a
// 24×24 grid (stroked, like #lib/components/Icon). Markers are drawn by
// Leaflet outside Svelte, so they need the SVG as a string: markerIconSvg().

export const MAP_ICON_PATHS: Record<string, string> = {
	// marker icons
	pin: 'M12 21s-6-5.6-6-11a6 6 0 1 1 12 0c0 5.4-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
	castle: 'M4 20.5V8h2.5v2H9V8h2v2h2V8h2v2h2.5V8H20v12.5zM10 20.5v-4.5a2 2 0 0 1 4 0v4.5M3 20.5h18',
	house: 'M4 11l8-6.5 8 6.5M6 9.5v11h12v-11M10 20.5v-5h4v5',
	tower: 'M7 20.5V9h10v11.5M5.5 20.5h13M7 9V4.5h2V6h2V4.5h2V6h2V4.5h2V9M10.5 20.5v-4h3v4',
	tent: 'M3 20h18M12 4L4 20M12 4l8 16M12 4v16M9.5 20l2.5-6 2.5 6',
	ruins: 'M4 20.5h16M6 20.5V9h3v11.5M15 20.5V12h3v8.5M5 9h5M14 12h5M10.5 6.5l3 .5',
	mountain: 'M2.5 19.5l7-12 4 6.5 2-3 6 8.5zM8 10.5l1.5 1.5 1.5-1.5',
	tree: 'M12 3.5l5.5 7.5h-3l4 5.5h-13l4-5.5h-3zM12 16.5v4',
	cave: 'M3 19.5c0-8 4-14 9-14s9 6 9 14zM8 19.5c0-4 1.8-7 4-7s4 3 4 7',
	door: 'M6 20.5V4.5h12v16M4 20.5h16M14.5 12.5h.01',
	anchor: 'M12 7.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 7.5v13M8 11h8M4.5 13.5c0 4 3.5 7 7.5 7s7.5-3 7.5-7',
	flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
	star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
	sword: 'M14.5 4h5.5v5.5L10 19.5M7.5 14l2.5 2.5M5 16.5l2.5 2.5M4 20l2-2',
	skull: 'M12 3.5a7 7 0 0 0-7 7c0 2.5 1.2 4 2.5 5v3h9v-3c1.3-1 2.5-2.5 2.5-5a7 7 0 0 0-7-7zM9.5 11h.01M14.5 11h.01M10.5 18.5v-2M13.5 18.5v-2',
	shield: 'M12 3.5l7 2.5v6c0 4.5-3 7.5-7 8.5-4-1-7-4-7-8.5V6z',
	crown: 'M4 17.5h16M4.5 17.5L3.5 7.5l5 4 3.5-6 3.5 6 5-4-1 10',
	gem: 'M7 4.5h10l3.5 5L12 20 3.5 9.5zM3.5 9.5h17M9.5 4.5L8 9.5l4 10.5 4-10.5-1.5-5',
	flame: 'M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-1.5-2-1.5-3C7.5 10 6 12.5 6 15a6 6 0 0 0 6 6z',
	scroll: 'M7 4h11v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-2h11v2a2 2 0 0 0 2 2M7 4a2 2 0 0 0-2 2v10M10 8h5M10 11.5h5',
	question: 'M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.2-1.5 2.2v.7M12 17.5h.01',
	user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1-3.6 4-5.5 7.5-5.5s6.5 1.9 7.5 5.5',
	compass: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM15.5 8.5l-2 5-5 2 2-5z',
	wave: 'M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2',
	bag: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8',
	moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
	// toolbar
	map: 'M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13',
	layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5',
	ruler: 'M3.5 16.5l13-13 4 4-13 13zM7 13l1.5 1.5M9.5 10.5l2 2M12 8l1.5 1.5M14.5 5.5l2 2',
	grid: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16',
	hex: 'M12 3.5l7.5 4.3v8.4L12 20.5l-7.5-4.3V7.8z',
	expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
	shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
	filter: 'M4 5h16l-6 7.5V19l-4 1.5v-8z',
	search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
	crosshair: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 2v5M12 17v5M2 12h5M17 12h5',
	plus: 'M12 5v14M5 12h14',
	minus: 'M5 12h14',
	close: 'M6 6l12 12M18 6L6 18',
	minimap: 'M4 5h16v14H4zM12.5 11.5h5v5h-5z'
};

/** Icons a GM can choose for a marker or marker category, in picker order. */
export const MARKER_ICON_NAMES = [
	'pin',
	'castle',
	'house',
	'tower',
	'tent',
	'ruins',
	'mountain',
	'tree',
	'cave',
	'door',
	'anchor',
	'flag',
	'star',
	'sword',
	'skull',
	'shield',
	'crown',
	'gem',
	'flame',
	'scroll',
	'question',
	'user',
	'compass',
	'wave',
	'bag',
	'moon'
] as const;

export const isMarkerIcon = (v: unknown): v is string => typeof v === 'string' && (MARKER_ICON_NAMES as readonly string[]).includes(v);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A stroked icon as an SVG string. */
export function iconSvg(name: string, size = 16, strokeWidth = 1.9): string {
	const d = MAP_ICON_PATHS[name] ?? MAP_ICON_PATHS.pin;
	return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${esc(d)}"/></svg>`;
}

/** A map pin: a coloured teardrop with the icon inside. Size follows --marker-scale on the map. */
export function markerIconSvg(icon: string, color: string): string {
	const c = /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#8a3a2a';
	return `<svg class="pin-shape" viewBox="0 0 32 42" aria-hidden="true" focusable="false"><path d="M16 41s13-14.2 13-24.5A13 13 0 0 0 3 16.5C3 26.8 16 41 16 41z" fill="${c}" stroke="#fff" stroke-width="2"/></svg><span class="pin-glyph">${iconSvg(icon, 16, 2.2)}</span>`;
}
