import { error, redirect } from '@sveltejs/kit';
import { campaignsFor } from '#lib/server/access';
import { leaveCampaign, setLeftCampaignNotice } from '#lib/server/auth';
import { campaignContext } from '#lib/server/context';
import { db } from '#lib/server/store';

export const POST = async ({ params, locals, cookies }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const res = leaveCampaign(campaign.id, viewer.id);
	if (!res.ok) {
		error(400, res.message);
	}

	setLeftCampaignNotice(cookies, res.campaignName);

	const remaining = campaignsFor(db(), viewer);
	const next = remaining.find((c) => c.slug === 'long-spring') ?? remaining[0];
	redirect(303, next ? `/c/${next.slug}` : '/');
};
