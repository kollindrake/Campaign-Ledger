import { error, fail } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import {
	createDirectory,
	deleteDirectory,
	DIR_CHILD_MAX,
	DIR_NAME_MAX,
	directoriesOf,
	directoryTreeOf,
	moveDirectory,
	readDirectoryForm,
	setArchived,
	updateDirectory
} from '#lib/server/directories';
import type { DirNode } from '#lib/server/directories';
import type { Directory } from '#lib/types';

/** A directory as the manager draws it: its entries only as a count (a 10,000-entry ledger would otherwise send every page). */
export type ManagerNode = Omit<DirNode, 'pages' | 'children'> & { pageCount: number; children: ManagerNode[] };
const toManager = ({ pages, children, ...n }: DirNode): ManagerNode => ({ ...n, pageCount: pages.length, children: children.map(toManager) });

// Campaign Settings → Directory Manager (GMs only): the knowledge base's
// directory hierarchy. Up to six directories at the top and six inside each
// directory, ordered by hand; entries inside are always A to Z. Every limit
// and loop check lives in #lib/server/directories, so the form actions here
// can't be used to get around them.

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm') error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign } = gmOnly(params.campaign, locals.viewer);
	const pages = data.entries.filter((e) => e.worldId === campaign.worldId && !e.deletedAt);
	const { tree, loose } = directoryTreeOf(data, campaign.worldId, pages, { gm: true, includeArchived: true });
	return {
		tree: tree.map(toManager),
		unfiled: loose.length,
		limit: DIR_CHILD_MAX,
		nameMax: DIR_NAME_MAX,
		archivedCount: directoriesOf(data, campaign.worldId).filter((d) => d.archivedAt).length
	};
};

type Ev = { params: { campaign: string }; locals: App.Locals; request: Request };
const own = (dirs: Directory[], worldId: string, id: string) => dirs.find((d) => d.id === id && d.worldId === worldId);

export const actions = {
	create: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const input = readDirectoryForm(form);
		if ('error' in input) return fail(400, { error: input.error });
		const parentId = String(form.get('parentId') ?? '') || null;
		const r = createDirectory(data, campaign.worldId, viewer.id, parentId, input);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Created “${r.name}”.`, created: r.id };
	},

	rename: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const dir = own(data.directories, campaign.worldId, String(form.get('id') ?? ''));
		if (!dir) return fail(404, { error: 'That directory no longer exists.' });
		const name = String(form.get('name') ?? '').trim().replace(/\s+/g, ' ');
		if (!name) return fail(400, { error: 'Give the directory a name.' });
		if (name.length > DIR_NAME_MAX) return fail(400, { error: `Keep the name under ${DIR_NAME_MAX} characters.` });
		const r = updateDirectory(data, dir.id, viewer.id, {
			name,
			slug: null,
			icon: dir.icon,
			color: dir.color,
			description: dir.description,
			defaultKind: dir.defaultKind,
			visibility: dir.visibility,
			sort: dir.sort,
			showIndex: dir.showIndex
		});
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Renamed to “${r.name}”.` };
	},

	/** Drag and drop, and the move buttons: a new parent (or the top), placed before `beforeId` or last. */
	move: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!own(data.directories, campaign.worldId, id)) return fail(404, { error: 'That directory no longer exists.' });
		const parentId = String(form.get('parentId') ?? '') || null;
		const beforeId = String(form.get('beforeId') ?? '') || null;
		const r = moveDirectory(data, id, viewer.id, parentId, beforeId);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Moved “${r.name}”.` };
	},

	archive: async ({ params, locals, request }: Ev) => {
		const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const dir = own(data.directories, campaign.worldId, String(form.get('id') ?? ''));
		if (!dir) return fail(404, { error: 'That directory no longer exists.' });
		const restore = form.get('restore') === 'true';
		const r = setArchived(dir.id, viewer.id, !restore, data);
		if (typeof r === 'object') return fail(400, { error: r.error });
		return { saved: restore ? `Restored “${dir.name}”.` : `Archived “${dir.name}”. Players no longer see it or anything inside it.` };
	},

	delete: async ({ params, locals, request }: Ev) => {
		const { data, campaign } = gmOnly(params.campaign, locals.viewer);
		const dir = own(data.directories, campaign.worldId, String((await request.formData()).get('id') ?? ''));
		if (!dir) return fail(404, { error: 'That directory no longer exists.' });
		const r = deleteDirectory(data, dir.id);
		if (r !== true) return fail(400, { error: r.error });
		return { saved: `Deleted “${dir.name}”.` };
	}
};
