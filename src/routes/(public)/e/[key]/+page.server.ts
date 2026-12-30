import { error, redirect } from '@sveltejs/kit';
import { PUBLIC_VIEWER } from '#lib/server/access';
import { entryKey } from '#lib/entry-url';
import { canonicalEntryUrl, entryByKey } from '#lib/server/identifiers';
import { propertyViews } from '#lib/server/properties';
import { publicCampaign } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { timelineView } from '#lib/server/timelines';
import { entryDetail } from '#lib/server/views';

// One published entry, as a visitor reads it. Private, deleted and unknown
// entries all answer the same 404, and only what the page shows is sent: no
// account names, GM notes, relations, reminders or bookmarks.
export const load = ({ params, url }) => {
	const data = db();
	const campaign = publicCampaign(data);
	const entry = campaign && entryByKey(data, campaign, params.key);
	const d = entry && entryDetail(data, PUBLIC_VIEWER, campaign, entry.id);
	if (!campaign || !entry || !d) error(404, 'Not found');
	const moved = canonicalEntryUrl(url, params.key, entry);
	if (moved) redirect(308, moved);
	return {
		entry: { ref: d.ref, figure: d.figure, banner: d.banner, summary: d.summary, body: d.body, facts: d.facts, eventDates: d.eventDates, people: d.people, related: [...d.sessionTrail.map((t) => t.ref), ...d.backlinks] },
		properties: propertyViews(data, PUBLIC_VIEWER, campaign, entry),
		timeline: entry.kind === 'timeline' ? timelineView(data, PUBLIC_VIEWER, campaign, entry.id) : null,
		// signing in from here opens the member's page of the same entry
		memberHref: `/c/${campaign.slug}/e/${entryKey(entry)}`
	};
};
