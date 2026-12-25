import { error } from '@sveltejs/kit';
import { canOpenRun } from '#lib/server/imports/access';
import { importGuard } from '#lib/server/imports/guard';
import { readRunFile } from '#lib/server/imports/files';

// The refined dataset and the error report of one import, as CSV downloads.
export const GET = ({ params, locals }) => {
	const { data, campaign, viewer } = importGuard(params.campaign, locals.viewer);
	const run = data.imports.find((r) => r.id === params.id && r.campaignId === campaign.id);
	if (!run || !canOpenRun(data, viewer, campaign, run) || (params.file !== 'refined' && params.file !== 'errors')) error(404, 'Not found');
	const text = readRunFile(run, params.file);
	if (text == null) error(404, 'This file is no longer available.');
	const base = run.fileName.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim().slice(0, 80) || 'import';
	const name = `${base} - ${params.file === 'refined' ? 'refined' : 'errors'}.csv`;
	return new Response(text, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${name.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
