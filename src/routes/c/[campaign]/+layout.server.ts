import { error, redirect } from '@sveltejs/kit';
import { campaignsFor, roleIn, visibleEntries } from '#lib/server/access';
import {
	consumeJoinedCampaignNotice,
	consumeLeftCampaignNotice,
	consumeSteppedDownNotice
} from '#lib/server/auth';
import { db } from '#lib/server/store';
import { bookmarksFor, navFor } from '#lib/server/views';
import { timeAgo } from '#lib/time';

export const load = ({ params, locals, cookies }) => {
	const viewer = locals.viewer;
	if (!viewer) redirect(303, '/login');
	const data = db();
	const campaign = data.campaigns.find((c) => c.slug === params.campaign);
	const role = campaign && roleIn(campaign, viewer);
	// Missing campaign and non-member look identical.
	if (!campaign || !role) error(404, 'Not found');

	const latest = visibleEntries(data, viewer, campaign).reduce((t, e) => (e.updatedAt > t ? e.updatedAt : t), '');
	const gmCount = campaign.members.filter((m) => m.role === 'gm').length;
	const canLeave = role === 'player' || gmCount > 1;

	return {
		role,
		canLeave,
		viewer: { id: viewer.id, name: viewer.name, email: viewer.email ?? viewer.handle },
		campaign: {
			id: campaign.id,
			slug: campaign.slug,
			name: campaign.name,
			tagline: campaign.tagline,
			accent: campaign.accent,
			cover: campaign.cover,
			layout: campaign.layout,
			updatedLabel: latest ? timeAgo(latest) : 'never'
		},
		campaigns: campaignsFor(data, viewer).map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, cover: c.cover, layout: c.layout })),
		nav: navFor(data, viewer, campaign),
		bookmarks: bookmarksFor(data, viewer, campaign),
		navCollapsed: cookies.get('ledger_nav') === 'collapsed',
		leftCampaign: consumeLeftCampaignNotice(cookies),
		joinedCampaign: consumeJoinedCampaignNotice(cookies),
		steppedDownCampaign: consumeSteppedDownNotice(cookies)
	};
};
