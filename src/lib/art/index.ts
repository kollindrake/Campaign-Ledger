import type { Art } from '#lib/types';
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
	if (!label) {
		svg = svg
			.replace(' role="img"', ' aria-hidden="true"')
			.replace(' aria-label=""', '')
			.replace(/<title>[^<]*<\/title>/, '');
	}
	return svg;
}

/**
 * Give one copy of a drawing ids of its own. The same picture often appears
 * twice on a page (the sidebar and the entry), and a gradient is looked up by
 * the first element with its id: if that copy is hidden, as the sidebar is on
 * a phone, the visible one loses its colours.
 */
export const ownIds = (svg: string, key: string): string => svg.replace(/( id="|url\(#|href="#)([^")]+)/g, `$1$2-${key}`);

export { shade } from './util';
