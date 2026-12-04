import { error } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { isGm } from '#lib/server/entries';
import { jsonDownload } from '#lib/server/template-library';
import { exportKit } from '#lib/server/templates';

// Export property kits as JSON (Game Masters and Assistants): ?id=<kit> for one, else all of them.
export const GET = ({ params, locals, url }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!isGm(campaign, viewer)) error(404, 'Not found');
	const id = url.searchParams.get('id');
	const list = data.propertyKits.filter((k) => k.campaignId === campaign.id && (!id || k.id === id));
	if (id && !list.length) error(404, 'Not found');
	if (id) return jsonDownload(`kit-${list[0].name}`, exportKit(list[0]));
	return jsonDownload(`kits-${campaign.name}`, { format: 'campaign-ledger/property-kits', version: 1, items: list.map(exportKit) });
};
