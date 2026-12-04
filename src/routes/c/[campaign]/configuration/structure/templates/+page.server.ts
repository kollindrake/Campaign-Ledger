import { error, redirect } from '@sveltejs/kit';
import { configHref } from '#lib/config-nav';
import { campaignContext } from '#lib/server/context';
import { configNavFor } from '#lib/server/config';

// Structure → Templates opens its first sub-tab this viewer may use: Page Templates, else Property Kits.
export const load = ({ params, locals }) => {
	const { data, campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
	const tab = configNavFor(data, viewer, campaign, role)
		.find((c) => c.id === 'structure')
		?.tabs.find((t) => t.id === 'templates');
	const first = tab?.children?.[0];
	if (!first) error(404, 'Not found');
	redirect(307, `${configHref(campaign.slug, 'structure', 'templates')}/${first.id}`);
};
