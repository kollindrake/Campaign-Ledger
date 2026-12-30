import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { fileResponse } from '#lib/server/file-response';
import { canViewRulebookFile, rulebookFilePath } from '#lib/server/rulebooks';

// Rulebook PDFs and their cover pictures. Served only when a rulebook the
// viewer can see uses the file; missing, hidden and unknown files all look the
// same. PDFs answer byte-range requests, so the viewer shows the first pages
// of a large rulebook before the whole file has arrived.
export const GET = ({ params, locals, request }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!canViewRulebookFile(viewer, campaign, params.file)) error(404, 'Not found');
	const file = rulebookFilePath(campaign.id, params.file);
	if (!file) error(404, 'Not found');

	return fileResponse(request, file, {
		'content-security-policy': "default-src 'none'; sandbox",
		// names are content hashes, so a file never changes; private because access depends on the viewer
		'cache-control': 'private, max-age=31536000, immutable',
		...(file.type === 'application/pdf' ? { 'content-disposition': 'inline' } : {})
	});
};
