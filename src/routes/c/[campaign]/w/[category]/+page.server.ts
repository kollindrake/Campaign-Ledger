import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { categoryEntries, categoryPath, directoryOf, directoryTree, visibleCategories } from '#lib/server/directory';
import { homeContext, pageOf } from '#lib/server/homepage';

// A category landing page: its description, subcategories and entries (paged).
// GM-only categories (and everything under them) are 404 for players.
const PAGE = 24;
export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const dir = directoryOf(campaign);
	const cat = dir.enabled ? visibleCategories(campaign, viewer, dir).find((c) => c.id === params.category) : undefined;
	if (!cat) error(404, 'Not found');
	const ctx = homeContext(data, viewer, campaign);
	const page = Math.max(0, Number(url.searchParams.get('page')) || 0);
	const entries = categoryEntries(cat, ctx.visible, ctx.byId);
	return {
		title: dir.title,
		category: { id: cat.id, name: cat.name, icon: cat.icon, description: cat.description, gmOnly: cat.visibility === 'gm' },
		path: categoryPath(dir, cat.id).map((c) => ({ id: c.id, name: c.name })),
		children: directoryTree(data, viewer, campaign, cat.id, ctx.visible),
		tree: directoryTree(data, viewer, campaign, null, ctx.visible),
		entries: pageOf(ctx, entries, page, PAGE),
		page
	};
};
