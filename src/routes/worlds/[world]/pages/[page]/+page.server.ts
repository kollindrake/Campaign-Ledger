import { redirect } from '@sveltejs/kit';
import { canView } from '#lib/server/access';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { pageBySlug } from '#lib/server/pages';
import { db } from '#lib/server/store';
import { entryKey } from '#lib/entry-url';

// Old world-website address of a page: the same entry in the campaign (the entry page checks access
// again). One this viewer can't read goes where an unknown address goes.
export const load = ({ params, locals }) => {
	const data = db();
	const c = primaryCampaign(data);
	const hit = c && pageBySlug(data, c.worldId, params.page);
	const found = !!hit && canView(locals.viewer, c!, hit.page);
	redirect(found ? 308 : 307, found ? `${campaignBase(data)}/e/${entryKey(hit.page)}` : `${campaignBase(data)}/w`);
};
