import { campaignContext } from '#lib/server/context';
import { visibleEntries } from '#lib/server/access';
import { pickableEntries, relationsFor, relationTypesFor } from '#lib/server/relations';
import { relationActions } from '#lib/server/relation-actions';
import { folderOptions } from '#lib/server/directory';

export const load = ({ params, locals }) => {
	const { data, campaign, viewer, role } = campaignContext(params.campaign, locals.viewer);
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
		pickable: role === 'gm' ? pickableEntries(data, viewer, campaign) : [],
		folders: role === 'gm' ? folderOptions(data, viewer, campaign).filter((f) => !f.archived) : [],
		relationTypes: role === 'gm' ? relationTypesFor(data, campaign) : [],
		isGm: role === 'gm'
	};
};

export const actions = relationActions;
