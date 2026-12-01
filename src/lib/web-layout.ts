// Layout for the relations web: a small force-directed simulation
// (Fruchterman–Reingold with gravity), written here so the web needs no graph
// library. Deterministic: the same entries and relations always start from the
// same positions, so the web looks the same on every visit and in exports.

export interface Point {
	x: number;
	y: number;
}

function hash(s: string): number {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return (h >>> 0) / 4294967296;
}

export function layoutWeb(
	ids: string[],
	links: { a: string; b: string }[],
	opts: { spacing?: number; iterations?: number; fixed?: Map<string, Point> } = {}
): Map<string, Point> {
	const k = opts.spacing ?? 165; // ideal distance between linked entries
	const n = ids.length;
	const pos = new Map<string, Point>();
	if (!n) return pos;
	const index = new Map(ids.map((id, i) => [id, i]));
	const order = [...ids].sort();
	const R = k * Math.sqrt(n) * 0.5;
	const xs = new Float64Array(n);
	const ys = new Float64Array(n);
	order.forEach((id, j) => {
		const i = index.get(id)!;
		const f = opts.fixed?.get(id);
		if (f) {
			xs[i] = f.x;
			ys[i] = f.y;
			return;
		}
		const a = (j / n) * Math.PI * 2 + hash(id) * 0.6;
		const r = R * (0.55 + 0.45 * hash(id + '#'));
		xs[i] = Math.cos(a) * r;
		ys[i] = Math.sin(a) * r;
	});
	// several relations between the same two entries pull no harder than one
	const seen = new Set<string>();
	const edges = links
		.map((l) => [index.get(l.a), index.get(l.b)])
		.filter((e): e is [number, number] => e[0] !== undefined && e[1] !== undefined && e[0] !== e[1])
		.filter(([a, b]) => {
			const key = a < b ? `${a}|${b}` : `${b}|${a}`;
			return !seen.has(key) && !!seen.add(key);
		});
	const degree = new Float64Array(n);
	for (const [a, b] of edges) (degree[a]++, degree[b]++);

	const iterations = opts.iterations ?? 400;
	let temp = k * 2;
	const dx = new Float64Array(n);
	const dy = new Float64Array(n);
	for (let it = 0; it < iterations; it++) {
		dx.fill(0);
		dy.fill(0);
		// every pair pushes apart
		for (let i = 0; i < n; i++)
			for (let j = i + 1; j < n; j++) {
				let ex = xs[i] - xs[j];
				let ey = ys[i] - ys[j];
				let d2 = ex * ex + ey * ey;
				if (d2 < 0.01) ((ex = 0.1 * (i - j)), (ey = 0.1), (d2 = 0.02));
				const f = (k * k) / d2;
				dx[i] += ex * f;
				dy[i] += ey * f;
				dx[j] -= ex * f;
				dy[j] -= ey * f;
			}
		// linked entries pull together
		for (const [a, b] of edges) {
			const ex = xs[a] - xs[b];
			const ey = ys[a] - ys[b];
			const d = Math.sqrt(ex * ex + ey * ey) || 0.01;
			const f = d / k;
			dx[a] -= ex * f;
			dy[a] -= ey * f;
			dx[b] += ex * f;
			dy[b] += ey * f;
		}
		// gentle gravity keeps separate clusters on screen
		for (let i = 0; i < n; i++) {
			const g = degree[i] ? 1 : 1.5;
			dx[i] -= xs[i] * g;
			dy[i] -= ys[i] * g;
		}
		for (let i = 0; i < n; i++) {
			if (opts.fixed?.has(ids[i])) continue;
			const d = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 1;
			const step = Math.min(d, temp);
			xs[i] += (dx[i] / d) * step;
			ys[i] += (dy[i] / d) * step;
		}
		temp = Math.max(k * 0.02, temp * 0.985);
	}
	ids.forEach((id, i) => pos.set(id, { x: Math.round(xs[i] * 10) / 10, y: Math.round(ys[i] * 10) / 10 }));
	return pos;
}

export function bounds(points: Iterable<Point>, pad = 0) {
	let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
	for (const p of points) {
		minX = Math.min(minX, p.x);
		minY = Math.min(minY, p.y);
		maxX = Math.max(maxX, p.x);
		maxY = Math.max(maxY, p.y);
	}
	if (minX === Infinity) return { x: -pad, y: -pad, width: pad * 2, height: pad * 2 };
	return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
}
