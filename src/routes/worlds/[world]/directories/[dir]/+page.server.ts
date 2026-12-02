import { error, redirect } from '@sveltejs/kit';
import { directoryRestricted } from '#lib/server/access';
import { directoryBySlug } from '#lib/server/directories';
import { worldContext } from '#lib/server/worlds';
import { directoryView, worldCtx } from '#lib/server/world-views';

// A directory's landing page: its own text, then its subdirectories and pages.
// An old address (before a rename) redirects to the current one.
export const load = ({ params, locals }) => {
	const { data, world, role, viewer, gm } = worldContext(params.world, locals.viewer);
	const found = directoryBySlug(data, world.id, params.dir);
	if (!found || (!gm && directoryRestricted(found.dir.id))) error(404, 'Not found');
	if (found.redirected) redirect(308, `/worlds/${world.slug}/directories/${found.dir.slug}`);
	return { dir: directoryView(worldCtx(data, viewer, world, role), found.dir.id) };
};
