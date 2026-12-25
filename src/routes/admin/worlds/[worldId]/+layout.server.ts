import { campaignBase } from '#lib/server/instance';
import { worldAdminContext } from '#lib/server/worlds';

// /admin/worlds/:id is for staff who manage directories or templates only; everyone else gets 404.
export const load = ({ params, locals }) => {
	const { data, world, role, viewer } = worldAdminContext(params.worldId, locals.viewer);
	return {
		world: { id: world.id, slug: world.slug, name: world.name, summary: world.summary },
		role,
		home: campaignBase(data),
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({ id: u.id, name: u.name }))
	};
};
