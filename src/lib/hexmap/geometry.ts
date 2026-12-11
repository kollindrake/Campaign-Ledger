// Flat-top hex geometry in "odd-q" offset coordinates: odd columns sit half a
// hex lower. Distances are in hex-radius units (corner to centre = 1), so the
// renderer only has to multiply by a zoom factor.

export const SQRT3 = Math.sqrt(3);

export interface Cell {
	c: number;
	r: number;
}

export const key = (c: number, r: number) => `${c},${r}`;

export function parseKey(k: string): Cell {
	const [c, r] = k.split(',').map(Number);
	return { c, r };
}

export function center(c: number, r: number) {
	return { x: 1 + 1.5 * c, y: (SQRT3 / 2) * (1 + 2 * r + (c & 1)) };
}

export function mapSize(cols: number, rows: number) {
	return { w: 1.5 * cols + 0.5, h: SQRT3 * rows + (cols > 1 ? SQRT3 / 2 : 0) };
}

/** Corner i of a flat-top hex sits at 60·i degrees (0 = east, clockwise on screen). */
export function corner(cx: number, cy: number, i: number, s = 1) {
	const a = (Math.PI / 3) * i;
	return { x: cx + s * Math.cos(a), y: cy + s * Math.sin(a) };
}

export const inBounds = (c: number, r: number, cols: number, rows: number) => c >= 0 && r >= 0 && c < cols && r < rows;

// axial helpers ------------------------------------------------------------

function toAxial(c: number, r: number) {
	return { q: c, r: r - (c - (c & 1)) / 2 };
}
function fromAxial(q: number, r: number): Cell {
	return { c: q, r: r + (q - (q & 1)) / 2 };
}
function roundAxial(q: number, r: number) {
	const s = -q - r;
	let rq = Math.round(q);
	let rr = Math.round(r);
	const rs = Math.round(s);
	const dq = Math.abs(rq - q);
	const dr = Math.abs(rr - r);
	const ds = Math.abs(rs - s);
	if (dq > dr && dq > ds) rq = -rr - rs;
	else if (dr > ds) rr = -rq - rs;
	return { q: rq, r: rr };
}

/** The hex under a world point (may be outside the map). */
export function cellAt(x: number, y: number): Cell {
	const px = x - 1;
	const py = y - SQRT3 / 2;
	const q = (2 / 3) * px;
	const r = (-1 / 3) * px + (SQRT3 / 3) * py;
	const a = roundAxial(q, r);
	return fromAxial(a.q, a.r);
}

/** Edge of the hex nearest to a world point. Edge e runs from corner e to corner e+1. */
export function edgeAt(x: number, y: number) {
	const cell = cellAt(x, y);
	const m = center(cell.c, cell.r);
	let a = (Math.atan2(y - m.y, x - m.x) * 180) / Math.PI;
	if (a < 0) a += 360;
	return { ...cell, e: Math.floor(a / 60) % 6, dist: Math.hypot(x - m.x, y - m.y) };
}

/** Neighbour across edge e. */
export function neighbor(c: number, r: number, e: number): Cell {
	const m = center(c, r);
	const a = (Math.PI / 180) * (30 + 60 * e);
	return cellAt(m.x + SQRT3 * Math.cos(a), m.y + SQRT3 * Math.sin(a));
}

/** A shared edge has two names; keep the one on edges 0–2 when the neighbour is on the map. */
export function canonicalEdge(c: number, r: number, e: number, cols: number, rows: number) {
	if (e >= 3) {
		const n = neighbor(c, r, e);
		if (inBounds(n.c, n.r, cols, rows)) return { c: n.c, r: n.r, e: e - 3 };
	}
	return { c, r, e };
}

/** Hexes on the straight line between two cells, inclusive. */
export function line(a: Cell, b: Cell): Cell[] {
	const A = toAxial(a.c, a.r);
	const B = toAxial(b.c, b.r);
	const n = Math.max(Math.abs(A.q - B.q), Math.abs(A.r - B.r), Math.abs(-A.q - A.r + B.q + B.r));
	const out: Cell[] = [];
	for (let i = 0; i <= n; i++) {
		const t = n === 0 ? 0 : i / n;
		// nudge to avoid ties landing exactly between two hexes
		const p = roundAxial(A.q + (B.q - A.q) * t + 1e-6, A.r + (B.r - A.r) * t + 1e-6);
		out.push(fromAxial(p.q, p.r));
	}
	return out;
}

/** All cells within `radius` steps of a cell (radius 0 = just the cell). */
export function disk(cell: Cell, radius: number): Cell[] {
	const A = toAxial(cell.c, cell.r);
	const out: Cell[] = [];
	for (let dq = -radius; dq <= radius; dq++) {
		for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
			out.push(fromAxial(A.q + dq, A.r + dr));
		}
	}
	return out;
}
