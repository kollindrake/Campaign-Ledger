import { beforeEach, describe, expect, it } from 'vitest';
import { canonicalEdge, cellAt, center, edgeAt, line, neighbor } from '#lib/hexmap/geometry';
import { cleanGroups, cleanMap, cleanTile, createMap, mapFor, mapsIn, pinsForEntry } from './maps';
import { createSeed } from './seed';
import { entryDetail } from './views';
import type { LedgerData } from '#lib/types';

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
});

describe('hex geometry', () => {
	it('round-trips cell centres', () => {
		for (const [c, r] of [[0, 0], [1, 0], [3, 5], [8, 2]]) {
			const m = center(c, r);
			expect(cellAt(m.x, m.y)).toEqual({ c, r });
		}
	});
	it('finds neighbours across opposite edges', () => {
		for (let e = 0; e < 6; e++) {
			const n = neighbor(4, 4, e);
			expect(neighbor(n.c, n.r, (e + 3) % 6)).toEqual({ c: 4, r: 4 });
		}
	});
	it('gives a shared edge one canonical name', () => {
		const n = neighbor(4, 4, 4); // edge 4 is the top
		expect(canonicalEdge(4, 4, 4, 10, 10)).toEqual({ ...n, e: 1 });
		expect(canonicalEdge(4, 0, 4, 10, 10)).toEqual({ c: 4, r: 0, e: 4 }); // map edge keeps its own name
	});
	it('picks the edge nearest a point', () => {
		const m = center(2, 2);
		expect(edgeAt(m.x, m.y + 0.8).e).toBe(1); // straight down = bottom edge
	});
	it('draws a continuous line', () => {
		const cells = line({ c: 0, r: 0 }, { c: 6, r: 3 });
		expect(cells[0]).toEqual({ c: 0, r: 0 });
		expect(cells.at(-1)).toEqual({ c: 6, r: 3 });
	});
});

describe('map visibility', () => {
	it('seeds a map for every campaign', () => {
		for (const c of data.campaigns) expect(mapsIn(data, c).length).toBeGreaterThan(0);
	});
	it('drops pins linked to GM-only entries for players but not the GM', () => {
		const c = camp('ninefold-tide');
		const map = mapsIn(data, c)[0];
		const gm = mapFor(data, user('u-ines'), c, map).pins.map((p) => p.entryId);
		const player = mapFor(data, user('u-dana'), c, map).pins.map((p) => p.entryId);
		expect(gm).toContain('nt-vault');
		expect(player).not.toContain('nt-vault');
		expect(player.length).toBe(gm.length - 1);
	});
	it('keeps a pin but drops its link when the entry is deleted', () => {
		const c = camp('ninefold-tide');
		data.entries.find((e) => e.id === 'nt-quay')!.deletedAt = '2026-11-30T00:00:00Z';
		const map = mapsIn(data, c)[0];
		const gmPin = mapFor(data, user('u-ines'), c, map).pins.find((p) => p.label === 'The Lamplit Quay')!;
		expect(gmPin.entryId).toBeNull();
		expect(mapFor(data, user('u-dana'), c, map).pins.some((p) => p.label === 'The Lamplit Quay')).toBe(false);
	});
	it('lists visible map pins for an entry across maps and respects visibility rules', () => {
		const c = camp('ninefold-tide');
		const firstMap = mapsIn(data, c)[0];
		const secondMap = createMap(c, user('u-ines'), 'Harbor Detail', 6, 6, 'ocean');
		secondMap.pins.push({
			id: 'pin-harbor-quay',
			x: 2,
			y: 2,
			label: 'South Pier',
			shape: 'pin',
			color: '#d23c3c',
			size: 1,
			entryId: 'nt-quay'
		});
		data.maps.push(secondMap);

		const quayPins = pinsForEntry(data, user('u-dana'), c, 'nt-quay');
		expect(quayPins).toHaveLength(2);
		expect(quayPins[0]).toMatchObject({ mapId: firstMap.id, mapName: firstMap.name, label: 'The Lamplit Quay' });
		expect(quayPins[1]).toEqual({ mapId: secondMap.id, mapName: 'Harbor Detail', pinId: 'pin-harbor-quay', label: 'South Pier' });

		// entryDetail includes the same mapPins
		expect(entryDetail(data, user('u-dana'), c, 'nt-quay')!.mapPins).toEqual(quayPins);

		// GM-only entry: GM sees the pin, player does not
		const gmVaultPins = pinsForEntry(data, user('u-ines'), c, 'nt-vault');
		expect(gmVaultPins).toHaveLength(1);
		expect(gmVaultPins[0]).toMatchObject({ mapId: firstMap.id, label: 'The Drowned Vault' });
		expect(entryDetail(data, user('u-ines'), c, 'nt-vault')!.mapPins).toEqual(gmVaultPins);
		expect(pinsForEntry(data, user('u-dana'), c, 'nt-vault')).toEqual([]);

		// Deleted entry: neither GM nor player sees map pins linking to it
		data.entries.find((e) => e.id === 'nt-quay')!.deletedAt = '2026-11-30T00:00:00Z';
		expect(pinsForEntry(data, user('u-ines'), c, 'nt-quay')).toEqual([]);
		expect(pinsForEntry(data, user('u-dana'), c, 'nt-quay')).toEqual([]);
	});
	it('reports whether the campaign has maps in entryDetail', () => {
		const c = camp('ninefold-tide');
		expect(entryDetail(data, user('u-ines'), c, 'nt-quay')!.hasMaps).toBe(true);
		expect(entryDetail(data, user('u-dana'), c, 'nt-quay')!.hasMaps).toBe(true);

		data.maps = data.maps.filter((m) => m.campaignId !== c.id);
		expect(entryDetail(data, user('u-ines'), c, 'nt-quay')!.hasMaps).toBe(false);
	});
});

