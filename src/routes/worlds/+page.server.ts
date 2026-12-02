import { db } from '#lib/server/store';
import { campaignsOfWorld, isWorldGm, realWorldRole, worldsFor } from '#lib/server/worlds';

// Every world the viewer belongs to (directly or through one of its campaigns).
export const load = ({ locals }) => {
	const data = db();
	const viewer = locals.viewer;
	return {
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({ id: u.id, name: u.name })),
		worlds: worldsFor(data, viewer).map((w) => {
			const role = realWorldRole(data, w, viewer)!;
			return {
				id: w.id,
				slug: w.slug,
				name: w.name,
				summary: w.summary,
				role,
				canAdmin: isWorldGm(role),
				campaigns: campaignsOfWorld(data, w.id).map((c) => ({ slug: c.slug, name: c.name, member: c.members.some((m) => m.userId === viewer.id) }))
			};
		})
	};
};
