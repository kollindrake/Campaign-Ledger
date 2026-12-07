import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { can } from '#lib/server/auth/permissions';
import { auditRows } from '#lib/server/auth/audit-log';

// Campaign Settings → User Management → Audit Log. Game Masters only (audit.read);
// everyone else, a GM previewing as a player included, gets the same 404 as a missing page.
export const load = ({ params, locals }) => {
	const { data, role, viewer } = campaignContext(params.campaign, locals.viewer);
	if (role !== 'gm' || !can(viewer, 'audit.read')) error(404, 'Not found');
	return { auditLog: auditRows(data) };
};
