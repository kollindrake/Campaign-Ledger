import { error, redirect } from '@sveltejs/kit';
import { pageBySlug } from '#lib/server/pages';
import { canViewInWorld, campaignFor, worldContext } from '#lib/server/worlds';
import { entryKey } from '#lib/entry-url';

// Timelines are pages of kind "timeline". Members of a campaign that can
// open it get the full timeline view there; everyone else gets the page.
export const GET = ({ params, locals }) => {
	const { data, world, role, viewer } = worldContext(params.world, locals.viewer);
	const found = pageBySlug(data, world.id, params.timeline);
	if (!found || found.page.kind !== 'timeline' || !canViewInWorld(data, viewer, world, found.page, role)) error(404, 'Not found');
	const c = campaignFor(data, viewer, found.page);
	if (c && c.members.some((m) => m.userId === viewer.id)) redirect(307, `/c/${c.slug}/e/${entryKey(found.page)}`);
	redirect(307, `/worlds/${world.slug}/pages/${found.page.slug}`);
};
