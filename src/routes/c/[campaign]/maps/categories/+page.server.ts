import { fail } from '@sveltejs/kit';
import { manageContext } from '#lib/server/maps/context';
import { deleteCategory, moveCategory, readCategoryForm, saveCategory } from '#lib/server/maps/maps';
import { categoryViews } from '#lib/server/maps/views';

export const load = ({ params, locals }) => {
	const { data, campaign } = manageContext(params.campaign, locals.viewer);
	const counts = new Map<string, number>();
	for (const m of data.mapMarkers ?? []) if (m.categoryId && m.worldId === campaign.worldId) counts.set(m.categoryId, (counts.get(m.categoryId) ?? 0) + 1);
	return { categories: categoryViews(data, campaign).map((c) => ({ ...c, used: counts.get(c.id) ?? 0 })) };
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		const f = await request.formData();
		const input = readCategoryForm(f);
		if ('error' in input) return fail(400, { error: input.error });
		const id = typeof f.get('id') === 'string' && f.get('id') ? String(f.get('id')) : null;
		if (!saveCategory(campaign, id, input)) return fail(404, { error: 'That category no longer exists.' });
		return { done: id ? 'Category saved.' : 'Category added.' };
	},
	delete: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		if (!deleteCategory(campaign, String((await request.formData()).get('id') ?? ''))) return fail(404, { error: 'That category no longer exists.' });
		return { done: 'Category deleted. Its markers are now uncategorised.' };
	},
	move: async ({ params, locals, request }) => {
		const { campaign } = manageContext(params.campaign, locals.viewer);
		const f = await request.formData();
		moveCategory(campaign, String(f.get('id') ?? ''), f.get('dir') === 'up' ? -1 : 1);
		return {};
	}
};
