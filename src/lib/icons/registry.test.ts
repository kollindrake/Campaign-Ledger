import { describe, expect, it } from 'vitest';
import { icons } from 'lucide';
import catalog from './catalog.json';
import { ALIASES, ICONS, canonicalIcon, iconNode, iconSvgString, pascalIcon, registerAllIcons } from './registry';
import { searchIcons, type IconEntry } from './catalog';
import { MARKER_ICONS } from '#lib/nav';
import { MARKER_ICON_NAMES } from '#lib/map/icons';

const names = Object.keys(catalog);

describe('icon registry', () => {
	it('keys every bundled icon by its current Lucide id', () => {
		for (const id of Object.keys(ICONS)) expect(names, id).toContain(id);
	});
	it('maps every alias onto a bundled icon', () => {
		for (const [from, to] of Object.entries(ALIASES)) expect(ICONS, `${from} -> ${to}`).toHaveProperty([to]);
	});
	it('still draws every stored marker, timeline and property icon', () => {
		for (const n of [...MARKER_ICONS, ...MARKER_ICON_NAMES]) expect(iconNode(n), n).not.toBeNull();
	});
	it('keeps the old map pin', () => {
		expect(canonicalIcon('pin')).toBe('map-pin');
		expect(names).not.toContain('pin');
	});
	it('draws any catalog icon once the full set is registered', () => {
		registerAllIcons(icons);
		for (const n of names) expect(iconNode(n), `${n} (${pascalIcon(n)})`).not.toBeNull();
	});
	it('builds SVG strings for map markers', () => {
		expect(iconSvgString('castle', 18)).toMatch(/^<svg width="18"[^>]*stroke-width="1.75".*<path d="/);
	});
});

describe('icon search', () => {
	const all: IconEntry[] = Object.entries(catalog as Record<string, string>).map(([name, tags]) => ({ name, tags }));
	it('ranks names before keywords', () => {
		const r = searchIcons(all, 'castle').map((e) => e.name);
		expect(r[0]).toBe('castle');
	});
	it('finds icons by keyword', () => {
		expect(searchIcons(all, 'boat').map((e) => e.name)).toContain('ship');
	});
	it('needs every word to match', () => {
		expect(searchIcons(all, 'folder open').map((e) => e.name)[0]).toBe('folder-open');
		expect(searchIcons(all, 'zzzz')).toEqual([]);
	});
});
