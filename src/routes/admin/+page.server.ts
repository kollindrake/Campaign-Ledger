import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { campaignsOfWorld, createWorld, isWorldGm, readWorldForm, realWorldRole } from '#lib/server/worlds';

// World administration: the worlds this viewer runs, and a new world.
// Until accounts exist (Phase 4) anyone signed in may create a world; they
// become its owner and nobody else can see it.
export const load = ({ locals }) => {
	const data = db();
	const viewer = locals.viewer;
	return {
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({ id: u.id, name: u.name })),
		worlds: data.worlds
			.filter((w) => isWorldGm(realWorldRole(data, w, viewer)))
			.map((w) => ({ id: w.id, slug: w.slug, name: w.name, summary: w.summary, archived: !!w.archivedAt, campaigns: campaignsOfWorld(data, w.id).length, pages: data.entries.filter((e) => e.worldId === w.id && !e.deletedAt).length }))
	};
};

export const actions = {
	create: async ({ request, locals }) => {
		const input = readWorldForm(await request.formData());
		if ('error' in input) return fail(400, { error: input.error });
		const w = createWorld(locals.viewer, input);
		if ('error' in w) return fail(400, { error: w.error });
		redirect(303, `/admin/worlds/${w.id}`);
	}
};
