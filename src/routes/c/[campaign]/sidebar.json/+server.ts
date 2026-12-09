import { json } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { sidebarEntries } from '#lib/server/directory';

// The entries of the sidebar folders that are open (?dirs=id,id…), for the
// World section, which the layout sends as folders and counts only. Same
// visibility and order as the full tree; folders this viewer can't see are
// simply absent. Not cached: it follows every change at once.
export const GET = ({ params, url, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const ids = (url.searchParams.get('dirs') ?? '').split(',').filter(Boolean);
	return json({ folders: sidebarEntries(data, viewer, campaign, ids) }, { headers: { 'cache-control': 'private, no-store' } });
};
