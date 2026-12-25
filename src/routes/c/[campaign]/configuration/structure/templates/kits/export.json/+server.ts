import { error } from '@sveltejs/kit';
import { permissionContext } from '#lib/server/context';
import { jsonDownload } from '#lib/server/template-library';
import { exportKit } from '#lib/server/templates';

// Export property kits as JSON (Manage Templates): ?id=<kit> for one, else all of them.
export const GET = ({ params, locals, url }) => {
	const { data, campaign, viewer } = permissionContext(params.campaign, locals.viewer, 'manage_structure');
	const id = url.searchParams.get('id');
	const list = data.propertyKits.filter((k) => k.campaignId === campaign.id && (!id || k.id === id));
	if (id && !list.length) error(404, 'Not found');
	if (id) return jsonDownload(`kit-${list[0].name}`, exportKit(list[0]));
	return jsonDownload(`kits-${campaign.name}`, { format: 'campaign-ledger/property-kits', version: 1, items: list.map(exportKit) });
};
