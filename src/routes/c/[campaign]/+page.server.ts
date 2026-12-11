import { error } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { activity, calendarViews, characterRows, entryDetail, rosterRows, sessionRows } from '#lib/server/views';
import { roleIn } from '#lib/server/access';
import { timeAgo } from '#lib/time';

// Builds each enabled section, in the campaign's stored order. The browser
// lays them out; it never decides what a viewer may see.
export const load = ({ params, locals }) => {
	const data = db();
	const viewer = locals.viewer;
	if (!viewer) error(401, 'Unauthorized');
	const campaign = data.campaigns.find((c) => c.slug === params.campaign);
	if (!campaign || !roleIn(campaign, viewer)) error(404, 'Not found');

	const sections = campaign.sections
		.filter((s) => s.enabled)
		.map((s) => {
			switch (s.type) {
				case 'intro':
					return { ...s, intro: campaign.intro, tagline: campaign.tagline };
				case 'feature': {
					const f = campaign.featureId ? entryDetail(data, viewer, campaign, campaign.featureId) : null;
					return { ...s, feature: f && { ref: f.ref, summary: f.summary, body: f.body } };
				}
				case 'activity':
					return { ...s, rows: activity(data, viewer, campaign).map((r) => ({ ...r, ago: timeAgo(r.updatedAt) })) };
				case 'roster':
					return { ...s, roster: rosterRows(data, viewer, campaign, s.entryIds) };
				case 'calendars':
					return { ...s, calendars: calendarViews(data, viewer, campaign) };
				case 'directory-characters':
					return { ...s, characters: characterRows(data, viewer, campaign, s.characterRole) };
				case 'directory-sessions':
					return { ...s, sessions: sessionRows(data, viewer, campaign) };
			}
		});

	return { sections };
};
