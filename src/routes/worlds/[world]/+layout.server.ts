import { worldContext } from '#lib/server/worlds';

// Every /worlds/:world page: members of the world only; anyone else gets 404.
export const load = ({ params, locals }) => {
	const { data, world, gm, viewer } = worldContext(params.world, locals.viewer);
	return {
		world: { id: world.id, slug: world.slug, name: world.name, summary: world.summary },
		gm,
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({ id: u.id, name: u.name }))
	};
};
