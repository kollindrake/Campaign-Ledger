import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { canManageRulebooks, findRulebook, rulebookView } from '#lib/server/rulebooks';

export const load = ({ params, locals }) => {
	const { campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const r = findRulebook(viewer, campaign, params.id);
	// hidden and missing rulebooks look the same
	if (!r) error(404, 'Not found');
	return {
		rulebook: rulebookView(campaign, r),
		canManage: canManageRulebooks(viewer, campaign)
	};
};
