import { campaignContext } from '#lib/server/context';
import { relationActions } from '#lib/server/relation-actions';
import { pickableEntries, relationsFor, relationTypesFor } from '#lib/server/relations';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, role } = campaignContext(params.campaign, locals.viewer);
	return {
		relations: relationsFor(data, viewer, campaign),
		entries: role === 'gm' ? pickableEntries(data, viewer, campaign) : [],
		relationTypes: role === 'gm' ? relationTypesFor(data, campaign) : [],
		isGm: role === 'gm'
	};
};

export const actions = relationActions;
