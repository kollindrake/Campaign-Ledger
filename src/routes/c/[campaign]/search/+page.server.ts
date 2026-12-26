import { campaignContext } from '#lib/server/context';
import { visibleRulebooks } from '#lib/server/rulebooks';
import { search } from '#lib/server/views';

export const load = ({ params, url, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const q = (url.searchParams.get('q') ?? '').slice(0, 100);
	return { q, hits: search(data, viewer, campaign, q, 50), rulebooks: visibleRulebooks(viewer, campaign).map((r) => ({ id: r.id, title: r.title })) };
};
