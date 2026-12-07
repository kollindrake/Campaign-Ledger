// Icons for map markers, legends and the map toolbar. Markers are drawn by
// Leaflet outside Svelte, so they need the SVG as a string: markerIconSvg().
// The icons are Lucide, from #lib/icons/registry; the marker names below are
// the stored values (older names map through its ALIASES).
import { iconSvgString } from '#lib/icons/registry';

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

/** A stroked icon as an SVG string. */
export function iconSvg(name: string, size = 16, strokeWidth = 1.75): string {
	return iconSvgString(name, size, strokeWidth);
}

/** A map pin: a coloured teardrop with the icon inside. Size follows --marker-scale on the map. */
export function markerIconSvg(icon: string, color: string): string {
	const c = /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#8a3a2a';
	return `<svg class="pin-shape" viewBox="0 0 32 42" aria-hidden="true" focusable="false"><path d="M16 41s13-14.2 13-24.5A13 13 0 0 0 3 16.5C3 26.8 16 41 16 41z" fill="${c}" stroke="#fff" stroke-width="2"/></svg><span class="pin-glyph">${iconSvg(icon, 16, 2.2)}</span>`;
}
