import { redirect } from '@sveltejs/kit';
import { campaignsFor } from '#lib/server/access';
import { db } from '#lib/server/store';
import { worldsFor } from '#lib/server/worlds';

// Open the exploration campaign first when the viewer belongs to it.
export const load = ({ locals }) => {
	const mine = campaignsFor(db(), locals.viewer);
	const first = mine.find((c) => c.slug === 'long-spring') ?? mine[0];
	if (first) redirect(307, `/c/${first.slug}`);
	// a world owner without a campaign yet
	if (worldsFor(db(), locals.viewer).length) redirect(307, '/worlds');
	return {};
};
