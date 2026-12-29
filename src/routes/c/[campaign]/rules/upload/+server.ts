import { error, json } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { readChunk } from '#lib/server/chunked-upload';
import { canManageRulebooks, receiveChunk } from '#lib/server/rulebooks';

// One piece of a rulebook PDF (see #lib/server/rulebooks). The body is the raw
// bytes; the headers say which upload it belongs to, where it starts and how
// big the whole file is. Uploading needs Manage Rules Library; anyone else gets the
// same 404 as a page that doesn't exist. A raw (non-form) body with custom
// headers can't be sent cross-site without a CORS preflight, which this
// route never answers.
export const POST = async ({ params, locals, request }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canManageRulebooks(viewer, campaign)) error(404, 'Not found');
	const chunk = await readChunk(request);
	if ('error' in chunk) error(chunk.code, chunk.error);
	const r = await receiveChunk(campaign.id, chunk);
	if (r.status === 'error') return json({ error: r.error }, { status: r.code });
	return json(r);
};
