// Map geometry shared by the viewer and tests. Leaflet runs in CRS.Simple
// with one unit per image pixel: a normalized point (x, y) in 0..1 is
// [lat, lng] = [-y * height, x * width], so the image spans
// [[-height, 0], [0, width]].

export const toLatLng = (x: number, y: number, w: number, h: number): [number, number] => [-y * h, x * w];
export const fromLatLng = (lat: number, lng: number, w: number, h: number) => ({ x: lng / w, y: -lat / h });

/** Pixel distance along a path of image-pixel points. */
export function pathPixels(points: { x: number; y: number }[]): number {
	let d = 0;
	for (let i = 1; i < points.length; i++) d += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
	return d;
}

/** A pixel distance in the map's units, e.g. "42.5 miles". Without a scale, pixels. */
export function formatDistance(px: number, width: number, scale: { across: number; unit: string } | null): string {
	if (!scale || !width) return `${Math.round(px).toLocaleString()} px`;
	const v = (px / width) * scale.across;
	const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
	return `${v.toLocaleString(undefined, { maximumFractionDigits: digits })} ${scale.unit}`;
}

/** A position in the map's units from the top-left corner. */
export function formatCoord(x: number, y: number, width: number, height: number, scale: { across: number; unit: string } | null): string {
	if (!scale || !width) return `${Math.round(x * width).toLocaleString()}, ${Math.round(y * height).toLocaleString()} px`;
	const per = scale.across;
	const f = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: per >= 100 ? 0 : 1 });
	return `${f(x * per)}, ${f(y * per * (height / width))} ${scale.unit}`;
}

/**
 * SVG pattern tile for a grid overlay. `cell` is the cell width in image
 * pixels (square side, or a hex's width corner to corner / flat to flat).
 */
export function gridTile(type: 'square' | 'hex', orientation: 'flat' | 'pointy', cell: number): { w: number; h: number; d: string } {
	if (type === 'square') return { w: cell, h: cell, d: `M${cell} 0V${cell}H0` };
	const r = cell / 2;
	const s = Math.sqrt(3) * r;
	if (orientation === 'flat') {
		// flat-topped: tile 3r × √3r, one hex plus the link to the next column
		const h = s;
		return { w: 3 * r, h, d: `M0 ${h / 2}L${r / 2} 0H${1.5 * r}L${2 * r} ${h / 2}L${1.5 * r} ${h}H${r / 2}ZM${2 * r} ${h / 2}H${3 * r}` };
	}
	// pointy-topped: the same tile turned a quarter
	const w = s;
	return { w, h: 3 * r, d: `M${w / 2} 0L${w} ${r / 2}V${1.5 * r}L${w / 2} ${2 * r}L0 ${1.5 * r}V${r / 2}ZM${w / 2} ${2 * r}V${3 * r}` };
}
