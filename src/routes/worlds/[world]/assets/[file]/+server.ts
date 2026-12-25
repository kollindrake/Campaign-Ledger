import { error, redirect } from '@sveltejs/kit';
import { campaignsOfWorld, worldContext } from '#lib/server/worlds';
import { isMember } from '#lib/server/access';

// Old address of images in world pages: the campaign serves them, and checks
// there whether this member may load the file.
export const GET = ({ params, locals }) => {
	const { data, world, viewer } = worldContext(params.world, locals.viewer);
	const c = campaignsOfWorld(data, world.id).find((x) => isMember(x, viewer));
	if (!c) error(404, 'Not found');
	redirect(308, `/c/${c.slug}/theme-assets/${encodeURIComponent(params.file)}`);
};
