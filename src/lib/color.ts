import { hexToRgb, shade } from './art/util';

function luminance(hex: string): number {
	const [r, g, b] = hexToRgb(hex).map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
	const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
	return (x + 0.05) / (y + 0.05);
}

/** Nudge a colour darker (or lighter) until it reaches the target contrast on `bg`. */
export function readableOn(color: string, bg: string, target = 4.6): string {
	const darken = luminance(bg) > 0.4;
	let c = color;
	for (let i = 0; i < 40 && contrast(c, bg) < target; i++) c = shade(c, darken ? -0.06 : 0.06);
	return c;
}

/** The panel colours an accent has to be readable on: a light campaign palette's, and the Ledger default's (app.css). */
export const LIGHT_SURFACE = '#dfecd8';
export const NIGHT_SURFACE = '#132710';

/** Phosphor green, the accent of a campaign that hasn't chosen one, and how it lights up on hover. */
export const DEFAULT_ACCENT = '#65be47';
const DEFAULT_ACCENT_HOVER = '#92d879';

/** A chosen colour, a little lighter, for hover. */
export const lit = (color: string) => `color-mix(in srgb, ${color} 90%, #fff)`;

/** CSS custom properties for a campaign accent on light and dark surfaces. */
export function accentVars(accent: string): string {
	// readable as text on pages and on panels; buttons keep the exact colour (--accent-fill) with whichever text reads on it
	const light = readableOn(accent, LIGHT_SURFACE);
	const dark = readableOn(accent, NIGHT_SURFACE, 5);
	const onAccent = contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : '#0b1808';
	const hover = accent.toLowerCase() === DEFAULT_ACCENT ? DEFAULT_ACCENT_HOVER : lit(accent);
	return `--accent-l:${light};--accent-d:${dark};--accent-fill:${accent};--accent-hover:${hover};--on-accent:${onAccent};`;
}
