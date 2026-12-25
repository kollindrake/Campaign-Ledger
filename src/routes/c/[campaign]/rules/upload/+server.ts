import { error, json } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canManageRulebooks, CHUNK_BYTES, receiveChunk } from '#lib/server/rulebooks';

// One piece of a rulebook PDF (see #lib/server/rulebooks). The body is the raw
// bytes; the headers say which upload it belongs to, where it starts and how
// big the whole file is. Uploading needs Manage Rules Library; anyone else gets the
// same 404 as a page that doesn't exist. A raw (non-form) body with custom
// headers can't be sent cross-site without a CORS preflight, which this
// route never answers.
export const POST = async ({ params, locals, request }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canManageRulebooks(viewer, campaign)) error(404, 'Not found');
	if (request.headers.get('content-type') !== 'application/octet-stream') error(415, 'Send the PDF as application/octet-stream.');
	const declared = Number(request.headers.get('content-length') ?? NaN);
	if (Number.isFinite(declared) && declared > CHUNK_BYTES) error(413, 'Upload piece too large.');
	const bytes = Buffer.from(await request.arrayBuffer());
	const r = await receiveChunk(campaign.id, {
		uploadId: request.headers.get('x-upload-id') ?? '',
		offset: Number(request.headers.get('x-upload-offset')),
		total: Number(request.headers.get('x-upload-total')),
		bytes
	});
	if (r.status === 'error') return json({ error: r.error }, { status: r.code });
	return json(r);
};
