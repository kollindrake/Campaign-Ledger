import { Avatar, Style } from '@dicebear/core';
import definition from '@dicebear/styles/identicon.json' with { type: 'json' };
import type { PortraitArt } from '#lib/types';
import { rng, uid } from './util';

// DiceBear Identicon avatars with vibrant funky linear-gradient foregrounds on
// dark backgrounds. Seeded deterministically from the PortraitArt record so
// server rendering and browser hydration produce identical markup.

const FOREGROUND_PLACEHOLDER = 'ff00ff';

const DARK_BACKGROUNDS = [
	'0d0b1a',
	'111324',
	'151026',
	'0c1622',
	'16131f',
	'0f171d',
	'191120',
	'0b141a'
] as const;

const FUNKY_GRADIENTS: readonly [string, string, string][] = [
	['#ff2e97', '#ff8c1a', '#ffd60a'],
	['#00f5a0', '#00f0ff', '#a855f7'],
	['#ff4fd8', '#a855f7', '#00f0ff'],
	['#b8ff2c', '#00f5a0', '#38bdf8'],
	['#ffd60a', '#ff6b35', '#ff2e97'],
	['#38bdf8', '#a855f7', '#ff4fd8'],
	['#00f0ff', '#b8ff2c', '#ffd60a'],
	['#ff6b35', '#ff2e97', '#a855f7'],
	['#a855f7', '#00f0ff', '#00f5a0'],
	['#ff2e97', '#ffd60a', '#00f5a0'],
	['#ff8c1a', '#ff4fd8', '#38bdf8'],
	['#00f5a0', '#ffd60a', '#ff6b35']
];

const GRADIENT_VECTORS: readonly [number, number, number, number][] = [
	[0, 0, 5, 5],
	[5, 0, 0, 5],
	[0, 1, 5, 4],
	[0, 4, 5, 1],
	[1, 0, 4, 5],
	[4, 0, 1, 5]
];

let style: Style<typeof definition> | null = null;

export function portraitSvg(p: PortraitArt, label: string): string {
	const seed = JSON.stringify(p);
	const id = uid('id', p);
	const rand = rng(seed);

	const bg = DARK_BACKGROUNDS[Math.floor(rand() * DARK_BACKGROUNDS.length)];
	const [c0, c1, c2] = FUNKY_GRADIENTS[Math.floor(rand() * FUNKY_GRADIENTS.length)];
	const [x1, y1, x2, y2] = GRADIENT_VECTORS[Math.floor(rand() * GRADIENT_VECTORS.length)];

	const gradId = `${id}-fg`;

	style ??= new Style(definition);
	const raw = new Avatar(style, {
		seed,
		backgroundColor: [bg],
		backgroundColorFill: 'solid',
		rowColor: [FOREGROUND_PLACEHOLDER],
		rowColorFill: 'solid'
	} as never).toString();

	const defs = `<defs><linearGradient id="${gradId}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${c0}"/><stop offset="50%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>`;

	return raw
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<metadata[\s\S]*?<\/metadata>/, '')
		.replace(' aria-hidden="true"', '')
		.replace('<svg ', `<svg role="img" aria-label="${label}" `)
		.replace(/(<svg[^>]*>)/, `$1<title>${label}</title>${defs}`)
		.replace(/(id|url\(#)(clip|row-[a-z]+)-([0-9a-z]+)/g, `$1$2-${id}`)
		.replaceAll(`fill="#${FOREGROUND_PLACEHOLDER}"`, `fill="url(#${gradId})"`);
}
