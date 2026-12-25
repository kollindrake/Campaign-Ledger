import { error, fail } from '@sveltejs/kit';
import { canViewDirectory, may, mayAnywhere, visibleEntries } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import {
	createDirectory,
	deleteDirectory,
	DIR_CHILD_MAX,
	DIR_NAME_MAX,
	directoriesOf,
	directoryTreeOf,
	movedNote,
	moveDirectory,
	readDirectoryForm,
	setArchived,
	updateDirectory
} from '#lib/server/directories';
import type { DirNode } from '#lib/server/directories';
import type { Directory } from '#lib/types';

/** A directory as the manager draws it: its entries only as a count (a 10,000-entry ledger would otherwise send every page). */
export type ManagerNode = Omit<DirNode, 'pages' | 'children'> & { pageCount: number; children: ManagerNode[]; /** Manage Directories here */ manage: boolean };

// Campaign Settings → Directory Manager: the knowledge base's directory
// hierarchy. Up to six directories at the top and six inside each directory,
// ordered by hand; entries inside are always A to Z. Every limit and loop
// check lives in #lib/server/directories, so the form actions here can't be
// used to get around them.
//
// Open to Manage Directories (in any directory) and Manage Roles (which sets
// directory permissions). It shows the directories the viewer can open, and
// each change needs Manage Directories in the directory it touches.

function managerContext(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (!mayAnywhere(viewer, ctx.campaign, 'manage_directories') && !may(viewer, ctx.campaign, 'manage_roles')) error(404, 'Not found');
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = managerContext(params.campaign, locals.viewer);
	const pages = visibleEntries(data, viewer, campaign);
	const dirs = directoriesOf(data, campaign.worldId).filter((d) => canViewDirectory(viewer, campaign, d.id));
	const { tree, loose } = directoryTreeOf(data, campaign.worldId, pages, { open: new Set(dirs.map((d) => d.id)), includeArchived: true });
	const toManager = ({ pages, children, ...n }: DirNode): ManagerNode => ({ ...n, pageCount: pages.length, manage: may(viewer, campaign, 'manage_directories', n.id), children: children.map(toManager) });
	return {
		tree: tree.map(toManager),
		unfiled: loose.length,
		limit: DIR_CHILD_MAX,
		nameMax: DIR_NAME_MAX,
		archivedCount: dirs.filter((d) => d.archivedAt).length,
		can: { top: may(viewer, campaign, 'manage_directories'), hidden: mayAnywhere(viewer, campaign, 'view_hidden'), roles: may(viewer, campaign, 'manage_roles') }
	};
};

type Ev = { params: { campaign: string }; locals: App.Locals; request: Request };
type Ctx = ReturnType<typeof managerContext>;
/** A directory this viewer may change, or undefined (missing, hidden and not theirs to manage look the same). */
const own = ({ data, campaign, viewer }: Ctx, id: string): Directory | undefined =>
	data.directories.find((d) => d.id === id && d.worldId === campaign.worldId && canViewDirectory(viewer, campaign, d.id) && may(viewer, campaign, 'manage_directories', d.id));
/** May this viewer put a directory inside `parentId` (null: at the top)? */
const canPlace = (ctx: Ctx, parentId: string | null) => (parentId ? !!own(ctx, parentId) : may(ctx.viewer, ctx.campaign, 'manage_directories'));
const NOT_THERE = 'You can’t manage directories there.';

export const actions = {
	create: async ({ params, locals, request }: Ev) => {
		const ctx = managerContext(params.campaign, locals.viewer);
		const { data, campaign, viewer } = ctx;
		const form = await request.formData();
		const input = readDirectoryForm(form);
		if ('error' in input) return fail(400, { error: input.error });
		const parentId = String(form.get('parentId') ?? '') || null;
		if (!canPlace(ctx, parentId)) return fail(403, { error: NOT_THERE });
		const isPrivate = form.get('private') === 'on';
		if (isPrivate && !may(viewer, campaign, 'view_hidden', parentId)) return fail(403, { error: 'You need View GM-only Content to make a private directory.' });
		const r = createDirectory(data, campaign.worldId, viewer.id, parentId, input, { private: isPrivate });
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Created “${r.name}”.`, created: r.id };
	},

	rename: async ({ params, locals, request }: Ev) => {
		const ctx = managerContext(params.campaign, locals.viewer);
		const { data, campaign, viewer } = ctx;
		const form = await request.formData();
		const dir = own(ctx, String(form.get('id') ?? ''));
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
			sort: dir.sort,
			showIndex: dir.showIndex
		});
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Renamed to “${r.name}”.` };
	},

	/** Drag and drop, and the move buttons: a new parent (or the top), placed before `beforeId` or last. */
	move: async ({ params, locals, request }: Ev) => {
		const ctx = managerContext(params.campaign, locals.viewer);
		const { data, campaign, viewer } = ctx;
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!own(ctx, id)) return fail(404, { error: 'That directory no longer exists.' });
		const parentId = String(form.get('parentId') ?? '') || null;
		const beforeId = String(form.get('beforeId') ?? '') || null;
		const dir = own(ctx, id)!;
		if (!canPlace(ctx, parentId)) return fail(403, { error: NOT_THERE });
		const before = { parentId: dir.parentId, synced: dir.permissions?.synced !== false };
		const r = moveDirectory(data, id, viewer, parentId, beforeId);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: `Moved “${r.name}”.${movedNote(before, r)}` };
	},

	archive: async ({ params, locals, request }: Ev) => {
		const ctx = managerContext(params.campaign, locals.viewer);
		const { data, campaign, viewer } = ctx;
		const form = await request.formData();
		const dir = own(ctx, String(form.get('id') ?? ''));
		if (!dir) return fail(404, { error: 'That directory no longer exists.' });
		const restore = form.get('restore') === 'true';
		const r = setArchived(dir.id, viewer.id, !restore, data);
		if (typeof r === 'object') return fail(400, { error: r.error });
		return { saved: restore ? `Restored “${dir.name}”.` : `Archived “${dir.name}”. Only members with View GM-only Content still see it and what is inside.` };
	},

	delete: async ({ params, locals, request }: Ev) => {
		const ctx = managerContext(params.campaign, locals.viewer);
		const { data } = ctx;
		const dir = own(ctx, String((await request.formData()).get('id') ?? ''));
		if (!dir) return fail(404, { error: 'That directory no longer exists.' });
		const r = deleteDirectory(data, dir.id);
		if (r !== true) return fail(400, { error: r.error });
		return { saved: `Deleted “${dir.name}”.` };
	}
};
