import fs from 'node:fs';
import { Readable } from 'node:stream';

/** One "bytes=a-b" range (the only kind PDF.js and media players ask for); null = the whole file. */
export function parseRange(h: string | null, size: number): [number, number] | null | 'invalid' {
	if (!h) return null;
	const m = /^bytes=(\d*)-(\d*)$/.exec(h.trim());
	if (!m || (m[1] === '' && m[2] === '')) return null;
	let start: number;
	let end: number;
	if (m[1] === '') {
		// suffix: the last N bytes
		start = Math.max(0, size - Number(m[2]));
		end = size - 1;
	} else {
		start = Number(m[1]);
		end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
	}
	if (start > end || start >= size) return 'invalid';
	return [start, end];
}

/** A stored file, streamed from disk, whole or the byte range the request asks for. */
export function fileResponse(request: Request, file: { path: string; type: string; size: number }, extra: Record<string, string>): Response {
	const headers: Record<string, string> = { 'content-type': file.type, 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', ...extra };
	const range = parseRange(request.headers.get('range'), file.size);
	if (range === 'invalid') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${file.size}` } });
	const [start, end] = range ?? [0, file.size - 1];
	const length = file.size ? end - start + 1 : 0;
	const body = length && request.method !== 'HEAD' ? (Readable.toWeb(fs.createReadStream(file.path, { start, end })) as ReadableStream) : null;
	return new Response(body, {
		status: range ? 206 : 200,
		headers: {
			...headers,
			'content-length': String(length),
			...(range ? { 'content-range': `bytes ${start}-${end}/${file.size}` } : {})
		}
	});
}
