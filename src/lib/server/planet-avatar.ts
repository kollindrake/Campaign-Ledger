import { Style, Avatar } from '@dicebear/core';
import definition from '@dicebear/styles/planets.json' with { type: 'json' };

/*
 * Account avatars: DiceBear "Planets" (https://www.dicebear.com), seeded by
 * the account's username, so the same username always gets the same planet.
 * The Planets artwork is by DiceBear, licensed CC0 1.0; @dicebear/core is MIT.
 *
 * Pure JavaScript (no native code), so it works with .npmrc cpu=wasm32.
 * Server only: /avatars/u/<id>.svg draws it and pages link to that URL, so
 * the style definition never ships to the browser.
 */

/** The chosen look. Change it here and bump PLANET_STYLE_VERSION so cached avatars refresh. */
export const PLANET_OPTIONS = {
	surfaceVariant: { banded: 1, belted: 1, cap: 1, cracked: 1, cratered: 1, marbled: 1, speckled: 1, spotted: 1, swirl: 1, terra: 1 },
	starVariant: { faint: 1, large: 1, medium: 1, small: 1, sparkle: 1 },
	backgroundColorFill: ['linear'],
	moonColorFill: ['linear'],
	planetColorAngle: -106,
	backgroundColorFillStops: 2,
	backgroundColorAngle: -122,
	borderRadius: 0,
	flip: 'horizontal'
} as const;

/** Part of every avatar URL: bump when PLANET_OPTIONS or a DiceBear upgrade changes the art. */
export const PLANET_STYLE_VERSION = 'planets-1';

let style: Style<typeof definition> | null = null;
const cache = new Map<string, string>();
const CACHE_MAX = 1000;

/** The planet avatar for a seed (an account's username) as an SVG string. */
export function planetSvg(seed: string): string {
	const hit = cache.get(seed);
	if (hit !== undefined) return hit;
	style ??= new Style(definition);
	const svg = new Avatar(style, { ...PLANET_OPTIONS, seed }).toString();
	if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
	cache.set(seed, svg);
	return svg;
}
