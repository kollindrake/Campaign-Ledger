import { redirect } from '@sveltejs/kit';
import { findFolder } from '#lib/server/directory';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { db } from '#lib/server/store';

// Old world-website address of a directory: the same directory in the campaign's World.
// One this viewer can't open goes where an unknown address goes.
export const load = ({ params, locals }) => {
	const data = db();
	const c = primaryCampaign(data);
	const dir = c && findFolder(data, locals.viewer, c, params.dir);
	redirect(dir ? 308 : 307, `${campaignBase(data)}/w${dir ? `/${dir.id}` : ''}`);
};
