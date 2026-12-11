import type { HexBorder, HexMap, MapPin } from '#lib/types';
import { center, key } from '#lib/hexmap/geometry';

// One starter hex map per demo campaign: an ocean grid with a hand-shaped
// landmass, a few location icons, a border and pins linked to location entries.

function noise(c: number, r: number, seed: number) {
	const v = Math.sin(c * 12.9898 + r * 78.233 + seed * 37.719) * 43758.5453;
	return v - Math.floor(v);
}

function smooth(c: number, r: number, seed: number) {
	let t = 0;
	for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) t += noise(c + dc, r + dr, seed);
	return t / 5;
}

interface Spec {
	id: string;
	campaignId: string;
	name: string;
	cols: number;
	rows: number;
	seed: number;
	/** island centres as fractions of the grid with a radius in hexes */
	blobs: [number, number, number][];
	palette: { low: string; mid: string; high: string; peak: string; shore: string };
	icons: [number, number, string][];
	borders?: { cells: [number, number, number][]; color: string };
	pins: (Omit<MapPin, 'x' | 'y' | 'id'> & { at: [number, number] })[];
	by: string;
}

function build(s: Spec, now: number): HexMap {
	const cells: Record<string, string> = {};
	for (let c = 0; c < s.cols; c++) {
		for (let r = 0; r < s.rows; r++) {
			let h = 0;
			for (const [bx, by, rad] of s.blobs) {
				const d = Math.hypot(c - bx * s.cols, (r - by * s.rows) * 1.15) / rad;
				h = Math.max(h, 1 - d);
			}
			h += (smooth(c, r, s.seed) - 0.5) * 0.45;
			let t: string | null = null;
			if (h > 0.78) t = s.palette.peak;
			else if (h > 0.6) t = s.palette.high;
			else if (h > 0.38) t = s.palette.mid;
			else if (h > 0.2) t = s.palette.low;
			else if (h > 0.12) t = s.palette.shore;
			else if (h > 0.04) t = 'shallows';
			if (t) cells[key(c, r)] = t;
		}
	}
	const icons: Record<string, string> = {};
	for (const [c, r, id] of s.icons) icons[key(c, r)] = id;
	const borders: HexBorder[] = s.borders ? s.borders.cells.map(([c, r, e]) => ({ c, r, e, color: s.borders!.color })) : [];
	const pins: MapPin[] = s.pins.map((p, i) => {
		const m = center(p.at[0], p.at[1]);
		return { id: `${s.id}-pin${i + 1}`, x: m.x, y: m.y - 0.1, label: p.label, shape: p.shape, color: p.color, size: p.size, entryId: p.entryId };
	});
	const stamp = new Date(now - 60 * 60_000).toISOString();
	return { id: s.id, campaignId: s.campaignId, name: s.name, cols: s.cols, rows: s.rows, defaultTile: 'ocean', cells, icons, borders, pins, createdAt: stamp, updatedAt: stamp, updatedBy: s.by };
}

export function seedMaps(now: number): HexMap[] {
	return [
		build(
			{
				id: 'map-ls-danube',
				campaignId: 'c-long-spring',
				name: 'The Danube Basin',
				cols: 30,
				rows: 20,
				seed: 3,
				blobs: [[0.42, 0.52, 10], [0.68, 0.4, 7]],
				palette: { low: 'farmland', mid: 'grassland', high: 'hills', peak: 'mountains', shore: 'beach' },
				icons: [[13, 9, 'capital'], [18, 11, 'castle'], [9, 12, 'port'], [21, 7, 'city']],
				borders: { cells: [[15, 6, 0], [15, 6, 1], [15, 7, 0], [16, 8, 1], [16, 9, 0], [16, 10, 1]], color: '#d23c3c' },
				pins: [
					{ at: [13, 9], label: 'Pest Signal Tower', shape: 'pin', color: '#d23c3c', size: 1, entryId: 'ls-pest' },
					{ at: [18, 11], label: 'Orsova Locks', shape: 'diamond', color: '#f2c230', size: 1, entryId: 'ls-orsova' },
					{ at: [9, 12], label: 'Free Port of Trieste', shape: 'circle', color: '#1e6fd9', size: 1, entryId: 'ls-trieste' }
				],
				by: 'u-ines'
			},
			now
		),
		build(
			{
				id: 'map-nt-callowmere',
				campaignId: 'c-ninefold-tide',
				name: 'Callowmere & the Shoals',
				cols: 26,
				rows: 18,
				seed: 9,
				blobs: [[0.35, 0.45, 8], [0.66, 0.68, 4.5]],
				palette: { low: 'grassland', mid: 'forest', high: 'hills', peak: 'snow-peaks', shore: 'beach' },
				icons: [[9, 8, 'city'], [12, 6, 'lighthouse'], [15, 12, 'temple'], [6, 10, 'castle']],
				pins: [
					{ at: [9, 8], label: 'The Lamplit Quay', shape: 'pin', color: '#f2c230', size: 1, entryId: 'nt-quay' },
					{ at: [15, 12], label: 'Bell Abbey of Oss', shape: 'star', color: '#7b3fc4', size: 1, entryId: 'nt-abbey' },
					{ at: [18, 9], label: 'The Drowned Vault', shape: 'diamond', color: '#1c1a17', size: 1, entryId: 'nt-vault' }
				],
				by: 'u-ines'
			},
			now
		),
		build(
			{
				id: 'map-gp-flats',
				campaignId: 'c-glass-prairie',
				name: 'Ostrander Flats',
				cols: 28,
				rows: 18,
				seed: 5,
				blobs: [[0.5, 0.5, 14]],
				palette: { low: 'plains', mid: 'desert', high: 'badlands', peak: 'mountains', shore: 'grassland' },
				icons: [[8, 9, 'town'], [19, 7, 'ruins'], [14, 12, 'camp']],
				pins: [
					{ at: [8, 9], label: 'Six Wells', shape: 'pin', color: '#1e6fd9', size: 1, entryId: 'gp-sixwells' },
					{ at: [19, 7], label: 'Cinder Bend', shape: 'flag', color: '#e8792b', size: 1, entryId: 'gp-cinder' }
				],
				by: 'u-ines'
			},
			now
		)
	];
}
