import { Style, Avatar } from '@dicebear/core';
import definition from '@dicebear/styles/bottts-neutral.json' with { type: 'json' };

/*
 * Account avatars: DiceBear "Bottts Neutral" robots (https://www.dicebear.com),
 * drawn from the seed stored on the account (see ./avatars: three random
 * digits, the username, three more digits). The same seed always draws the
 * same robot. Bottts artwork is by Pablo Stanley (https://bottts.com), free
 * for personal and commercial use; @dicebear/core is MIT.
 *
 * Pure JavaScript (no native code), so it works with .npmrc cpu=wasm32.
 * Server only: /avatars/u/<id>.svg draws it and pages link to that URL, so
 * the style definition never ships to the browser.
 */

/** The chosen look (Kollin's options). Change it here and bump ROBOT_STYLE_VERSION so cached avatars refresh. */
export const ROBOT_OPTIONS = {
	textureProbability: 100,
	backgroundColor: [
		'b5a17c', '9c8564', '70503c', 'a16b4d', '626b43', '454f38', '59636b', '383f46', '24282b', '85724f',
		'345b83', 'c4a044', '427d49', '326c6b', '737c36', 'ac8239', '68536f', '803c38', '914d36', '4e6378'
	],
	eyesVariant: ['bulging', 'frame1', 'frame2', 'robocop', 'roundFrame01', 'roundFrame02', 'sensor', 'shade01'],
	mouthVariant: ['bite', 'diagram', 'grill01', 'grill02', 'grill03', 'square01', 'square02'],
	backgroundColorFill: ['solid']
};

/** Part of every avatar URL: bump when ROBOT_OPTIONS or a DiceBear upgrade changes the art. */
export const ROBOT_STYLE_VERSION = 'bottts-neutral-1';

let style: Style<typeof definition> | null = null;
const cache = new Map<string, string>();
const CACHE_MAX = 1000;

/** The robot avatar for a seed as an SVG string. */
export function robotSvg(seed: string): string {
	const hit = cache.get(seed);
	if (hit !== undefined) return hit;
	style ??= new Style(definition);
	const svg = new Avatar(style, { ...ROBOT_OPTIONS, seed } as never).toString();
	if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
	cache.set(seed, svg);
	return svg;
}
