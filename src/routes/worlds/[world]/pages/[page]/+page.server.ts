import { error, redirect } from '@sveltejs/kit';
import { pageBySlug } from '#lib/server/pages';
import { canViewInWorld, worldContext } from '#lib/server/worlds';
import { pageView, worldCtx } from '#lib/server/world-views';

// A page by its world address. Addresses don't include the directory, so
// moving a page never changes them; a renamed address redirects (308) to the
// current one. A page id works as an address too.
export const load = ({ params, locals }) => {
	const { data, world, role, viewer } = worldContext(params.world, locals.viewer);
	const found = pageBySlug(data, world.id, params.page) ?? (() => {
		const byId = data.entries.find((e) => e.id === params.page && e.worldId === world.id);
		return byId ? { page: byId, redirected: true } : null;
	})();
	if (!found || !canViewInWorld(data, viewer, world, found.page, role)) error(404, 'Not found');
	if (found.redirected) redirect(308, `/worlds/${world.slug}/pages/${found.page.slug}`);
	return { page: pageView(worldCtx(data, viewer, world, role), found.page) };
};
