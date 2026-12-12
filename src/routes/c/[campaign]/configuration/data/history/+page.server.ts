import { fail } from '@sveltejs/kit';
import { importGuard } from '#lib/server/imports/guard';
import { canManageImportAccess, importSettings, setImportAccess } from '#lib/server/imports/access';
import { historyRows } from '#lib/server/imports/presets';

// Campaign Settings → Data Management → Import History: every import into
// this campaign, newest first, and (for Owners and Game Masters) whether
// Assistant Game Masters may import.
export const load = ({ params, locals }) => {
	const { data, campaign, viewer, role } = importGuard(params.campaign, locals.viewer);
	return {
		rows: historyRows(data, campaign),
		access: importSettings(campaign),
		canManage: canManageImportAccess(viewer, role)
	};
};

export const actions = {
	access: async ({ params, locals, request }) => {
		const { campaign, viewer, role } = importGuard(params.campaign, locals.viewer);
		if (!canManageImportAccess(viewer, role)) return fail(403, { error: 'Only Campaign Owners and Game Masters can change this.' });
		const form = await request.formData();
		setImportAccess(campaign.id, viewer, form.get('assistantGameMasters') === 'on');
		return { saved: true };
	}
};
