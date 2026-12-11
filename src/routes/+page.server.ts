import { redirect } from '@sveltejs/kit';
import { campaignsFor } from '#lib/server/access';
import { consumeLeftCampaignNotice } from '#lib/server/auth';
import { db } from '#lib/server/store';

// Open the exploration campaign first when the viewer belongs to it.
export const load = ({ locals, cookies }) => {
	if (!locals.viewer) redirect(303, '/login');
	const mine = campaignsFor(db(), locals.viewer);
	const first = mine.find((c) => c.slug === 'long-spring') ?? mine[0];
	if (first) redirect(307, `/c/${first.slug}`);
	return {
		viewer: { name: locals.viewer.name, email: locals.viewer.email ?? locals.viewer.handle },
		leftCampaign: consumeLeftCampaignNotice(cookies)
	};
};
