import { error, json } from '@sveltejs/kit';
import { mayAnywhere } from '#lib/server/access';
import { CHUNK_BYTES, readChunk } from '#lib/server/chunked-upload';
import { campaignContext } from '#lib/server/context';
import { maxMediaBytes, receiveMedia } from '#lib/server/media';

// Video and audio for entry text (see #lib/server/media). For anyone who can
// write entries somewhere; everyone else gets the same 404 as a page that
// doesn't exist. A raw (non-form) body with custom headers can't be sent
// cross-site without a CORS preflight, which this route never answers.
const author = (slug: string, viewer: App.Locals['viewer']) => {
	const ctx = campaignContext(slug, viewer);
	if (!mayAnywhere(ctx.viewer, ctx.campaign, 'edit_entries') && !mayAnywhere(ctx.viewer, ctx.campaign, 'create_entries')) error(404, 'Not found');
	return ctx;
};

/** The limits, asked for before an upload starts. */
export const GET = ({ params, locals }) => {
	author(params.campaign, locals.viewer);
	return json({ maxBytes: maxMediaBytes(), chunkBytes: CHUNK_BYTES }, { headers: { 'cache-control': 'no-store' } });
};

/** One piece of a file. */
export const POST = async ({ params, locals, request }) => {
	const { campaign } = author(params.campaign, locals.viewer);
	const chunk = await readChunk(request);
	if ('error' in chunk) error(chunk.code, chunk.error);
	const r = await receiveMedia(campaign.id, request.headers.get('x-media-kind') === 'audio' ? 'audio' : 'video', chunk);
	if (r.status === 'error') return json({ error: r.error }, { status: r.code });
	return json(r);
};
