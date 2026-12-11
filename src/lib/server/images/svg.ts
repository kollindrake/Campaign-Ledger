// SVG is a document format, not just pixels. Before an uploaded SVG is
// rasterised it is cut down to what drawing needs: no DTDs or entities (XXE,
// "billion laughs"), no scripts or event handlers, no foreignObject, and no
// references outside the file (only #fragment links and data: images stay).
// The renderer behind Sharp (resvg) runs no scripts and fetches nothing from
// the network either; this is a second fence, not the only one.

import { ImageError } from './errors';

const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,/i;

export function sanitizeSvg(bytes: Buffer): Buffer {
	let text = bytes.toString('utf8');
	if (text.includes('�')) throw new ImageError('corrupt', 'This SVG file is not valid UTF-8 text.');
	if (/<!DOCTYPE[^>]*\[/i.test(text) || /<!ENTITY/i.test(text)) {
		throw new ImageError('unsafe', 'This SVG declares its own entities, which is not allowed. Export it again without a DOCTYPE.');
	}
	text = text
		.replace(/<!DOCTYPE[^>]*>/gi, '')
		.replace(/<\?xml-stylesheet[^>]*\?>/gi, '')
		.replace(/<(script|foreignObject|iframe|embed|object|audio|video)\b[^>]*\/>/gi, '')
		.replace(/<(script|foreignObject|iframe|embed|object|audio|video)\b[\s\S]*?<\/\1\s*>/gi, '')
		// event handler attributes
		.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
		// links: keep in-document fragments and inline raster data, drop the rest
		.replace(/\s+((?:xlink:)?href)\s*=\s*("([^"]*)"|'([^']*)')/gi, (all, _name, _q, dq, sq) => {
			const v = String(dq ?? sq ?? '').trim();
			return v.startsWith('#') || DATA_IMAGE.test(v) ? all : '';
		})
		// CSS: no @import, and url() only for #fragments
		.replace(/@import[^;]*;?/gi, '')
		.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (all, _q, v) => (String(v).trim().startsWith('#') ? all : 'none'));
	if (/<(script|foreignObject|iframe|embed|object)\b/i.test(text)) throw new ImageError('unsafe', 'This SVG contains scripts or embedded content that could not be removed safely.');
	if (!/<svg[\s>]/i.test(text)) throw new ImageError('corrupt', 'This SVG file has no <svg> element.');
	return Buffer.from(text, 'utf8');
}
