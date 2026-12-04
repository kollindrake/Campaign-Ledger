/*
 * Procedural account avatars, drawn as SVG.
 *
 * The twelve styles and the first eight colour palettes are adapted from
 * profile-icon-generator by Henry Lok (https://github.com/HenryLok0/profile-icon-generator),
 * which draws them with p5.js on a canvas. They are redrawn here as plain SVG
 * so the server and the browser produce the same image with no dependency.
 *
 * MIT License
 *
 * Copyright (c) 2025 Henry Lok
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Changes from the original: SVG output instead of canvas; a 128-bit string
 * hash (cyrb128) feeding the sfc32 generator instead of summing character
 * codes (which gave "ab" and "ba" the same picture); the seed is the account
 * id plus a variant number, so renaming an account keeps its avatar and
 * "Randomize" picks a new variant; palette roles (darkest, lightest) are found
 * by luminance so every style works with every palette.
 */

// ---------- styles and palettes ----------

export const AVATAR_STYLES = [
	{ id: 'geometric', label: 'Geometric' },
	{ id: 'organic', label: 'Organic' },
	{ id: 'monogram', label: 'Monogram' },
	{ id: 'pixel', label: 'Pixel Mosaic' },
	{ id: 'strata', label: 'Strata' },
	{ id: 'cosmic', label: 'Cosmic' },
	{ id: 'blueprint', label: 'Blueprint' },
	{ id: 'blocks', label: 'Abstract Blocks' },
	{ id: 'crystal', label: 'Crystal' },
	{ id: 'minimalist', label: 'Minimalist' },
	{ id: 'ink', label: 'Ink Splash' },
	{ id: 'mesh', label: 'Polygonal Mesh' }
] as const;

export type AvatarStyle = (typeof AVATAR_STYLES)[number]['id'];

