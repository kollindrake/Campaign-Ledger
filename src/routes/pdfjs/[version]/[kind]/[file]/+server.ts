import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { error } from '@sveltejs/kit';

// PDF.js support files the rules viewer asks for on demand: character maps
// (CJK text), the standard fonts (for PDFs that don't embed Helvetica, Times
// and friends) and the image decoders (JPEG 2000, JBIG2). They are served
// straight from the installed pdfjs-dist package, so they always match the
// library's version. Only those folders and plain file names are allowed.
const KINDS = new Set(['cmaps', 'standard_fonts', 'wasm', 'iccs']);
const NAME_RE = /^[A-Za-z0-9_.-]{1,80}$/;
const TYPES: Record<string, string> = {
	'.wasm': 'application/wasm',
	'.js': 'text/javascript',
	'.ttf': 'font/ttf'
};

let root: string | null = null;
function pdfjsRoot(): string {
	root ??= path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
	return root;
}

export const GET = ({ params }) => {
	if (!KINDS.has(params.kind) || !NAME_RE.test(params.file) || params.file.startsWith('.')) error(404, 'Not found');
	let bytes: Buffer;
	try {
		bytes = fs.readFileSync(path.join(pdfjsRoot(), params.kind, params.file));
	} catch {
		error(404, 'Not found');
	}
	return new Response(new Uint8Array(bytes), {
		headers: {
			'content-type': TYPES[path.extname(params.file)] ?? 'application/octet-stream',
			'content-length': String(bytes.length),
			'x-content-type-options': 'nosniff',
			// the URL carries the library version (see #lib/pdf/pdfjs), so a new version gets new URLs
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
