import { worldContext } from '#lib/server/worlds';
import { worldCtx, worldHome } from '#lib/server/world-views';

export const load = ({ params, locals }) => {
	const { data, world, role, viewer } = worldContext(params.world, locals.viewer);
	return { home: worldHome(worldCtx(data, viewer, world, role)) };
};