export const AVATAR_PALETTES = [
	// the reference repository's palettes
	{ id: 'harbor', label: 'Harbor', colors: ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'] },
	{ id: 'skyline', label: 'Skyline', colors: ['#8ecae6', '#219ebc', '#023047', '#ffb703', '#fb8500'] },
	{ id: 'ember', label: 'Ember', colors: ['#390099', '#9e0059', '#ff0054', '#ff5400', '#ffbd00'] },
	{ id: 'violet', label: 'Violet', colors: ['#2d00f7', '#6a00f4', '#a100f2', '#b100e8', '#bc00dd'] },
	{ id: 'deep-sea', label: 'Deep Sea', colors: ['#006466', '#065a60', '#0b525b', '#144552', '#1b3a4b', '#212f45', '#272640', '#312244', '#3e1f47', '#4d194d'] },
	{ id: 'cobalt', label: 'Cobalt', colors: ['#0d47a1', '#1976d2', '#42a5f5', '#90caf9', '#e3f2fd'] },
	{ id: 'earth', label: 'Earth', colors: ['#5d4037', '#795548', '#a1887f', '#d7ccc8', '#efebe9'] },
	{ id: 'graphite', label: 'Graphite', colors: ['#212121', '#424242', '#616161', '#9e9e9e', '#eeeeee'] },
	// Campaign Ledger additions
	{ id: 'parchment', label: 'Parchment', colors: ['#3b2f2f', '#8c2f39', '#b08d57', '#d9c7a1', '#f6f1e7'] },
	{ id: 'forest', label: 'Forest', colors: ['#1b3a2b', '#2d6a4f', '#52b788', '#b7e4c7', '#f1faee'] },
	{ id: 'dusk', label: 'Dusk', colors: ['#22223b', '#4a4e69', '#9a8c98', '#c9ada7', '#f2e9e4'] },
	{ id: 'citrus', label: 'Citrus', colors: ['#283618', '#606c38', '#dda15e', '#bc6c25', '#fefae0'] }
] as const;

export type AvatarPaletteId = (typeof AVATAR_PALETTES)[number]['id'];

const STYLE_IDS = new Set<string>(AVATAR_STYLES.map((s) => s.id));
const PALETTE_IDS = new Set<string>(AVATAR_PALETTES.map((p) => p.id));
export const isAvatarStyle = (v: unknown): v is AvatarStyle => typeof v === 'string' && STYLE_IDS.has(v);
export const isAvatarPalette = (v: unknown): v is AvatarPaletteId => typeof v === 'string' && PALETTE_IDS.has(v);

// ---------- deterministic randomness ----------

/** cyrb128: a fast 128-bit string hash (public domain, bryc). Four 32-bit words. */
export function cyrb128(str: string): [number, number, number, number] {
	let h1 = 1779033703,
		h2 = 3144134277,
		h3 = 1013904242,
		h4 = 2773480762;
	for (let i = 0; i < str.length; i++) {
		const k = str.charCodeAt(i);
		h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
		h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
		h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
		h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
	}
	h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
	h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
	h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
	h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
	h1 ^= h2 ^ h3 ^ h4;
	h2 ^= h1;
	h3 ^= h1;
	h4 ^= h1;
	return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** sfc32 seeded from a string: a uniform generator in [0, 1). */
export function seededRandom(seed: string): () => number {
	let [a, b, c, d] = cyrb128(seed);
	const next = () => {
		a >>>= 0;
		b >>>= 0;
		c >>>= 0;
		d >>>= 0;
		let t = (a + b) | 0;
		a = b ^ (b >>> 9);
		b = (c + (c << 3)) | 0;
		c = (c << 21) | (c >>> 11);
		d = (d + 1) | 0;
		t = (t + d) | 0;
		c = (c + t) | 0;
		return (t >>> 0) / 4294967296;
	};
	for (let i = 0; i < 12; i++) next(); // warm up
	return next;
}

class Rand {
	constructor(private next: () => number) {}
	num(min = 0, max = 1) {
		return min + this.next() * (max - min);
	}
	int(min: number, maxExclusive: number) {
		return Math.floor(this.num(min, maxExclusive));
	}
	pick<T>(list: readonly T[]): T {
		return list[Math.floor(this.next() * list.length)];
	}
}

// ---------- preferences ----------

export interface AvatarPrefs {
	style: AvatarStyle;
	palette: AvatarPaletteId;
	/** primary colour (#rrggbb) replacing the palette's first colour, or null */
	color: string | null;
	/** up to three characters; null = taken from the display name */
	initials: string | null;
	/** draw the initials over the artwork (Monogram always shows them) */
	showInitials: boolean;
	/** 0 = the account's original picture; "Randomize" moves to another */
	variant: number;
}

/** The generated avatar an account starts with: style and palette both come from its id. */
export function defaultAvatarPrefs(seed: string): AvatarPrefs {
	const [a, b] = cyrb128(`avatar-default:${seed}`);
	return {
		style: AVATAR_STYLES[a % AVATAR_STYLES.length].id,
		palette: AVATAR_PALETTES[b % AVATAR_PALETTES.length].id,
		color: null,
		initials: null,
		showInitials: false,
		variant: 0
	};
}

const HEX = /^#[0-9a-f]{6}$/i;
export const cleanInitials = (v: unknown): string | null => {
	const s = Array.from(String(v ?? '').replace(/[\s<>&"'`]/g, '')).slice(0, 3).join('').toUpperCase();
	return s || null;
};

/** Accept stored or submitted preferences, falling back field by field to the account's defaults. */
export function normalizeAvatarPrefs(raw: unknown, seed: string): AvatarPrefs {
	const d = defaultAvatarPrefs(seed);
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const variant = Number(r.variant);
	return {
		style: isAvatarStyle(r.style) ? r.style : d.style,
		palette: isAvatarPalette(r.palette) ? r.palette : d.palette,
		color: typeof r.color === 'string' && HEX.test(r.color) ? r.color.toLowerCase() : null,
		initials: cleanInitials(r.initials),
		showInitials: r.showInitials === true,
		variant: Number.isInteger(variant) && variant >= 0 && variant < 2 ** 31 ? variant : 0
	};
}

export function initialsOf(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (!parts.length) return '?';
	const first = Array.from(parts[0]);
	if (parts.length > 1) return (first[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase();
	return first.slice(0, 2).join('').toUpperCase();
}

/** A short, stable fingerprint of what the picture depends on (for cache-busting URLs). */
export function avatarVersion(seed: string, name: string, p: AvatarPrefs): string {
	return cyrb128(JSON.stringify([seed, name, p]))[0].toString(36);
}

// ---------- colour helpers ----------

function rgb(hex: string): [number, number, number] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string): number {
	const [r, g, b] = rgb(hex).map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function mix(a: string, b: string, t: number): string {
	const x = rgb(a);
	const y = rgb(b);
	return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// ---------- drawing ----------

const S = 256;
const f = (n: number) => Math.round(n * 10) / 10;

interface Ctx {
	r: Rand;
	pal: string[];
	dark: string;
	light: string;
	initials: string;
}

type Draw = (c: Ctx) => string;

function polygon(cx: number, cy: number, radius: number, sides: number, start: number) {
	const pts: string[] = [];
	for (let j = 0; j < sides; j++) {
		const a = start + (j / sides) * Math.PI * 2;
		pts.push(`${f(cx + Math.cos(a) * radius)},${f(cy + Math.sin(a) * radius)}`);
	}
	return pts.join(' ');
}

const others = (pal: string[], not: string) => {
	const rest = pal.filter((c) => c !== not);
	return rest.length ? rest : pal;
};

const DRAW: Record<AvatarStyle, Draw> = {
	// nested polygons, largest first
	geometric({ r, pal }) {
		const bg = r.pick(pal);
		let out = `<rect width="${S}" height="${S}" fill="${bg}"/>`;
		const layers = r.int(3, 6);
		for (let i = layers; i > 0; i--) {
			const size = (S / layers) * i * 0.8;
			out += `<polygon points="${polygon(128, 128, size / 2, r.int(3, 9), r.num(0, Math.PI * 2))}" fill="${r.pick(others(pal, bg))}" stroke="${r.pick(pal)}" stroke-width="2"/>`;
		}
		return out;
	},
	// gradient sky with flowing waves
	organic({ r, pal }) {
		const c1 = r.pick(pal);
		const c2 = r.pick(others(pal, c1));
		let out = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="${S}" height="${S}" fill="url(#g)"/>`;
		const waves = r.int(3, 7);
		for (let i = 0; i < waves; i++) {
			const yOff = r.num(-50, 50);
			const freq = r.num(0.01, 0.05);
			const phase = r.num(0, Math.PI * 2);
			const amp = r.num(20, 60);
			const pts: string[] = [];
			for (let x = -10; x <= S + 10; x += 8) pts.push(`${x},${f(128 + yOff + Math.sin(x * freq + phase) * amp)}`);
			out += `<polyline points="${pts.join(' ')}" fill="none" stroke="${r.pick(pal)}" stroke-width="${f(r.num(2, 6))}" stroke-linecap="round" stroke-linejoin="round"/>`;
		}
		return out;
	},
	// large initials over soft shapes
	monogram({ r, pal, light }) {
		let out = `<rect width="${S}" height="${S}" fill="${light}"/>`;
		out += `<rect x="${f(r.num(10, 60))}" y="${f(r.num(10, 80))}" width="${f(r.num(100, 160))}" height="${f(r.num(40, 80))}" rx="20" fill="${r.pick(others(pal, light))}" opacity="0.85"/>`;
		out += `<ellipse cx="${f(r.num(60, 196))}" cy="${f(r.num(120, 196))}" rx="${f(r.num(40, 70))}" ry="${f(r.num(20, 40))}" fill="${r.pick(others(pal, light))}" opacity="0.85"/>`;
		return out;
	},
	// low-resolution coloured squares
	pixel({ r, pal }) {
		const n = r.pick([6, 8, 10, 12]);
		const cell = S / n;
		// mirrored left to right, so it reads as a sprite
		let out = '';
		for (let y = 0; y < n; y++)
			for (let x = 0; x < Math.ceil(n / 2); x++) {
				const fill = r.pick(pal);
				const op = f(r.num(0.65, 1));
				out += `<rect x="${f(x * cell)}" y="${f(y * cell)}" width="${f(cell + 0.5)}" height="${f(cell + 0.5)}" fill="${fill}" opacity="${op}"/>`;
				if (x !== n - 1 - x) out += `<rect x="${f((n - 1 - x) * cell)}" y="${f(y * cell)}" width="${f(cell + 0.5)}" height="${f(cell + 0.5)}" fill="${fill}" opacity="${op}"/>`;
			}
		return `<rect width="${S}" height="${S}" fill="${pal[0]}"/>${out}`;
	},
	// horizontal earth layers with a grain of fine lines
	strata({ r, pal }) {
		let out = '';
		let y = 0;
		while (y < S) {
			const h = r.num(10, 40);
			const wobble = r.num(-8, 8);
			out += `<path d="M0 ${f(y)} Q128 ${f(y + wobble)} 256 ${f(y)} V${f(y + h + 2)} H0Z" fill="${r.pick(pal)}"/>`;
			y += h;
		}
		for (let i = 0; i < 40; i++) {
			const yy = r.num(0, S);
			const x = r.num(0, S);
			out += `<line x1="${f(x)}" y1="${f(yy)}" x2="${f(x + r.num(10, 50))}" y2="${f(yy)}" stroke="#000" stroke-opacity="0.12" stroke-width="1"/>`;
		}
		return out;
	},
	// stars and a nebula on deep space
	cosmic({ r, pal }) {
		const n1 = r.pick(pal);
		const n2 = r.pick(others(pal, n1));
		const cx = r.num(70, 186);
		const cy = r.num(70, 186);
		let out = `<defs><radialGradient id="n1" cx="${f(cx / S)}" cy="${f(cy / S)}" r="0.55"><stop offset="0" stop-color="${n1}" stop-opacity="0.85"/><stop offset="1" stop-color="${n1}" stop-opacity="0"/></radialGradient><radialGradient id="n2" cx="${f(r.num(0.2, 0.8))}" cy="${f(r.num(0.2, 0.8))}" r="0.45"><stop offset="0" stop-color="${n2}" stop-opacity="0.7"/><stop offset="1" stop-color="${n2}" stop-opacity="0"/></radialGradient></defs>`;
		out += `<rect width="${S}" height="${S}" fill="#05060d"/><rect width="${S}" height="${S}" fill="url(#n1)"/><rect width="${S}" height="${S}" fill="url(#n2)"/>`;
		for (let i = 0; i < 70; i++) {
			out += `<circle cx="${f(r.num(0, S))}" cy="${f(r.num(0, S))}" r="${f(r.num(0.5, 1.6))}" fill="#fff" opacity="${f(r.num(0.4, 1))}"/>`;
		}
		return out;
	},
	// grid paper with schematic circles
	blueprint({ r, pal, dark, light }) {
		const bg = mix(dark, '#0b2a5b', 0.35);
		let out = `<rect width="${S}" height="${S}" fill="${bg}"/>`;
		let grid = '';
		for (let i = 16; i < S; i += 16) grid += `M${i} 0V${S}M0 ${i}H${S}`;
		out += `<path d="${grid}" stroke="${light}" stroke-opacity="0.22" stroke-width="1"/>`;
		const count = r.int(3, 6);
		for (let i = 0; i < count; i++) {
			const x = r.num(30, 226);
			const y = r.num(30, 226);
			const rad = r.num(14, 56);
			out += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="none" stroke="${r.pick([light, ...pal])}" stroke-width="2"/>`;
			out += `<path d="M${f(x - rad - 8)} ${f(y)}H${f(x + rad + 8)}M${f(x)} ${f(y - rad - 8)}V${f(y + rad + 8)}" stroke="${light}" stroke-opacity="0.6" stroke-width="1" stroke-dasharray="4 3"/>`;
		}
		return out;
	},
	// rounded colour blocks
	blocks({ r, pal, light }) {
		let out = `<rect width="${S}" height="${S}" fill="${light}"/>`;
		const n = r.int(5, 9);
		for (let i = 0; i < n; i++) {
			out += `<rect x="${f(r.num(0, 190))}" y="${f(r.num(0, 190))}" width="${f(r.num(40, 110))}" height="${f(r.num(30, 90))}" rx="10" fill="${r.pick(others(pal, light))}" opacity="${f(r.num(0.75, 1))}"/>`;
		}
		return out;
	},
	// shards radiating from the centre
	crystal({ r, pal }) {
		const bg = r.pick(pal);
		let out = `<rect width="${S}" height="${S}" fill="${bg}"/>`;
		const n = r.int(12, 20);
		for (let i = 0; i < n; i++) {
			const a = r.num(0, Math.PI * 2);
			const b = a + r.num(0.2, 0.8);
			const r1 = r.num(20, 80);
			const r2 = r.num(80, 150);
			out += `<polygon points="128,128 ${f(128 + Math.cos(a) * r1)},${f(128 + Math.sin(a) * r1)} ${f(128 + Math.cos(b) * r2)},${f(128 + Math.sin(b) * r2)}" fill="${r.pick(others(pal, bg))}" opacity="${f(r.num(0.62, 0.9))}"/>`;
		}
		return out;
	},
	// soft background, a few lines and dots
	minimalist({ r, pal, dark, light }) {
		const bg = mix(light, r.pick(pal), 0.15);
		let out = `<rect width="${S}" height="${S}" fill="${bg}"/>`;
		for (let i = 1; i <= 3; i++) {
			const x = r.num(30, 70) + i * r.num(30, 50);
			out += `<line x1="${f(x)}" y1="${f(r.num(30, 70))}" x2="${f(x)}" y2="${f(r.num(150, 220))}" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>`;
		}
		const mid = others(others(pal, dark), light);
		out += `<circle cx="${f(r.num(40, 110))}" cy="${f(r.num(40, 110))}" r="${f(r.num(18, 30))}" fill="${r.pick(mid)}"/>`;
		out += `<circle cx="${f(r.num(140, 210))}" cy="${f(r.num(140, 210))}" r="${f(r.num(12, 24))}" fill="${r.pick(mid)}"/>`;
		return out;
	},
	// layered ink drops with fine spray lines
	ink({ r, pal, light }) {
		let out = `<rect width="${S}" height="${S}" fill="${light}"/>`;
		const drops = r.int(5, 9);
		for (let i = 0; i < drops; i++) {
			const x = r.num(40, 216);
			const y = r.num(40, 216);
			const base = r.num(18, 46);
			const col = r.pick(others(pal, light));
			for (let k = 0; k < 4; k++) {
				const rr = base * (1 - k * 0.22);
				out += `<ellipse cx="${f(x + r.num(-3, 3))}" cy="${f(y + r.num(-3, 3))}" rx="${f(rr * r.num(0.9, 1.1))}" ry="${f(rr * r.num(0.8, 1.2))}" fill="${k % 2 ? r.pick(pal) : col}" opacity="${f(0.25 + k * 0.18)}"/>`;
			}
			const rays = r.int(5, 10);
			let d = '';
			for (let k = 0; k < rays; k++) {
				const a = r.num(0, Math.PI * 2);
				const len = base + r.num(6, 30);
				d += `M${f(x)} ${f(y)}L${f(x + Math.cos(a) * len)} ${f(y + Math.sin(a) * len)}`;
			}
			out += `<path d="${d}" stroke="${col}" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>`;
		}
		return out;
	},
	// polygons joining random points, with nodes
	mesh({ r, pal }) {
		const bg = r.pick(pal);
		const line = r.pick(others(pal, bg));
		let out = `<rect width="${S}" height="${S}" fill="${bg}"/>`;
		const pts = Array.from({ length: 26 }, () => [r.num(0, S), r.num(0, S)] as const);
		for (let i = 0; i < 16; i++) {
			const start = r.int(0, pts.length);
			const count = r.int(3, 6);
			const step = r.int(1, 4);
			const poly = Array.from({ length: count }, (_, k) => pts[(start + k * step) % pts.length]);
			out += `<polygon points="${poly.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')}" fill="${r.pick(pal)}" fill-opacity="0.18" stroke="${line}" stroke-width="1.2"/>`;
		}
		for (const [x, y] of pts) out += `<circle cx="${f(x)}" cy="${f(y)}" r="2.6" fill="${r.pick(others(pal, bg))}"/>`;
		return out;
	}
};

function escapeXml(s: string): string {
	return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface AvatarInput {
	/** stable account id */
	seed: string;
	/** display name, for initials and the accessible title */
	name: string;
	prefs: AvatarPrefs;
}

/** The avatar as a standalone SVG document (256 × 256). */
export function avatarSvg({ seed, name, prefs }: AvatarInput): string {
	const p = normalizeAvatarPrefs(prefs, seed);
	const palette = AVATAR_PALETTES.find((x) => x.id === p.palette)!;
	const pal: string[] = [...palette.colors];
	if (p.color) pal[0] = p.color;
	const sorted = [...pal].sort((a, b) => lum(a) - lum(b));
	const ctx: Ctx = {
		r: new Rand(seededRandom(`${seed}#${p.variant}#${p.style}`)),
		pal,
		dark: sorted[0],
		light: sorted[sorted.length - 1],
		initials: p.initials ?? initialsOf(name)
	};
	let body = DRAW[p.style](ctx);
	if (p.style === 'monogram' || p.showInitials) {
		const text = escapeXml(ctx.initials);
		const len = Array.from(ctx.initials).length;
		const size = p.style === 'monogram' ? (len > 2 ? 84 : 112) : len > 2 ? 72 : 92;
		// readable on whatever is under it: dark text on light art, light on dark
		const under = p.style === 'monogram' ? ctx.light : mix(ctx.dark, ctx.light, 0.5);
		const fill = p.style === 'monogram' ? mix(ctx.dark, pal[0], 0.25) : lum(under) > 0.35 ? '#111111' : '#ffffff';
		const stroke = fill === '#ffffff' ? '#000000' : '#ffffff';
		body += `<text x="128" y="132" text-anchor="middle" dominant-baseline="central" font-family="Inter, 'Atkinson Hyperlegible', 'Segoe UI', system-ui, sans-serif" font-weight="800" font-size="${size}" letter-spacing="-2" fill="${fill}" stroke="${stroke}" stroke-opacity="${p.style === 'monogram' ? 0 : 0.35}" stroke-width="4" paint-order="stroke">${text}</text>`;
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}"><title>${escapeXml(name)}</title>${body}</svg>`;
}

export const avatarDataUri = (input: AvatarInput) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(avatarSvg(input))}`;
