import { templatesOf } from '#lib/server/templates';
import { fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { createDirectory, directoriesOf, directoryOptions, directoryPath, directoryTreeOf, moveDirectory, readDirectoryForm, setArchived } from '#lib/server/directories';
import { createWorldPage, readWorldPageForm, updatePagePlacement, WORLD_CREATABLE } from '#lib/server/pages';
import { campaignsOfWorld, readWorldForm, updateWorld, worldAdminContext } from '#lib/server/worlds';
import type { Directory } from '#lib/types';

// The world explorer: every directory and page of the world, for its GMs.

export const load = ({ params, locals, url }) => {
	const { data, world, viewer } = worldAdminContext(params.worldId, locals.viewer);
	const pages = data.entries.filter((e) => e.worldId === world.id && !e.deletedAt);
	const showArchived = url.searchParams.get('archived') === '1';
	const { tree, loose } = directoryTreeOf(data, world.id, pages, { gm: true, includeArchived: showArchived });
	const parent = url.searchParams.get('parent');
	return {
		tree,
		loose,
		showArchived,
		archivedCount: directoriesOf(data, world.id).filter((d) => d.archivedAt).length,
		directories: directoryOptions(data, world.id),
		campaigns: campaignsOfWorld(data, world.id).map((c) => ({ id: c.id, slug: c.slug, name: c.name, member: c.members.some((m) => m.userId === viewer.id) })),
		kinds: WORLD_CREATABLE.map((k) => ({ value: k, label: KINDS[k].singular })),
		allKinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular })),
		newParent: parent && data.directories.some((d) => d.id === parent && d.worldId === world.id) ? parent : null,
		pageCount: pages.length,
		templates: templatesOf(data, world.id).map((t) => ({ id: t.id, name: t.name, kind: t.kind }))
	};
};

type Ev = { params: { worldId: string }; locals: App.Locals; request: Request };
const ctx = (e: Ev) => worldAdminContext(e.params.worldId, e.locals.viewer);
const own = (dirs: Directory[], worldId: string, id: string) => dirs.find((d) => d.id === id && d.worldId === worldId);

export const actions = {
	world: async (e: Ev) => {
		const { world } = ctx(e);
		const input = readWorldForm(await e.request.formData());
		if ('error' in input) return fail(400, { worldError: input.error });
		const r = updateWorld(world.id, input);
		if ('error' in r) return fail(400, { worldError: r.error });
		return { worldSaved: true };
	},

	newDirectory: async (e: Ev) => {
		const { data, world, viewer } = ctx(e);
		const form = await e.request.formData();
		const input = readDirectoryForm(form);
		if ('error' in input) return fail(400, { dirError: input.error });
		const parentId = String(form.get('parentId') ?? '') || null;
		const r = createDirectory(data, world.id, viewer.id, parentId, input);
		if ('error' in r) return fail(400, { dirError: r.error });
		return { dirCreated: r.name };
	},

	moveDirectory: async (e: Ev) => {
		const { data, world, viewer } = ctx(e);
		const form = await e.request.formData();
		const id = String(form.get('id') ?? '');
		if (!own(data.directories, world.id, id)) return fail(404, { moveError: 'That directory no longer exists.' });
		const parentId = String(form.get('parentId') ?? '') || null;
		const r = moveDirectory(data, id, viewer.id, parentId, String(form.get('beforeId') ?? '') || null);
		if ('error' in r) return fail(400, { moveError: r.error });
		return { moved: r.name };
	},

	movePage: async (e: Ev) => {
		const { data, world, viewer } = ctx(e);
		const form = await e.request.formData();
		const id = String(form.get('id') ?? '');
		const page = data.entries.find((x) => x.id === id && x.worldId === world.id && !x.deletedAt);
		if (!page) return fail(404, { moveError: 'That page no longer exists.' });
		const r = updatePagePlacement(data, viewer.id, id, { directoryId: String(form.get('directoryId') ?? '') || null });
		if ('error' in r) return fail(400, { moveError: r.error });
		const dir = r.directoryId ? directoryPath(data, r.directoryId).at(-1)?.name : null;
		return { moved: `${r.name} → ${dir ?? 'Not in a directory'}` };
	},

	archive: async (e: Ev) => {
		const { data, world, viewer } = ctx(e);
		const form = await e.request.formData();
		const id = String(form.get('id') ?? '');
		if (!own(data.directories, world.id, id)) return fail(404, { moveError: 'That directory no longer exists.' });
		setArchived(id, viewer.id, form.get('restore') !== 'true');
		return { archived: id };
	},

	newPage: async (e: Ev) => {
		const { data, world, viewer } = ctx(e);
		const input = readWorldPageForm(data, world, await e.request.formData());
		if ('error' in input) return fail(400, { pageError: input.error });
		const page = createWorldPage(data, world, viewer.id, input);
		redirect(303, `/admin/worlds/${world.id}/pages/${page.id}?created=1`);
	}
};
