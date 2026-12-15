import { describe, expect, it } from 'vitest';
import catalog from '#lib/icons/catalog.json';
import { canonicalIcon, hasAllIcons, iconNode, ICONS } from '#lib/icons/registry';
import { MAP_ONLY_ICONS, MARKER_ICON_GROUPS, MARKER_ICON_NAMES, isMarkerIcon, markerIconLabel, markerIconSvg } from './icons';

// The 26 names markers and categories could store before the icon set grew.
const ORIGINAL = ['pin', 'castle', 'house', 'tower', 'tent', 'ruins', 'mountain', 'tree', 'cave', 'door', 'anchor', 'flag', 'star', 'sword', 'skull', 'shield', 'crown', 'gem', 'flame', 'scroll', 'question', 'user', 'compass', 'wave', 'bag', 'moon'];

describe('map marker icons', () => {
	it('keeps every icon a marker could already store', () => {
		for (const n of ORIGINAL) expect(isMarkerIcon(n), n).toBe(true);
	});
	it('offers the requested Lucide icons', () => {
		expect(MARKER_ICON_NAMES).toContain('building-complex');
		expect(MARKER_ICON_NAMES).toContain('bridge');
	});
	it('lists each icon once, with a label', () => {
		expect(new Set(MARKER_ICON_NAMES).size).toBe(MARKER_ICON_NAMES.length);
		for (const g of MARKER_ICON_GROUPS) for (const i of g.icons) expect(i.label, i.name).not.toBe('');
		expect(markerIconLabel('building-complex')).toBe('Building complex');
	});
	it('uses current Lucide ids', () => {
		for (const n of MARKER_ICON_NAMES) expect(Object.keys(catalog), n).toContain(canonicalIcon(n));
		for (const id of Object.keys(MAP_ONLY_ICONS)) expect(ICONS, `${id} is bundled already`).not.toHaveProperty([id]);
	});
	it('draws every pin icon without loading the full Lucide set', () => {
		expect(hasAllIcons()).toBe(false);
		for (const n of MARKER_ICON_NAMES) expect(iconNode(n), n).not.toBeNull();
	});
	it('rejects icons outside the list', () => {
		expect(isMarkerIcon('not-an-icon')).toBe(false);
		expect(isMarkerIcon('pin-off')).toBe(false);
	});
	it('draws the bridge inside a pin', () => {
		expect(markerIconSvg('bridge', '#2e7a4c')).toMatch(/fill="#2e7a4c".*pin-glyph.*<svg width="16"/);
	});
});
