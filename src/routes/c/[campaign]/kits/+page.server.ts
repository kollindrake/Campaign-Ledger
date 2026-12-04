import { KINDS } from '#lib/nav';
import { PROPERTY_TYPES } from '#lib/properties';
import { campaignContext } from '#lib/server/context';
import { isGm } from '#lib/server/entries';
import { entriesUsingKit, kitsFor } from '#lib/server/properties';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	return {
		isGm: isGm(campaign, viewer),
		kits: kitsFor(data, viewer, campaign).map((k) => ({
			id: k.id,
			name: k.name,
			description: k.description,
			gmOnly: k.visibility === 'gm',
			kinds: k.entryKinds.map((kind) => KINDS[kind]?.label ?? kind),
			properties: k.properties.filter((p) => p.type !== 'section').map((p) => ({ name: p.name, glyph: PROPERTY_TYPES[p.type].glyph, gmOnly: p.visibility === 'gm' })),
			usedBy: entriesUsingKit(data, viewer, campaign, k.id).length,
			updatedAt: k.updatedAt
		}))
	};
};
