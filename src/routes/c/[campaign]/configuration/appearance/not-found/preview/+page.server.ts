import { configContext } from '#lib/server/context';
import { publishedTheme } from '#lib/server/themes';
import { effectiveAccent } from '#lib/theme';

// The 404 Page Builder's preview frame: the 404 layout outside the campaign
// shell, drawing whatever the builder sends (unsaved edits stay in the browser).
export const load = ({ params, locals }) => {
	const { campaign, data } = configContext(params.campaign, locals.viewer);
	return { slug: campaign.slug, accent: effectiveAccent(publishedTheme(data, campaign.id), campaign.accent) };
};
