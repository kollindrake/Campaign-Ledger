import { mayAnywhere } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { canSeeFolder, folderEntries, OWN_GROUP_KINDS, worldTree } from '#lib/server/directory';
import { card, homeContext, pageOf } from '#lib/server/homepage';

// The World: the top-level directories from Directory Manager, the entries
// that sit unfiled at the World root (A to Z, paged like a directory's
// entries), and a search across entry names, summaries and tags and the
// directory names.
const PAGE = 24;
export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const ctx = homeContext(data, viewer, campaign);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	let results: { cards: ReturnType<typeof card>[]; categories: { id: string; name: string; description: string }[] } | null = null;
	if (q) {
		const needle = q.toLocaleLowerCase();
		const hits = ctx.visible
			.filter((e) => !OWN_GROUP_KINDS.includes(e.kind) || e.directoryId)
			.filter((e) => (e.name + ' ' + e.summary + ' ' + (e.tags ?? []).join(' ')).toLocaleLowerCase().includes(needle))
			.sort((a, b) => Number(!a.name.toLocaleLowerCase().includes(needle)) - Number(!b.name.toLocaleLowerCase().includes(needle)) || a.name.localeCompare(b.name))
			.slice(0, 60);
		results = {
			cards: hits.map((e) => card(ctx, e, null)),
			categories: data.directories
				.filter((d) => d.worldId === campaign.worldId && !d.archivedAt && canSeeFolder(campaign, viewer, d))
				.filter((d) => (d.name + ' ' + d.description).toLocaleLowerCase().includes(needle))
				.map((d) => ({ id: d.id, name: d.name, description: d.description }))
		};
	}
	const unfiled = folderEntries(null, ctx.visible).filter((e) => !OWN_GROUP_KINDS.includes(e.kind));
	const page = Math.max(0, Number(url.searchParams.get('page')) || 0);
	return {
		title: 'World',
		nodes: worldTree(data, viewer, campaign, null, ctx.visible),
		unfiled: pageOf(ctx, unfiled, page, PAGE),
		page,
		canSetUp: mayAnywhere(viewer, campaign, 'manage_directories') && mayAnywhere(viewer, campaign, 'create_entries'),
		q,
		results
	};
};
