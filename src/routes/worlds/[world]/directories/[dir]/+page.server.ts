import { redirect } from '@sveltejs/kit';
import { directoryBySlug } from '#lib/server/directories';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { db } from '#lib/server/store';

// Old world-website address of a directory: the same directory in the campaign's World.
export const load = ({ params }) => {
	const data = db();
	const c = primaryCampaign(data);
	const hit = c && directoryBySlug(data, c.worldId, params.dir);
	redirect(308, `${campaignBase(data)}/w${hit ? `/${hit.dir.id}` : ''}`);
};
