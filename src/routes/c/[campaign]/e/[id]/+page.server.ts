import { error, fail, redirect } from '@sveltejs/kit';
import { canView, isMember, mayEdit, mayEntry, seesHidden, visibleEntries } from '#lib/server/access';
import type { Campaign, Entry, LedgerData, User } from '#lib/types';
import { db, mutate } from '#lib/server/store';
import { entryDetail } from '#lib/server/views';
import { pickableEntries, relationsOf } from '#lib/server/relations';
import { partsFor } from '#lib/calendar';
import { agenda, calendarMonth, calendarYear, presentDay, remindersAbout } from '#lib/server/calendars';
import { kitsFor, propertyViews } from '#lib/server/properties';
import { timelineMentions, timelineView } from '#lib/server/timelines';
import { propertyActions } from '#lib/server/actions/property-actions';
import { calendarActions } from '#lib/server/actions/calendar-actions';
import { timelineActions } from '#lib/server/actions/timeline-actions';
import { timeAgo } from '#lib/time';
import { toMarkdown } from '#lib/richtext';
import { publishProblem, saveEntryText, setEntryPicture, setPublished } from '#lib/server/entries';
import { saveBannerUpload } from '#lib/server/themes';
import { savePicture } from '#lib/server/thumbnails';
import { isLive } from '#lib/server/public-site';
import { servedCampaign } from '#lib/server/instance';
import { canSeeFolder, folderTrail, OWN_GROUP_KINDS } from '#lib/server/directory';
import { canonicalEntryUrl, entryByKey } from '#lib/server/identifiers';
import { entryKey } from '#lib/entry-url';
import { withNameLinks } from '#lib/server/entries';

function context(slug: string, viewerId: string) {
	const data = db();
	const campaign = servedCampaign(data, slug);
	const viewer = data.users.find((u) => u.id === viewerId)!;
	if (!campaign || !isMember(campaign, viewer)) error(404, 'Not found');
	return { data, campaign, viewer };
}

export const load = ({ params, locals, url }) => {
	const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
	// the address is the entry's unique identifier; its id and old identifiers move there
	const id = entryByKey(data, campaign, params.id)?.id ?? '';
	const detail = entryDetail(data, viewer, campaign, id);
	if (!detail) error(404, 'Not found');
	const entry = data.entries.find((e) => e.id === id)!;
	const moved = canonicalEntryUrl(url, params.id, entry);
	if (moved) redirect(308, moved);
	const gm = mayEdit(viewer, campaign, entry);
	const canPublish = mayEntry(viewer, campaign, 'publish_entries', entry);
	const int = (k: string) => {
		const v = url.searchParams.get(k);
		return v !== null && v.trim() !== '' && Number.isInteger(Number(v)) ? Number(v) : undefined;
	};

	// calendar pages: month, year or agenda view, from the query string
	let calendar = null;
	if (entry.calendar) {
		const view: 'month' | 'year' | 'agenda' = url.searchParams.get('view') === 'year' ? 'year' : url.searchParams.get('view') === 'agenda' ? 'agenda' : 'month';
		calendar = {
			view,
			month: view === 'month' ? calendarMonth(data, viewer, campaign, entry.id, int('y'), int('m')) : null,
			year: view === 'year' ? calendarYear(data, viewer, campaign, entry.id, int('y')) : null,
			agenda: view === 'agenda' ? agenda(data, viewer, campaign, entry.id, int('from'), 90) : null,
			present: partsFor(entry.calendar, presentDay(campaign, entry.calendar)),
			months: entry.calendar.months.map((m) => m.name),
			synced: entry.calendar.currentDay == null,
			autoAdvance: !!entry.calendar.autoAdvance?.enabled,
			parent: entry.calendar.parentId ? (visibleEntries(data, viewer, campaign).find((e) => e.id === entry.calendar!.parentId)?.name ?? null) : null
		};
	}

	// Breadcrumb: where the entry sits in the World (kinds with their own group keep that list when unfiled).
	const trail = folderTrail(data, entry.directoryId).filter((d) => {
		const dir = data.directories.find((x) => x.id === d.id);
		return !!dir && canSeeFolder(campaign, viewer, dir);
	});
	return {
		entry: { ...detail, updatedLabel: timeAgo(detail.updatedAt) },
		can: {
			edit: gm,
			history: gm && seesHidden(viewer, campaign, entry),
			delete: mayEntry(viewer, campaign, 'delete_entries', entry)
		},
		publishing: canPublish || entry.published ? { can: canPublish, on: !!entry.published, live: isLive(campaign, entry), problem: publishProblem(entry), at: entry.published?.at ?? null, url: `/e/${entryKey(entry)}` } : null,
		trail,
		kindList: !trail.length && OWN_GROUP_KINDS.includes(entry.kind),
		relations: relationsOf(data, viewer, campaign, id),
		leftOpenForm: leftOpenForm(data, campaign, viewer, id),
		properties: propertyViews(data, viewer, campaign, entry),
		reminders: remindersAbout(data, viewer, campaign, entry.id),
		onTimelines: timelineMentions(data, viewer, campaign, entry.id),
		calendar,
		timeline: entry.kind === 'timeline' ? timelineView(data, viewer, campaign, entry.id) : null,
		// what the GM's editors need to pick from
		editing: gm
			? {
					/** the entry's text as Markdown, for the in-page editor */
					source: withNameLinks(data, viewer, campaign, toMarkdown(entry.body)),
					// the entries to pick from load when an editor is first used (pick.json)
					calendars: pickableEntries(data, viewer, campaign, 'calendar')
						.map((e) => {
							const c = data.entries.find((x) => x.id === e.id)!.calendar!;
							return { id: e.id, name: e.name, months: c.months.map((m) => m.name), today: partsFor(c, presentDay(campaign, c)) };
						}),
					kits: kitsFor(data, viewer, campaign, entry.kind).map((k) => ({ id: k.id, name: k.name, count: k.properties.length })),
					eras: data.timelineEras.filter((e) => e.timelineId === entry.id).map((e) => ({ id: e.id, name: e.name }))
				}
			: null
	};
};

