import { mayAnywhere, placementBlocked } from '#lib/server/access';
import { campaignContext } from '#lib/server/context';
import { visibleEntries } from '#lib/server/access';
import { pickableEntries, relationsFor, relationTypesFor } from '#lib/server/relations';
import { relationActions } from '#lib/server/relation-actions';
import { folderOptions } from '#lib/server/directory';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const edits = mayAnywhere(viewer, campaign, 'edit_entries');
	const relations = relationsFor(data, viewer, campaign);
	// Every entry this viewer may see, so the web can show unconnected ones on request.
	const entries = visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind !== 'calendar' && e.kind !== 'event' && e.kind !== 'session')
		.map((e) => ({ id: e.id, slug: e.slug, name: e.name, kind: e.kind, image: e.image, picture: e.picture ?? undefined, gmOnly: e.visibility === 'gm', summary: e.summary }));
	// sessions and events can still be ends of a relation; keep those too
	const extra = visibleEntries(data, viewer, campaign)
		.filter((e) => !entries.some((x) => x.id === e.id) && relations.some((r) => r.from.id === e.id || r.to.id === e.id))
		.map((e) => ({ id: e.id, slug: e.slug, name: e.name, kind: e.kind, image: e.image, picture: e.picture ?? undefined, gmOnly: e.visibility === 'gm', summary: e.summary }));
	return {
		relations,
		entries: [...entries, ...extra],
		pickable: edits ? pickableEntries(data, viewer, campaign, undefined, { editable: true }) : [],
		folders: edits ? folderOptions(data, viewer, campaign).filter((f) => !f.archived && !placementBlocked(viewer, campaign, f.id || null)) : [],
		relationTypes: edits ? relationTypesFor(data, campaign) : [],
		isGm: edits
	};
};

export const actions = relationActions;
