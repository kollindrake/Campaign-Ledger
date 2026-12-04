import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { roleIn } from '#lib/server/access';
import { db } from '#lib/server/store';
import { redirect } from '@sveltejs/kit';

// One deployment is one campaign: the front door is that campaign.
export const load = ({ locals }) => {
	const data = db();
	const c = primaryCampaign(data);
	if (c && roleIn(c, locals.viewer)) redirect(307, campaignBase(data));
	return { name: c?.name ?? 'Campaign Ledger' };
};
