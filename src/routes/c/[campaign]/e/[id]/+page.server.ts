import { error, fail } from '@sveltejs/kit';
import { canView, roleIn, visibleEntries } from '#lib/server/access';
import type { Campaign, Entry, LedgerData, User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { entryDetail } from '#lib/server/views';
import { relationsOf } from '#lib/server/relations';
import { timeAgo } from '#lib/time';

function context(slug: string, viewerId: string) {
	const data = db();
	const campaign = data.campaigns.find((c) => c.slug === slug);
	const viewer = data.users.find((u) => u.id === viewerId)!;
	if (!campaign || !roleIn(campaign, viewer)) error(404, 'Not found');
	return { data, campaign, viewer };
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
	const detail = entryDetail(data, viewer, campaign, params.id);
	if (!detail) error(404, 'Not found');
	return {
		entry: { ...detail, updatedLabel: timeAgo(detail.updatedAt) },
		relations: relationsOf(data, viewer, campaign, params.id),
		leftOpenForm: leftOpenForm(data, campaign, viewer, params.id)
	};
};

/** What the GM's "Left open" form needs: the stored values and the characters and places to pick from. */
function leftOpenForm(data: LedgerData, campaign: Campaign, viewer: User, id: string) {
	const entry = data.entries.find((e) => e.id === id);
	if (roleIn(campaign, viewer) !== 'gm' || entry?.kind !== 'session') return null;
	const pick = (kind: Entry['kind']) =>
		visibleEntries(data, viewer, campaign)
			.filter((e) => e.kind === kind)
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((e) => ({ id: e.id, name: e.name, gmOnly: e.visibility === 'gm' }));
	const lo = entry.session?.leftOpen;
	return {
		clue: lo?.clue ?? '',
		knownById: lo?.knownById ?? '',
		followUpAtId: lo?.followUpAtId ?? '',
		shared: lo?.visibility === 'members',
		characters: pick('character'),
		locations: pick('location')
	};
}

const CLUE_MAX = 200;

export const actions = {
	leftOpen: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = data.entries.find((e) => e.id === params.id);
		if (!entry || entry.kind !== 'session' || !canView(viewer, campaign, entry) || roleIn(campaign, viewer) !== 'gm') return fail(404);
		const form = await request.formData();
		const clear = form.get('clear') !== null;
		const clue = clear ? '' : String(form.get('clue') ?? '').trim().replace(/\s+/g, ' ');
		if (clue.length > CLUE_MAX) return fail(400, { leftOpenError: `Keep it under ${CLUE_MAX} characters.` });
		// Only characters and places from this campaign can be linked.
		const linkable = (raw: FormDataEntryValue | null, kind: Entry['kind']) => {
			const id = String(raw ?? '');
			const t = id ? data.entries.find((e) => e.id === id) : undefined;
			return t && t.kind === kind && canView(viewer, campaign, t) ? t.id : null;
		};
		const knownById = clear ? null : linkable(form.get('knownBy'), 'character');
		const followUpAtId = clear ? null : linkable(form.get('followUpAt'), 'location');
		if (!clue && (knownById || followUpAtId)) return fail(400, { leftOpenError: 'Write the open question first.' });
		mutate((d) => {
			const e = d.entries.find((x) => x.id === entry.id)!;
			if (!e.session) return;
			if (clue) e.session.leftOpen = { clue, knownById, followUpAtId, visibility: form.get('shared') === 'on' ? 'members' : 'gm' };
			else delete e.session.leftOpen;
			e.updatedAt = new Date().toISOString();
			e.updatedBy = viewer.id;
		});
		return { leftOpenSaved: clue ? 'saved' : 'cleared' };
	},
	bookmark: async ({ params, locals }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = data.entries.find((e) => e.id === params.id);
		if (!entry || !canView(viewer, campaign, entry)) return fail(404);
		let bookmarked = false;
		mutate((d) => {
			const i = d.bookmarks.findIndex((b) => b.userId === viewer.id && b.entryId === entry.id);
			if (i >= 0) d.bookmarks.splice(i, 1);
			else {
				d.bookmarks.push({ userId: viewer.id, campaignId: campaign.id, entryId: entry.id, createdAt: new Date().toISOString() });
				bookmarked = true;
			}
		});
		return { bookmarked };
	}
};
