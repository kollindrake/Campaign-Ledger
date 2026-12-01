import type { Art } from '$lib/types';
import { emblemSvg } from './emblem';
import { portraitSvg } from './portrait';
import { sceneSvg } from './scene';
import { escapeXml } from './util';

/** Render a piece of generated artwork to an SVG string. `label` becomes its accessible name ('' = decorative). */
export function artSvg(art: Art, label: string, crop: 'full' | 'face' = 'full'): string {
	const l = escapeXml(label);
	let svg: string;
	switch (art.type) {
		case 'portrait':
			svg = portraitSvg(art, l);
			break;
		case 'emblem':
			svg = emblemSvg(art, l);
			break;
		case 'scene':
			svg = sceneSvg(art, l);
			break;
	}
	if (crop === 'face' && art.type === 'portrait') svg = svg.replace('viewBox="0 0 200 200"', 'viewBox="38 30 124 124"');
	if (!label) svg = svg.replace(' role="img"', ' aria-hidden="true"').replace(/<title>[^<]*<\/title>/, '');
	return svg;
}

export { shade } from './util';
