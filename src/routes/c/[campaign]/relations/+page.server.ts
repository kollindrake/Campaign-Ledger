import { mayAnywhere } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { relationActions } from '#lib/server/relation-actions';
import { pickableEntries, relationsFor, relationTypesFor } from '#lib/server/relations';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const edits = mayAnywhere(viewer, campaign, 'edit_entries');
	return {
		relations: relationsFor(data, viewer, campaign),
		entries: edits ? pickableEntries(data, viewer, campaign, undefined, { editable: true }) : [],
		relationTypes: edits ? relationTypesFor(data, campaign) : [],
		isGm: edits
	};
};

export const actions = relationActions;
