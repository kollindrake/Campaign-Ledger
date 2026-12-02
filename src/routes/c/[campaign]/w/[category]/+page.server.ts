import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { directoryPath } from '#lib/server/directories';
import { canSeeFolder, categoryEntries, categoryPath, directoryOf, directoryTree, findFolder, folderEntries, legacyCategory, worldTree } from '#lib/server/directory';
import { homeContext, pageOf } from '#lib/server/homepage';
import { renderDoc } from '#lib/server/views';

// A directory's landing page: its landing text, the directories inside it
// (in their hand order) and its entries, A to Z, paged. A directory a player
// may not open (GM only or archived, itself or above) is a 404 for them.
// An id of a legacy encyclopedia category still opens that category.
const PAGE = 24;
export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer, role } = campaignContext(params.campaign, locals.viewer);
	const ctx = homeContext(data, viewer, campaign);
	const page = Math.max(0, Number(url.searchParams.get('page')) || 0);
	const dir = findFolder(data, viewer, campaign, params.category);
	if (dir) {
		const entries = folderEntries(dir.id, ctx.visible);
		return {
			title: 'World',
			legacy: false,
			gm: role === 'gm',
			category: { id: dir.id, name: dir.name, icon: dir.icon, description: dir.description, gmOnly: dir.visibility === 'gm', archived: !!dir.archivedAt, color: dir.color },
			landing: renderDoc(data, viewer, campaign, dir.landing),
			showIndex: dir.showIndex,
			path: directoryPath(data, dir.id)
				.filter((d) => canSeeFolder(campaign, viewer, d))
				.map((d) => ({ id: d.id, name: d.name })),
			children: worldTree(data, viewer, campaign, dir.id, ctx.visible),
			tree: worldTree(data, viewer, campaign, null, ctx.visible),
			entries: pageOf(ctx, entries, page, PAGE),
			page
		};
	}
	const cat = legacyCategory(campaign, viewer, params.category);
	if (!cat) error(404, 'Not found');
	const legacy = directoryOf(campaign);
	return {
		title: legacy.title,
		legacy: true,
		gm: role === 'gm',
		category: { id: cat.id, name: cat.name, icon: cat.icon, description: cat.description, gmOnly: cat.visibility === 'gm', archived: false, color: null },
		landing: [],
		showIndex: true,
		path: categoryPath(legacy, cat.id).map((c) => ({ id: c.id, name: c.name })),
		children: directoryTree(data, viewer, campaign, cat.id, ctx.visible),
		tree: directoryTree(data, viewer, campaign, null, ctx.visible),
		entries: pageOf(ctx, categoryEntries(cat, ctx.visible, ctx.byId), page, PAGE),
		page
	};
};
