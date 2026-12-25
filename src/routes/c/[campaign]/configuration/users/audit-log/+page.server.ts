import { permissionContext } from '#lib/server/context';
import { auditRows } from '#lib/server/auth/audit-log';

// Campaign Settings → Accounts & Roles → Audit Log: View Audit Log. Everyone
// else, staff previewing as a player included, gets the same 404 as a missing page.
export const load = ({ params, locals }) => {
	const { data } = permissionContext(params.campaign, locals.viewer, 'view_audit_log');
	return { auditLog: auditRows(data) };
};
