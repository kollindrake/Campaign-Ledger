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

export const PAPER = '#f6f1e7';
export const SURFACE = '#fffdf8';
export const NIGHT = '#16181c';
export const NIGHT_SURFACE = '#1e2126';

/** CSS custom properties for a campaign accent in both themes. */
export function accentVars(accent: string): string {
	const light = readableOn(accent, PAPER);
	const dark = readableOn(accent, NIGHT_SURFACE, 5);
	const onAccent = contrast('#ffffff', light) >= 4.5 ? '#ffffff' : '#111111';
	return `--accent-l:${light};--accent-d:${dark};--on-accent:${onAccent};`;
}