describe('map validation', () => {
	it('clamps size, drops unknown tiles and out-of-range cells, and dedupes borders', () => {
		const c = camp('long-spring');
		const res = cleanMap(data, user('u-ines'), c, {
			name: '  Test  ',
			cols: 200,
			rows: 2,
			defaultTile: 'nope',
			cells: { '1,1': 'forest', '2,2': 'made-up', '500,1': 'forest', bad: 'forest', '0,0': 'ocean' },
			icons: { '1,1': 'city', '2,1': 'forest' },
			borders: [
				{ c: 5, r: 2, e: 4, color: '#FF0000' },
				{ ...canonicalEdge(5, 2, 4, 80, 3), color: '#00ff00' },
				{ c: 1, r: 1, e: 9, color: '#ff0000' }
			],
			pins: [{ x: 2, y: 2, shape: 'weird', color: 'red', size: 9, entryId: 'nt-vault', label: 'x' }]
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		const m = res.value;
		expect(m.name).toBe('Test');
		expect([m.cols, m.rows]).toEqual([80, 3]);
		expect(m.defaultTile).toBe('ocean');
		expect(m.cells).toEqual({ '1,1': 'forest' });
		expect(m.icons).toEqual({ '1,1': 'city' });
		expect(m.borders).toHaveLength(1);
		expect(m.pins[0]).toMatchObject({ shape: 'pin', color: '#d23c3c', size: 2, entryId: null });
	});
	it('accepts custom tiles from the same campaign only', () => {
		const c = camp('long-spring');
		const t = cleanTile(data, c, { name: 'Moor', layer: 'terrain', color: '#556b2f', mode: 'texture' });
		expect(t.ok).toBe(true);
		if (!t.ok) return;
		data.customTiles.push(t.value);
		const ok = cleanMap(data, user('u-ines'), c, { name: 'A', cols: 5, rows: 5, cells: { '1,1': t.value.id } });
		expect(ok.ok && ok.value.cells['1,1']).toBe(t.value.id);
		const other = cleanMap(data, user('u-ines'), camp('glass-prairie'), { name: 'A', cols: 5, rows: 5, cells: { '1,1': t.value.id } });
		expect(other.ok && other.value.cells).toEqual({});
	});
	it('rejects images that are not data URLs', () => {
		const t = cleanTile(data, camp('long-spring'), { name: 'X', layer: 'terrain', image: 'https://example.com/x.png' });
		expect(t.ok).toBe(false);
	});
	it('requires group names', () => {
		expect(cleanGroups(camp('long-spring'), [{ name: '', layer: 'terrain' }]).ok).toBe(false);
		const g = cleanGroups(camp('long-spring'), [{ name: 'Moors', layer: 'terrain' }]);
		expect(g.ok && g.value[0].id).toMatch(/^grp-/);
	});
});
