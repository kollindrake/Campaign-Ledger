import { error, redirect } from '@sveltejs/kit';
import { worldContext } from '#lib/server/worlds';

// A campaign of the world. Until the world website has its own campaign page
// (Phase 6), members go to the campaign app; others get 404.
export const GET = ({ params, locals }) => {
	const { data, world, viewer } = worldContext(params.world, locals.viewer);
	const c = data.campaigns.find((x) => x.worldId === world.id && x.slug === params.campaign);
	if (!c || !c.members.some((m) => m.userId === viewer.id)) error(404, 'Not found');
	redirect(307, `/c/${c.slug}`);
};
