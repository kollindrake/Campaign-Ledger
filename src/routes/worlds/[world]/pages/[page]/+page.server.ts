import { redirect } from '@sveltejs/kit';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { pageBySlug } from '#lib/server/pages';
import { db } from '#lib/server/store';
import { entryKey } from '#lib/entry-url';

// Old world-website address of a page: the same entry in the campaign (the entry page checks access).
export const load = ({ params }) => {
	const data = db();
	const c = primaryCampaign(data);
	const hit = c && pageBySlug(data, c.worldId, params.page);
	redirect(308, hit ? `${campaignBase(data)}/e/${entryKey(hit.page)}` : `${campaignBase(data)}/w`);
};
