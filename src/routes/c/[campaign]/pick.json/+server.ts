import { error, json } from '@sveltejs/kit';
import { campaignContext } from '#lib/server/context';
import { mayAnywhere } from '#lib/server/access';
import { pickableEntries } from '#lib/server/relations';

// The entries the editors offer (links in the text, relation-type
// properties, reminders, timeline elements), fetched when an editor is first
// used instead of being sent with every entry page. The same list, by name,
// the page used to carry: everything this viewer can see in the campaign.
export const GET = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	if (!mayAnywhere(viewer, campaign, 'edit_entries') && !mayAnywhere(viewer, campaign, 'create_entries')) error(404, 'Not found');
	return json({ entries: pickableEntries(data, viewer, campaign, undefined, { withPaths: true }) }, { headers: { 'cache-control': 'private, no-store' } });
};
