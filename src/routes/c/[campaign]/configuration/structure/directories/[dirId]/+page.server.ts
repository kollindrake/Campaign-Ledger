import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { toMarkdown } from '#lib/richtext';
import { campaignContext } from '#lib/server/context';
import {
	childDirectories,
	deleteDirectory,
	DIR_CHILD_MAX,
	directoryPath,
	levelFull,
	moveDirectory,
	readDirectoryForm,
	saveLanding,
	setArchived,
	sortByName,
	subtreeIds,
	updateDirectory
} from '#lib/server/directories';
import { folderOptions } from '#lib/server/directory';
import { templatesOf } from '#lib/server/templates';
import { nameLookup, toNameLinks } from '#lib/wikilinks';

// Directory Manager → one directory: name, address, icon, colour,
// description, landing page, permissions (inherited by everything inside),
// default kind and template for new entries, where it sits, archive, delete.

function context(params: { campaign: string; dirId: string }, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(params.campaign, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	const dir = ctx.data.directories.find((d) => d.id === params.dirId && d.worldId === ctx.campaign.worldId);
	if (!dir) error(404, 'Not found');
	return { ...ctx, dir };
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, dir } = context(params, locals.viewer);
	const world = campaign.worldId;
	const entries = sortByName(data.entries.filter((e) => e.directoryId === dir.id && !e.deletedAt));
	const inside = subtreeIds(data, dir.id);
	const above = directoryPath(data, dir.parentId);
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
			showIndex: dir.showIndex,
			archived: !!dir.archivedAt,
			parentId: dir.parentId,
			landing: toNameLinks(toMarkdown(dir.landing), nameLookup(data.entries.filter((e) => e.worldId === world && !e.deletedAt).map((e) => ({ id: e.id, name: e.name, slug: e.slug }))))
		},
		path: above.map((d) => ({ id: d.id, name: d.name })),
		/** a GM-only or archived directory above makes this one GM only too */
		restrictedAbove: above.find((d) => d.visibility === 'gm' || d.archivedAt)?.name ?? null,
		parents: [
			{ id: '', path: 'World (top level)', full: dir.parentId !== null && !dir.archivedAt && !!levelFull(data, world, null, dir.id) },
			...folderOptions(data, viewer, campaign)
				.filter((o) => !inside.has(o.id))
				.map((o) => ({ id: o.id, path: o.path, full: o.id !== dir.parentId && !dir.archivedAt && !!levelFull(data, world, o.id, dir.id) }))
		],
		subdirectories: childDirectories(data, world, dir.id, true).map((d) => ({ id: d.id, name: d.name, archived: !!d.archivedAt })),
		entries: entries.map((e) => ({ id: e.id, slug: e.slug, name: e.name, kind: KINDS[e.kind].singular, gmOnly: e.visibility === 'gm' })),
		empty: !entries.length && !data.directories.some((d) => d.parentId === dir.id),
		mentionable: data.entries.filter((e) => e.worldId === world && !e.deletedAt).map((e) => ({ id: e.id, name: e.name, kind: e.kind, gmOnly: e.visibility === 'gm' })),
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular })),
		limit: DIR_CHILD_MAX,
		templates: templatesOf(data, world).map((t) => ({ id: t.id, name: t.name, kind: KINDS[t.kind].singular }))
	};
};

type Ev = { params: { campaign: string; dirId: string }; locals: App.Locals; request: Request };

export const actions = {
	save: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer);
		const form = await request.formData();
		// entries are always A to Z: the old per-directory sort stays as it was
		form.set('sort', dir.sort);
		const input = readDirectoryForm(form);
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
		const { data, campaign, dir, viewer } = context(params, locals.viewer);
		const world = campaign.worldId;
		const r = saveLanding(
			dir.id,
			viewer.id,
			String((await request.formData()).get('landing') ?? ''),
			(id) => data.entries.some((e) => e.id === id && e.worldId === world),
			data.entries.filter((e) => e.worldId === world && !e.deletedAt).map((e) => ({ id: e.id, name: e.name, slug: e.slug }))
		);
		if (r !== true) return fail(400, { error: r.error });
		return { saved: 'Landing page saved.' };
	},
	archive: async ({ params, locals, request }: Ev) => {
		const { data, dir, viewer } = context(params, locals.viewer);
		const archive = (await request.formData()).get('restore') !== 'true';
		const r = setArchived(dir.id, viewer.id, archive, data);
		if (typeof r === 'object') return fail(400, { error: r.error });
		return { saved: archive ? 'Archived. Players no longer see it or anything inside it.' : 'Restored.' };
	},
	delete: async ({ params, locals }: Ev) => {
		const { data, campaign, dir } = context(params, locals.viewer);
		const r = deleteDirectory(data, dir.id);
		if (r !== true) return fail(400, { error: r.error });
		redirect(303, `/c/${campaign.slug}/configuration/structure/directories`);
	}
};
