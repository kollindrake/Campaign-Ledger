import { configContext } from '#lib/server/context';

// The Login Page Builder's preview frame: the sign-in layout outside the
// campaign shell. It draws whatever the builder sends (unsaved edits stay in
// the browser) and has no form, so it can never submit credentials.
export const load = ({ params, locals }) => {
	const { campaign } = configContext(params.campaign, locals.viewer);
	return { name: campaign.name };
};
