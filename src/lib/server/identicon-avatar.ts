import { Style, Avatar } from '@dicebear/core';
import definition from '@dicebear/styles/identicon.json' with { type: 'json' };

/*
 * Account avatars: DiceBear "Identicon" patterns (https://www.dicebear.com),
 * drawn from the seed stored on the account (see ./avatars: three random
 * digits, the username, three more digits). The same seed always draws the
 * same pattern. The Identicon artwork is by DiceBear, licensed CC0 1.0;
 * @dicebear/core is MIT.
 *
 * Pure JavaScript (no native code), so it works with .npmrc cpu=wasm32.
 * Server only: /avatars/u/<id>.svg draws it and pages link to that URL, so
 * the style definition never ships to the browser.
 */

/** The chosen look (Kollin's options). Change it here and bump IDENTICON_STYLE_VERSION so cached avatars refresh. */
export const IDENTICON_OPTIONS = {
	backgroundColor: ['242119', '302a20', '3b3025', '40382b', '353b2b', '292f25', '303638', '382b27', '292c35', '40342a'],
	backgroundColorFill: 'solid',
	rowColor: ['d4c5a5', 'c5ae82', 'c49a6c', 'd18c59', 'bfa15b', 'a8b477', '92a67b', '9cabb0', 'c18c80', 'a3a9c0'],
	rowColorFill: 'solid'
};

/** Part of every avatar URL: bump when IDENTICON_OPTIONS or a DiceBear upgrade changes the art. */
export const IDENTICON_STYLE_VERSION = 'identicon-1';

let style: Style<typeof definition> | null = null;
const cache = new Map<string, string>();
const CACHE_MAX = 1000;

/** The identicon avatar for a seed as an SVG string. */
export function identiconSvg(seed: string): string {
	const hit = cache.get(seed);
	if (hit !== undefined) return hit;
	style ??= new Style(definition);
	const svg = new Avatar(style, { ...IDENTICON_OPTIONS, seed } as never).toString();
	if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
	cache.set(seed, svg);
	return svg;
}
