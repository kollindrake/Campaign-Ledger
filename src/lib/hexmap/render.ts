import type { HexMap, MapPin } from '#lib/types';
import { center, corner, key, mapSize, SQRT3 } from './geometry';
import { pinAnchorsBottom, pinMarkup, svgDataUrl, tileImageSrc, type ResolvedTile } from './tiles';

// Canvas renderer shared by the live editor and PNG export.

export interface View {
	/** screen position of the map origin */
	x: number;
	y: number;
	/** pixels per hex radius */
	scale: number;
}

export interface DrawOptions {
	map: HexMap;
	index: Map<string, ResolvedTile>;
	view: View;
	width: number;
	height: number;
	grid: boolean;
	coords: boolean;
	/** draw pins into the canvas (export); the editor shows pins as DOM buttons */
	pins?: boolean;
	image: (src: string) => HTMLImageElement | null;
	background?: string;
}

const FALLBACK = '#c6c0b4';

function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
	ctx.moveTo(cx + s, cy);
	for (let i = 1; i < 6; i++) {
		const p = corner(cx, cy, i, s);
		ctx.lineTo(p.x, p.y);
	}
	ctx.closePath();
}

function drawTile(ctx: CanvasRenderingContext2D, t: ResolvedTile | undefined, cx: number, cy: number, s: number, image: DrawOptions['image'], withFill: boolean) {
	if (withFill) {
		ctx.beginPath();
		hexPath(ctx, cx, cy, s);
		ctx.fillStyle = t && t.color !== 'transparent' ? t.color : FALLBACK;
		ctx.fill();
	}
	if (!t) return;
	const src = tileImageSrc(t);
	const img = src ? image(src) : null;
	if (!img) return;
	if (t.mode === 'texture') {
		ctx.save();
		ctx.beginPath();
		hexPath(ctx, cx, cy, s);
		ctx.clip();
		// cover the hex's bounding box, keeping the image's aspect ratio
		const bw = 2 * s;
		const bh = SQRT3 * s;
		const k = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
		const w = img.naturalWidth * k;
		const h = img.naturalHeight * k;
		ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
		ctx.restore();
	} else if (t.mode === 'icon') {
		const box = 1.25 * s;
		const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
		const w = img.naturalWidth * k;
		const h = img.naturalHeight * k;
		ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
	} else {
		ctx.drawImage(img, cx - s, cy - s, 2 * s, 2 * s);
	}
}

export function pinImageSrc(pin: MapPin) {
	return svgDataUrl(pinMarkup(pin.shape, pin.color), '0 0 40 40');
}

/** Screen-space pixel size of a pin. */
export const pinPixels = (pin: MapPin, scale: number) => Math.max(20, Math.min(64, scale * 1.15)) * pin.size;

