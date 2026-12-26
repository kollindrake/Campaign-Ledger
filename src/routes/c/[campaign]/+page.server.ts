import { error } from '@sveltejs/kit';
import { db } from '#lib/server/store';
import { dashboardCalendar } from '#lib/server/calendars';
import { activity, calendarViews, characterRows, entryDetail, lastSession, rosterRows, sessionRows } from '#lib/server/views';
import { isMember, isStaff, may, mayAnywhere } from '#lib/server/access';
import { timeAgo } from '#lib/time';
import { mockCharacterFor } from '#lib/server/foundry-mock';
import { homepageDraft, publishedHomepage, resolveHomepage } from '#lib/server/homepage';
import { servedCampaign } from '#lib/server/instance';

// Builds each enabled section, in the campaign's stored order. The browser
// lays them out; it never decides what a viewer may see.
export const load = ({ params, locals, url }) => {
	const data = db();
	const viewer = locals.viewer;
	const campaign = servedCampaign(data, params.campaign);
	if (!campaign || !isMember(campaign, viewer)) error(404, 'Not found');

	// the top of the dashboard on phones: the last session and the newest changes
	const today = new Date().toISOString().slice(0, 10);
	const phone = {
		session: lastSession(data, viewer, campaign, today),
		recent: activity(data, viewer, campaign, 5).map((r) => ({ ref: r.ref, ago: timeAgo(r.updatedAt) }))
	};

	// World Presentation: the homepage builder's layout. The editing GM's
	// builder previews ask for their draft with ?homepage=draft.
	const draftPreview = may(viewer, campaign, 'manage_campaign') && url.searchParams.get('homepage') === 'draft';
	if (campaign.layout === 'world' || draftPreview) {
		const layout = (draftPreview && homepageDraft(campaign, viewer.id)) || publishedHomepage(campaign);
		const character = !isStaff(data, viewer) ? summaryOf(mockCharacterFor(data, campaign, viewer)) : null;
		return { sections: [], character, home: resolveHomepage(data, viewer, campaign, layout), homeDraft: draftPreview, phone };
	}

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
					return { ...s, calendars: calendarViews(data, viewer, campaign).map((c) => ({ ...c, widget: dashboardCalendar(data, viewer, campaign, c.ref.id) })), gm: mayAnywhere(viewer, campaign, 'create_entries'), base: `/c/${campaign.slug}` };
				case 'directory-characters':
					return { ...s, characters: characterRows(data, viewer, campaign, s.characterRole) };
				case 'directory-sessions':
					return { ...s, sessions: sessionRows(data, viewer, campaign) };
				case 'last-session':
					return { ...s, lastSession: lastSession(data, viewer, campaign, today) };
			}
		});

	// Players see a compact summary of their own linked character (sample data for now).
	const character = !isStaff(data, viewer) ? summaryOf(mockCharacterFor(data, campaign, viewer)) : null;

	return { sections, character, home: null, homeDraft: false, phone };
};

function summaryOf(c: ReturnType<typeof mockCharacterFor>) {
	if (!c) return null;
	return {
		name: c.sheet.name,
		art: c.art,
		facts: c.sheet.facts.slice(0, 2),
		stats: c.sheet.stats.filter((s) => ['Hit points', 'Armor class'].includes(s.label)),
		itemCount: c.items.length,
		equippedCount: c.items.filter((i) => i.equipped).length,
		status: c.status,
		lastSuccessAt: c.lastSuccessAt
	};
}
