import { error, redirect } from '@sveltejs/kit';
import { categoryLanding, configHref } from '#lib/config-nav';
import { campaignContext } from '#lib/server/context';
import { configMemory, configNavFor } from '#lib/server/config';

// /configuration/<category> opens that category's last tab, else its first.
export const load = ({ params, locals, cookies }) => {
	const { data, campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
	const cat = configNavFor(data, viewer, campaign, role).find((c) => c.id === params.category);
	if (!cat) error(404, 'Not found');
	redirect(307, configHref(campaign.slug, cat.id, categoryLanding(cat, configMemory(cookies)).id));
};
