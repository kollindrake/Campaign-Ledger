import { error, fail } from '@sveltejs/kit';
import { canView, roleIn } from '#lib/server/access';
import { db, mutate } from '#lib/server/store';
import { entryDetail } from '#lib/server/views';
import { timeAgo } from '#lib/time';

function context(slug: string, viewerId: string) {
	const data = db();
	const campaign = data.campaigns.find((c) => c.slug === slug);
	const viewer = data.users.find((u) => u.id === viewerId)!;
	if (!campaign || !roleIn(campaign, viewer)) error(404, 'Not found');
	return { data, campaign, viewer };
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
	const detail = entryDetail(data, viewer, campaign, params.id);
	if (!detail) error(404, 'Not found');
	return { entry: { ...detail, updatedLabel: timeAgo(detail.updatedAt) } };
};

export const actions = {
	bookmark: async ({ params, locals }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = data.entries.find((e) => e.id === params.id);
		if (!entry || !canView(viewer, campaign, entry)) return fail(404);
		let bookmarked = false;
		mutate((d) => {
			const i = d.bookmarks.findIndex((b) => b.userId === viewer.id && b.entryId === entry.id);
			if (i >= 0) d.bookmarks.splice(i, 1);
			else {
				d.bookmarks.push({ userId: viewer.id, campaignId: campaign.id, entryId: entry.id, createdAt: new Date().toISOString() });
				bookmarked = true;
			}
		});
		return { bookmarked };
	}
};
