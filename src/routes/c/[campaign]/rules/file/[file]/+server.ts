import fs from 'node:fs';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canViewRulebookFile, parseRange, rulebookFilePath } from '#lib/server/rulebooks';

// Rulebook PDFs and their cover pictures. Served only when a rulebook the
// viewer can see uses the file; missing, hidden and unknown files all look the
// same. PDFs answer byte-range requests, so the viewer shows the first pages
// of a large rulebook before the whole file has arrived.
export const GET = ({ params, locals, request }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canViewRulebookFile(viewer, campaign, params.file)) error(404, 'Not found');
	const file = rulebookFilePath(campaign.id, params.file);
	if (!file) error(404, 'Not found');

	const headers: Record<string, string> = {
		'content-type': file.type,
		'x-content-type-options': 'nosniff',
		'content-security-policy': "default-src 'none'; sandbox",
		'accept-ranges': 'bytes',
		// names are content hashes, so a file never changes; private because access depends on the viewer
		'cache-control': 'private, max-age=31536000, immutable'
	};
	if (file.type === 'application/pdf') headers['content-disposition'] = 'inline';

	const range = parseRange(request.headers.get('range'), file.size);
	if (range === 'invalid') {
		return new Response(null, {
			status: 416,
			headers: { ...headers, 'content-range': `bytes */${file.size}` }
		});
	}
	const [start, end] = range ?? [0, file.size - 1];
	const length = file.size ? end - start + 1 : 0;
	const body = length ? (Readable.toWeb(fs.createReadStream(file.path, { start, end })) as ReadableStream) : null;
	return new Response(body, {
		status: range ? 206 : 200,
		headers: {
			...headers,
			'content-length': String(length),
			...(range ? { 'content-range': `bytes ${start}-${end}/${file.size}` } : {})
		}
	});
};
