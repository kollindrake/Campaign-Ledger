import { error } from '@sveltejs/kit';
import { mapSettings } from '#lib/server/maps/access';
import { setAssistantsManage } from '#lib/server/maps/maps';
import { campaignContext } from '#lib/server/context';
import { can, CAPABILITY_LABEL, capabilitiesOf, ROLE_LABEL, ROLES, systemRoleOf } from '#lib/server/auth/permissions';
import type { Capability } from '#lib/server/auth/permissions';

// Campaign Settings → User Management → Permissions. Game Masters only (users.manage).
// Read-only for now: it shows what each role may do, straight from the
// capability table in #lib/server/auth/permissions. Per-user, directory and
// page grants come with the permission engine; roles are assigned under Accounts.
export const load = ({ params, locals }) => {
	const { data, role, viewer, campaign } = campaignContext(params.campaign, locals.viewer);
	if (role !== 'gm' || !can(viewer, 'users.manage')) error(404, 'Not found');
	const caps = Object.keys(CAPABILITY_LABEL) as Capability[];
	return {
		maps: { ...mapSettings(campaign), canChange: can(viewer, 'system.configure') },
		capabilities: caps.map((id) => ({ id, ...CAPABILITY_LABEL[id] })),
		roles: ROLES.map((r) => ({
			id: r,
			label: ROLE_LABEL[r],
			count: data.users.filter((u) => systemRoleOf(u) === r).length,
			grants: caps.filter((c) => capabilitiesOf(r).includes(c))
		}))
	};
};

export const actions = {
	// Maps → who may create, edit and delete maps and markers (moved here from the Maps page)
	maps: async ({ params, locals, request }) => {
		const { campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
		if (role !== 'gm' || !can(viewer, 'system.configure')) error(404, 'Not found');
		setAssistantsManage(campaign, (await request.formData()).get('assistantsManage') === 'on');
		return { mapsSaved: true };
	}
};
