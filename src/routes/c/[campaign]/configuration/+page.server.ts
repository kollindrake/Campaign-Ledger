import { error, redirect } from '@sveltejs/kit';
import { configHref, findTab } from '#lib/config-nav';
import { campaignContext } from '#lib/server/context';
import { configMemory, configNavFor } from '#lib/server/config';

// /configuration opens the last tab this browser used, else the first one the viewer may open.
export const load = ({ params, locals, cookies }) => {
	const { data, campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
	const nav = configNavFor(data, viewer, campaign, role);
	const { last } = configMemory(cookies);
	const found = last && findTab(nav, last.category, last.tab);
	const cat = found ? found.category : nav[0];
	const tab = found ? found.tab : nav[0]?.tabs[0];
	if (!cat || !tab) error(404, 'Not found');
	redirect(307, configHref(campaign.slug, cat.id, tab.id));
};
