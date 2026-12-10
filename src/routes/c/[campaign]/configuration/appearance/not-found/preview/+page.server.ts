import { configContext } from '#lib/server/context';

// The 404 Page Builder's preview frame: the 404 layout outside the campaign
// shell, drawing whatever the builder sends (unsaved edits stay in the browser).
export const load = ({ params, locals }) => {
	const { campaign } = configContext(params.campaign, locals.viewer);
	return { slug: campaign.slug, accent: campaign.accent };
};
