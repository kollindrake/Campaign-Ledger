import { json } from '@sveltejs/kit';
import { mayAnywhere } from '#lib/server/access';
import { importGuard } from '#lib/server/imports/guard';
import { importContext } from '#lib/server/imports/context';

// Everything the import wizard checks records against: destinations and
// their fields, directories, existing records (for duplicates and
// references), calendars, players, relationship types and uploaded images.
export const GET = ({ params, locals }) => {
	const { data, campaign, viewer } = importGuard(params.campaign, locals.viewer);
	return json(importContext(data, viewer, campaign, mayAnywhere(viewer, campaign, 'manage_directories')), { headers: { 'cache-control': 'private, no-store' } });
};
