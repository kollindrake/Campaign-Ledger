import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { categoryEntries, directoryOf, directoryTree, visibleCategories } from '#lib/server/directory';
import { card, homeContext } from '#lib/server/homepage';

// The world encyclopedia: every category this viewer can see, and a search
// across the entries the directory lists (names, summaries, tags) and the
// category names themselves.
export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const dir = directoryOf(campaign);
	if (!dir.enabled) error(404, 'Not found');
	const ctx = homeContext(data, viewer, campaign);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	let results: { cards: ReturnType<typeof card>[]; categories: { id: string; name: string; description: string }[] } | null = null;
	if (q) {
		const needle = q.toLocaleLowerCase();
		const cats = visibleCategories(campaign, viewer, dir);
		const inDirectory = new Map<string, string>(); // entry id -> first category name
		for (const c of cats) for (const e of categoryEntries(c, ctx.visible, ctx.byId)) if (!inDirectory.has(e.id)) inDirectory.set(e.id, c.name);
		const hits = [...inDirectory.keys()]
			.map((id) => ctx.byId.get(id)!)
			.filter((e) => (e.name + ' ' + e.summary + ' ' + (e.tags ?? []).join(' ')).toLocaleLowerCase().includes(needle))
			.sort((a, b) => Number(!a.name.toLocaleLowerCase().includes(needle)) - Number(!b.name.toLocaleLowerCase().includes(needle)) || a.name.localeCompare(b.name))
			.slice(0, 60);
		results = {
			cards: hits.map((e) => card(ctx, e, inDirectory.get(e.id) ?? null)),
			categories: cats.filter((c) => (c.name + ' ' + c.description).toLocaleLowerCase().includes(needle)).map((c) => ({ id: c.id, name: c.name, description: c.description }))
		};
	}
	return { title: dir.title, nodes: directoryTree(data, viewer, campaign, null, ctx.visible), q, results };
};
