import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS, MARKER_ICONS } from '#lib/nav';
import { toMarkdown } from '#lib/richtext';
import {
	childDirectories,
	deleteDirectory,
	DIRECTORY_SORTS,
	directoryOptions,
	directoryPath,
	moveDirectory,
	readDirectoryForm,
	reorderDirectories,
	reorderPages,
	saveLanding,
	setArchived,
	sortPages,
	subtreeIds,
	updateDirectory
} from '#lib/server/directories';
import { templatesOf } from '#lib/server/templates';
import { worldAdminContext } from '#lib/server/worlds';

const DIRECTORY_ICONS = [...new Set(['book', 'globe', 'user', 'pin', 'flag', 'scroll', 'calendar', 'clock', 'timeline', 'dice', ...MARKER_ICONS])];

// One directory's settings, landing page text and order.
function context(params: { worldId: string; dirId: string }, viewer: App.Locals['viewer']) {
	const c = worldAdminContext(params.worldId, viewer);
	const dir = c.data.directories.find((d) => d.id === params.dirId && d.worldId === c.world.id);
	if (!dir) error(404, 'Not found');
	return { ...c, dir };
}

export const load = ({ params, locals }) => {
	const { data, world, dir } = context(params, locals.viewer);
	const pages = sortPages(dir, data.entries.filter((e) => e.directoryId === dir.id && !e.deletedAt));
	return {
		dir: {
			id: dir.id,
			name: dir.name,
			slug: dir.slug,
			icon: dir.icon,
			color: dir.color,
			description: dir.description,
			defaultKind: dir.defaultKind,
			defaultTemplateId: dir.defaultTemplateId ?? null,
			visibility: dir.visibility,
			sort: dir.sort,
			showIndex: dir.showIndex,
			archived: !!dir.archivedAt,
			parentId: dir.parentId,
			landing: toMarkdown(dir.landing)
		},
		path: directoryPath(data, dir.parentId).map((d) => ({ id: d.id, name: d.name })),
		parents: directoryOptions(data, world.id, subtreeIds(data, dir.id)),
		subdirectories: childDirectories(data, world.id, dir.id, true).map((d) => ({ id: d.id, name: d.name, archived: !!d.archivedAt })),
		pages: pages.map((e) => ({ id: e.id, name: e.name, kind: e.kind })),
		empty: !pages.length && !data.directories.some((d) => d.parentId === dir.id),
		mentionable: data.entries.filter((e) => e.worldId === world.id && !e.deletedAt).map((e) => ({ id: e.id, name: e.name, kind: e.kind, gmOnly: e.visibility === 'gm' })),
		previewSlug: data.campaigns.find((c) => c.worldId === world.id)?.slug ?? '',
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular })),
		sorts: DIRECTORY_SORTS,
		icons: DIRECTORY_ICONS,
		templates: templatesOf(data, world.id).map((t) => ({ id: t.id, name: t.name, kind: KINDS[t.kind].singular }))
	};
};

type Ev = { params: { worldId: string; dirId: string }; locals: App.Locals; request: Request };

export const actions = {
	save: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer);
		const input = readDirectoryForm(await request.formData());
		if ('error' in input) return fail(400, { error: input.error });
		const r = updateDirectory(data, dir.id, viewer.id, input);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: 'Settings saved.' };
	},
	move: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer);
		const r = moveDirectory(data, dir.id, viewer.id, String((await request.formData()).get('parentId') ?? '') || null);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: 'Moved.' };
	},
	landing: async ({ params, locals, request }: Ev) => {
		const { data, world, dir, viewer } = context(params, locals.viewer);
		const r = saveLanding(dir.id, viewer.id, String((await request.formData()).get('landing') ?? ''), (id) => data.entries.some((e) => e.id === id && e.worldId === world.id), data.entries.filter((e) => e.worldId === world.id && !e.deletedAt).map((e) => ({ id: e.id, name: e.name, slug: e.slug })));
		if (r !== true) return fail(400, { error: r.error });
		return { saved: 'Landing page saved.' };
	},
	order: async ({ params, locals, request }: Ev) => {
		const { data, world, dir } = context(params, locals.viewer);
		const form = await request.formData();
		const ids = form.getAll('ids').map(String);
		const id = String(form.get('id') ?? '');
		const dirn = form.get('dir') === 'up' ? -1 : 1;
		// up/down buttons send the current order plus the item to move
		const i = ids.indexOf(id);
		if (i >= 0 && ids[i + dirn] !== undefined) [ids[i], ids[i + dirn]] = [ids[i + dirn], ids[i]];
		if (form.get('what') === 'pages') reorderPages(data, world.id, dir.id, ids);
		else reorderDirectories(data, world.id, dir.id, ids);
		return { saved: 'Order saved.' };
	},
	archive: async ({ params, locals, request }: Ev) => {
		const { dir, viewer } = context(params, locals.viewer);
		const archive = (await request.formData()).get('restore') !== 'true';
		setArchived(dir.id, viewer.id, archive);
		return { saved: archive ? 'Archived. Players no longer see it or anything inside it.' : 'Restored.' };
	},
	delete: async ({ params, locals }: Ev) => {
		const { data, world, dir } = context(params, locals.viewer);
		const r = deleteDirectory(data, dir.id);
		if (r !== true) return fail(400, { error: r.error });
		redirect(303, `/admin/worlds/${world.id}`);
	}
};