export function drawMap(ctx: CanvasRenderingContext2D, o: DrawOptions) {
	const { map, view, index } = o;
	const s = view.scale;
	ctx.clearRect(0, 0, o.width, o.height);
	if (o.background) {
		ctx.fillStyle = o.background;
		ctx.fillRect(0, 0, o.width, o.height);
	}

	// visible column/row window, with a one-hex margin
	const toWorldX = (px: number) => (px - view.x) / s;
	const toWorldY = (py: number) => (py - view.y) / s;
	const c0 = Math.max(0, Math.floor((toWorldX(0) - 2) / 1.5));
	const c1 = Math.min(map.cols - 1, Math.ceil(toWorldX(o.width) / 1.5));
	const r0 = Math.max(0, Math.floor(toWorldY(0) / SQRT3) - 1);
	const r1 = Math.min(map.rows - 1, Math.ceil(toWorldY(o.height) / SQRT3));
	if (c1 < c0 || r1 < r0) return;

	const sx = (wx: number) => view.x + wx * s;
	const sy = (wy: number) => view.y + wy * s;
	// a hair of overdraw hides anti-aliasing seams between neighbouring fills
	const fillR = s + 0.6;

	for (let c = c0; c <= c1; c++) {
		for (let r = r0; r <= r1; r++) {
			const m = center(c, r);
			const t = index.get(map.cells[key(c, r)] ?? map.defaultTile);
			drawTile(ctx, t, sx(m.x), sy(m.y), fillR, o.image, true);
		}
	}

	if (o.grid && s >= 4) {
		ctx.beginPath();
		for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
			const m = center(c, r);
			hexPath(ctx, sx(m.x), sy(m.y), s);
		}
		ctx.strokeStyle = 'rgba(10, 18, 32, 0.72)';
		ctx.lineWidth = Math.max(0.6, Math.min(1.6, s * 0.045));
		ctx.stroke();
	}

	for (const [k, id] of Object.entries(map.icons)) {
		const [c, r] = k.split(',').map(Number);
		if (c < c0 || c > c1 || r < r0 || r > r1) continue;
		const m = center(c, r);
		drawTile(ctx, index.get(id), sx(m.x), sy(m.y), s, o.image, false);
	}

	if (map.borders.length) {
		ctx.lineCap = 'round';
		ctx.lineWidth = Math.max(2, s * 0.16);
		for (const b of map.borders) {
			const m = center(b.c, b.r);
			const a = corner(sx(m.x), sy(m.y), b.e, s);
			const z = corner(sx(m.x), sy(m.y), b.e + 1, s);
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(z.x, z.y);
			ctx.strokeStyle = 'rgba(0,0,0,0.35)';
			ctx.lineWidth = Math.max(3, s * 0.22);
			ctx.stroke();
			ctx.strokeStyle = b.color;
			ctx.lineWidth = Math.max(2, s * 0.14);
			ctx.stroke();
		}
	}

	if (o.coords && s >= 16) {
		ctx.fillStyle = 'rgba(255,255,255,0.92)';
		ctx.strokeStyle = 'rgba(0,0,0,0.55)';
		ctx.lineWidth = 2.5;
		ctx.font = `600 ${Math.max(8, Math.min(13, s * 0.3))}px system-ui, sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'alphabetic';
		for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
			const m = center(c, r);
			const label = `${c},${r}`;
			const y = sy(m.y) + s * 0.78;
			ctx.strokeText(label, sx(m.x), y);
			ctx.fillText(label, sx(m.x), y);
		}
	}

	if (o.pins) {
		for (const p of map.pins) {
			const img = o.image(pinImageSrc(p));
			if (!img) continue;
			const px = pinPixels(p, s);
			const x = sx(p.x) - px / 2;
			const y = pinAnchorsBottom(p.shape) ? sy(p.y) - px : sy(p.y) - px / 2;
			ctx.drawImage(img, x, y, px, px);
			if (p.label) {
				ctx.font = `700 ${Math.max(11, px * 0.36)}px system-ui, sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'top';
				ctx.lineWidth = 3.5;
				ctx.strokeStyle = 'rgba(0,0,0,0.75)';
				ctx.fillStyle = '#fff';
				const ty = pinAnchorsBottom(p.shape) ? sy(p.y) + 2 : sy(p.y) + px / 2 + 2;
				ctx.strokeText(p.label, sx(p.x), ty);
				ctx.fillText(p.label, sx(p.x), ty);
			}
		}
	}

	// map edge
	const size = mapSize(map.cols, map.rows);
	ctx.strokeStyle = 'rgba(0,0,0,0.25)';
	ctx.lineWidth = 1;
	ctx.strokeRect(view.x, view.y, size.w * s, size.h * s);
}

/** Load every image a full export needs, then resolve with a lookup. */
export async function preloadImages(srcs: Iterable<string>) {
	const cache = new Map<string, HTMLImageElement>();
	await Promise.all(
		[...new Set(srcs)].map(
			(src) =>
				new Promise<void>((done) => {
					const img = new Image();
					img.onload = () => {
						cache.set(src, img);
						done();
					};
					img.onerror = () => done();
					img.src = src;
				})
		)
	);
	return (src: string) => cache.get(src) ?? null;
}

/** Render the whole map to a PNG blob at a fixed resolution. */
export async function exportPng(map: HexMap, index: Map<string, ResolvedTile>, opts: { grid: boolean; coords: boolean; pins: boolean }) {
	const size = mapSize(map.cols, map.rows);
	const scale = Math.max(12, Math.min(48, Math.floor(4000 / Math.max(size.w, size.h))));
	const pad = Math.round(scale * 0.6);
	const width = Math.ceil(size.w * scale) + pad * 2;
	const height = Math.ceil(size.h * scale) + pad * 2;
	const srcs: string[] = [];
	for (const id of new Set([map.defaultTile, ...Object.values(map.cells), ...Object.values(map.icons)])) {
		const t = index.get(id);
		const src = t && tileImageSrc(t);
		if (src) srcs.push(src);
	}
	if (opts.pins) for (const p of map.pins) srcs.push(pinImageSrc(p));
	const image = await preloadImages(srcs);
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	drawMap(ctx, { map, index, view: { x: pad, y: pad, scale }, width, height, grid: opts.grid, coords: opts.coords, pins: opts.pins, image, background: '#10141c' });
	return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), 'image/png'));
}
