import { error } from '@sveltejs/kit';
import { campaignsFor, roleIn, visibleEntries } from '$lib/server/access';
import { db } from '$lib/server/store';
import { bookmarksFor, navFor } from '$lib/server/views';
import { timeAgo } from '$lib/time';

export const load = ({ params, locals, cookies }) => {
	const data = db();
	const viewer = locals.viewer;
	const campaign = data.campaigns.find((c) => c.slug === params.campaign);
	const role = campaign && roleIn(campaign, viewer);
	// Missing campaign and non-member look identical.
	if (!campaign || !role) error(404, 'Not found');

	const latest = visibleEntries(data, viewer, campaign).reduce((t, e) => (e.updatedAt > t ? e.updatedAt : t), '');

	return {
		role,
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({
			id: u.id,
			name: u.name,
			roles: data.campaigns.some((c) => roleIn(c, u) === 'gm') ? 'GM' : 'player'
		})),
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
		navCollapsed: cookies.get('ledger_nav') === 'collapsed'
	};
};