/** A GM-only "Left open" line can't be replaced by someone who can't see it. */
const leftOpenEditable = (viewer: User, campaign: Campaign, entry: Entry) => entry.session?.leftOpen?.visibility !== 'gm' || seesHidden(viewer, campaign, entry);

/** What the "Left open" form needs: the stored values and the characters and places to pick from. */
function leftOpenForm(data: LedgerData, campaign: Campaign, viewer: User, id: string) {
	const entry = data.entries.find((e) => e.id === id);
	if (!entry || entry.kind !== 'session' || !mayEdit(viewer, campaign, entry) || !leftOpenEditable(viewer, campaign, entry)) return null;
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
	...propertyActions,
	...calendarActions,
	...timelineActions,
	leftOpen: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
		if (!entry || entry.kind !== 'session' || !mayEdit(viewer, campaign, entry) || !leftOpenEditable(viewer, campaign, entry)) return fail(404);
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
		const shared = form.get('shared') === 'on';
		if (clue && !shared && !seesHidden(viewer, campaign, entry)) return fail(400, { leftOpenError: 'You need View GM-only Content to keep this from players. Share it instead.' });
		if (!clue && (knownById || followUpAtId)) return fail(400, { leftOpenError: 'Write the open question first.' });
		mutate((d) => {
			const e = d.entries.find((x) => x.id === entry.id)!;
			if (!e.session) return;
			if (clue) e.session.leftOpen = { clue, knownById, followUpAtId, visibility: shared ? 'members' : 'gm' };
			else delete e.session.leftOpen;
			e.updatedAt = new Date().toISOString();
			e.updatedBy = viewer.id;
		});
		return { leftOpenSaved: clue ? 'saved' : 'cleared' };
	},
	/** Save the entry's text from the in-page Markdown editor (Edit Entries). */
	text: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
		if (!entry || !mayEdit(viewer, campaign, entry)) return fail(404);
		const markdown = String((await request.formData()).get('body') ?? '');
		const err = saveEntryText(data, campaign, viewer, entry.id, markdown);
		if (err) return fail(400, { textError: err, textDraft: markdown });
		return { textSaved: true };
	},
	/** An image for the entry's text; stored with the campaign's other uploads (Edit Entries). */
	upload: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
		if (!entry || !mayEdit(viewer, campaign, entry)) return fail(404, { message: 'Not found.' });
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const saved = saveBannerUpload(campaign.id, Buffer.from(await file.arrayBuffer()), 8 * 1024 * 1024);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { file: saved.file };
	},
	/** Upload the entry's picture (shown instead of its generated art), or remove it with `clear` (Edit Entries). */
	picture: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
		if (!entry || !mayEdit(viewer, campaign, entry)) return fail(404, { message: 'Not found.' });
		const form = await request.formData();
		let picture: string | null = null;
		if (form.get('clear') === null) {
			const file = form.get('file');
			if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
			const bytes = Buffer.from(await file.arrayBuffer());
			const saved = await savePicture(campaign.id, bytes);
			if ('error' in saved) return fail(400, { message: saved.error });
			picture = saved.file;
		}
		const err = setEntryPicture(campaign, viewer, entry.id, picture);
		if (err) return fail(400, { message: err });
		return picture ? { file: picture } : { pictureRemoved: true };
	},
	/** Put the entry on the public site, or take it off (Publish to Public Site). */
	publish: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
		if (!entry || !mayEntry(viewer, campaign, 'publish_entries', entry)) return fail(404);
		const on = (await request.formData()).get('on') === 'true';
		const err = setPublished(campaign, viewer, entry.id, on);
		if (err) return fail(400, { publishError: err });
		return { published: on };
	},
	bookmark: async ({ params, locals }) => {
		const { data, campaign, viewer } = context(params.campaign, locals.viewer.id);
		const entry = entryByKey(data, campaign, params.id);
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
