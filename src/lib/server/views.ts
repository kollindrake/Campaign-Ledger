import { normalizeBanner } from '#lib/entry-banner';
import { normalizeFigure } from '#lib/entry-figure';
import { avatarFor, type AvatarRef } from './avatars';
import { bodyText } from './world-search';
import { dateFor, relativeDays } from '#lib/calendar';
import { KINDS, NAV_GROUPS } from '#lib/nav';
import { refIds } from '#lib/richtext';
import { renderRich } from '#lib/render-doc';
import type { BlockNode, Campaign, DocNode, Entry, EntryKind, EntryRef, InlineNode, LeftOpenLink, LeftOpenView, LedgerData, RichBlock, Segment, User } from '#lib/types';
import { canView, gmNoteFor, inScope, isPublicViewer, may, mayAnywhere, mayEdit, seesHidden, visibleEntries } from './access';
import { presentDay } from './calendars';
import { propertyBacklinkIds, propertyViews } from './properties';
import { generation } from './store';
import { timelineBacklinkIds } from './timelines';

// Builders that turn stored rows into what a page needs. Each one takes the
// viewer and goes through canView, so nothing hidden leaves the server.

export function toRef(e: Entry): EntryRef {
	const ref: EntryRef = { id: e.id, slug: e.slug, name: e.name, kind: e.kind, image: e.image, visibility: e.visibility };
	if (e.picture) ref.picture = e.picture;
	return ref;
}

/**
 * Resolve a whole document for this viewer: references checked (hidden targets
 * lose their id), images turned into campaign asset URLs, GM secrets kept only
 * when `gm` is set: pass whether the viewer may read GM-only content where the
 * document lives (an entry, a directory); the default is server-wide. On the
 * public site a hidden reference loses its text too, since that is usually
 * the private entry's name.
 */
export function renderDoc(data: LedgerData, viewer: User, campaign: Campaign, d: DocNode, gm = may(viewer, campaign, 'view_hidden')): RichBlock[] {
	return renderRich(d, {
		hideLabels: isPublicViewer(viewer),
		resolve: (id) => {
			const target = data.entries.find((e) => e.id === id);
			return target && canView(viewer, campaign, target) ? toRef(target) : null;
		},
		asset: (file) => `${assetBase(viewer, campaign)}/${file}`,
		gm,
		summary: (id) => data.entries.find((e) => e.id === id)?.summary ?? ''
	});
}

/** Where this viewer loads uploaded images from: members, and visitors of the public site (published entries' images only). */
export const assetBase = (viewer: User, campaign: Campaign) => (isPublicViewer(viewer) ? '/media' : `/c/${campaign.slug}/theme-assets`);

/** Inline segments of a rich document, flattened (tests and plain previews). */
export function segmentsOf(blocks: RichBlock[]): Segment[] {
	const out: Segment[] = [];
	const walk = (bs: RichBlock[]) => {
		for (const b of bs) {
			if (b.t === 'p' || b.t === 'h') out.push(...b.segs);
			else if (b.t === 'ul' || b.t === 'ol') b.items.forEach(walk);
			else if (b.t === 'quote' || b.t === 'callout' || b.t === 'spoiler' || b.t === 'details' || b.t === 'infobox' || b.t === 'secret') walk(b.blocks);
			else if (b.t === 'tasks') b.items.forEach((it) => walk(it.blocks));
			else if (b.t === 'table') b.rows.forEach((r) => r.cells.forEach((c) => out.push(...c)));
			else if (b.t === 'cols') b.cols.forEach(walk);
		}
	};
	walk(blocks);
	return out;
}

/** Rendered blocks as plain words: what the viewer they were rendered for can read. */
export const plainOf = (blocks: RichBlock[]): string =>
	segmentsOf(blocks)
		.map((s) => (s.t === 'text' ? s.text : s.t === 'link' ? s.label : s.t === 'hidden' ? (s.label ?? ' ') : ' '))
		.join('');

/** A character's player, as an account avatar; null when no (existing) account plays it. */
export function playerAvatar(data: LedgerData, id: string | undefined): AvatarRef | null {
	return id && data.users.some((u) => u.id === id) ? avatarFor(data, id) : null;
}

export function userName(data: LedgerData, id: string | undefined): string | null {
	return id ? (data.users.find((u) => u.id === id)?.name ?? null) : null;
}

export interface NavItem {
	kind: string;
	label: string;
	icon: string;
	count: number;
	href: string;
}

export function navFor(data: LedgerData, viewer: User, campaign: Campaign) {
	const visible = visibleEntries(data, viewer, campaign);
	const isGm = mayAnywhere(viewer, campaign, 'create_entries');
	const base = `/c/${campaign.slug}`;
	// 'world' is the directory tree; 'config' became the Campaign Settings workspace (its own sidebar entry)
	return NAV_GROUPS.filter((g) => campaign.navGroups.includes(g.id) && g.id !== 'world' && g.id !== 'config')
		.map((g) => {
			const items: NavItem[] = g.kinds
				.map((k) => ({ kind: k as string, label: KINDS[k].label, icon: KINDS[k].icon as string, count: visible.filter((e) => e.kind === k).length, href: `${base}/k/${k}` }))
				// readers see only destinations with something in them; whoever can write also sees empty ones, to create the first entry
				.filter((i) => i.count > 0 || isGm);
			return { id: g.id, label: g.label, icon: g.icon, items };
		})
		.filter((g) => g.items.length > 0);
}

export interface ActivityRow {
	ref: EntryRef;
	editor: string;
	updatedAt: string;
	relatesToFeature: boolean;
}

export function activity(data: LedgerData, viewer: User, campaign: Campaign, limit = 8): ActivityRow[] {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind !== 'event' && e.kind !== 'calendar')
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
		.slice(0, limit)
		.map((e) => ({
			ref: toRef(e),
			editor: userName(data, e.updatedBy) ?? 'Unknown editor',
			editorAvatar: avatarFor(data, e.updatedBy, userName(data, e.updatedBy) ?? 'Unknown editor'),
			updatedAt: e.updatedAt,
			relatesToFeature: !!campaign.featureId && e.id !== campaign.featureId && bodyRefIds(e, false).includes(campaign.featureId)
		}));
}

export interface CharacterRow {
	ref: EntryRef;
	title: string | null;
	player: string | null;
	/** the player's account avatar (not the character's portrait) */
	playerAvatar: AvatarRef | null;
	summary: string;
}

export function characterRows(data: LedgerData, viewer: User, campaign: Campaign, role?: 'pc' | 'ally' | 'npc'): CharacterRow[] {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === 'character' && (!role || e.character?.role === role))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((e) => ({ ref: toRef(e), title: e.character?.title ?? null, player: userName(data, e.character?.playerId), playerAvatar: playerAvatar(data, e.character?.playerId), summary: e.summary }));
}

export function sessionRows(data: LedgerData, viewer: User, campaign: Campaign) {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === 'session')
		.sort((a, b) => (b.session?.number ?? 0) - (a.session?.number ?? 0))
		.map((e) => ({ ref: toRef(e), number: e.session?.number ?? null, playedOn: e.session?.playedOn ?? null, summary: e.summary }));
}

export function rosterRows(data: LedgerData, viewer: User, campaign: Campaign, ids: string[] | undefined) {
	const visible = visibleEntries(data, viewer, campaign);
	const chars = ids ? ids.map((id) => visible.find((e) => e.id === id)).filter((e): e is Entry => !!e) : visible.filter((e) => e.kind === 'character');
	return chars.map((e) => ({ ref: toRef(e), title: e.character?.title ?? null, player: playerAvatar(data, e.character?.playerId) }));
}

export interface CalendarEventRow {
	ref: EntryRef;
	date: string;
	weekday: string;
	relative: string;
	shared: boolean;
}

export interface CalendarView {
	ref: EntryRef;
	era: string;
	today: { label: string; weekday: string };
	previous: CalendarEventRow[];
	upcoming: CalendarEventRow[];
}

export function calendarViews(data: LedgerData, viewer: User, campaign: Campaign, perList = 4): CalendarView[] {
	const visible = visibleEntries(data, viewer, campaign);
	const ids = campaign.calendarIds ?? visible.filter((e) => e.kind === 'calendar').map((e) => e.id);
	return ids
		.map((id) => visible.find((e) => e.id === id && e.calendar))
		.filter((e): e is Entry => !!e)
		.map((cal) => {
			const c = cal.calendar!;
			const today = presentDay(campaign, c);
			const events = visible
				.filter((e) => e.kind === 'event' && e.event?.calendarIds.includes(cal.id))
				.map((e) => {
					const d = dateFor(c, e.event!.day);
					return { day: e.event!.day, row: { ref: toRef(e), date: d.label, weekday: d.weekday, relative: relativeDays(e.event!.day - today), shared: e.event!.calendarIds.length > 1 } };
				});
			const t = dateFor(c, today);
			return {
				ref: toRef(cal),
				era: c.era,
				today: { label: t.label, weekday: t.weekday },
				previous: events.filter((e) => e.day < today).sort((a, b) => b.day - a.day).slice(0, perList).map((e) => e.row),
				upcoming: events.filter((e) => e.day >= today).sort((a, b) => a.day - b.day).slice(0, perList).map((e) => e.row)
			};
		});
}

export interface SearchHit {
	ref: EntryRef;
	summary: string;
	player: string | null;
	matched: 'name' | 'player' | 'text';
}

/** What a visitor of the public site can read of an entry's text and fields, for search: rendered first, so a match never gives away a secret or a private entry's name. */
const publicText = new WeakMap<LedgerData, { gen: number; byId: Map<string, string> }>();
function publicTextOf(data: LedgerData, viewer: User, campaign: Campaign, e: Entry): string {
	let c = publicText.get(data);
	if (!c || c.gen !== generation()) publicText.set(data, (c = { gen: generation(), byId: new Map() }));
	const known = c.byId.get(e.id);
	if (known !== undefined) return known;
	const props = propertyViews(data, viewer, campaign, e).groups.flatMap((g) => (g.section ? [g.section, ...g.items] : g.items));
	const text = [plainOf(renderDoc(data, viewer, campaign, e.body, false)), ...props.map((p) => p.display)].join(' ').toLocaleLowerCase();
	c.byId.set(e.id, text);
	return text;
}

/** Campaign-scoped search. Only entries this viewer can see are considered, and GM notes are never searched. */
export function search(data: LedgerData, viewer: User, campaign: Campaign, q: string, limit = 20): SearchHit[] {
	const needle = q.trim().toLocaleLowerCase();
	if (!needle) return [];
	const scored: { score: number; hit: SearchHit }[] = [];
	const visible = visibleEntries(data, viewer, campaign);
	const hides = new Set(visible.filter((e) => seesHidden(viewer, campaign, e)).map((e) => e.id));
	const propText = new Map<string, string>();
	const visitor = isPublicViewer(viewer);
	if (!visitor) for (const p of data.properties) {
		if (!inScope(p, campaign) || (p.visibility !== 'members' && !hides.has(p.entryId)) || typeof p.value !== 'string' || p.type === 'entry') continue;
		propText.set(p.entryId, (propText.get(p.entryId) ?? '') + ' ' + p.value);
	}
	for (const e of visible) {
		const name = e.name.toLocaleLowerCase();
		const player = visitor ? null : userName(data, e.character?.playerId);
		let score = 0;
		let matched: SearchHit['matched'] = 'text';
		if (name.startsWith(needle)) (score = 100), (matched = 'name');
		else if (name.split(/[\s“”"'-]+/).some((w) => w.startsWith(needle))) (score = 80), (matched = 'name');
		else if (name.includes(needle)) (score = 60), (matched = 'name');
		else if (player?.toLocaleLowerCase().split(' ').some((w) => w.startsWith(needle)) || player?.toLocaleLowerCase().includes(needle)) (score = 70), (matched = 'player');
		else if ((e.summary + ' ' + (e.tags ?? []).join(' ') + ' ' + (e.character?.title ?? '') + ' ' + (e.timeline?.type ?? '')).toLocaleLowerCase().includes(needle)) score = 20;
		else if (visitor) score = publicTextOf(data, viewer, campaign, e).includes(needle) ? 10 : 0;
		else if (propText.get(e.id)?.toLocaleLowerCase().includes(needle)) score = 15;
		else if (bodyText(e).toLocaleLowerCase().includes(needle)) score = 10;
		if (score) scored.push({ score, hit: { ref: toRef(e), summary: e.summary, player, matched } });
	}
	return scored
		.sort((a, b) => b.score - a.score || a.hit.ref.name.localeCompare(b.hit.ref.name))
		.slice(0, limit)
		.map((s) => s.hit);
}

export function bookmarksFor(data: LedgerData, viewer: User, campaign: Campaign): EntryRef[] {
	return data.bookmarks
		.filter((b) => b.userId === viewer.id && b.campaignId === campaign.id)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.map((b) => data.entries.find((e) => e.id === b.entryId))
		.filter((e): e is Entry => !!e && canView(viewer, campaign, e))
		.map(toRef);
}

/** Everything the entry page shows, or null when the viewer may not see it. */
export function entryDetail(data: LedgerData, viewer: User, campaign: Campaign, id: string) {
	const entry = data.entries.find((e) => e.id === id);
	if (!entry || !canView(viewer, campaign, entry)) return null;
	// visitors of the public site get no account names and nothing about where the campaign is now
	const visitor = isPublicViewer(viewer);
	const visible = visibleEntries(data, viewer, campaign);
	const find = (eid?: string) => (eid ? visible.find((e) => e.id === eid) : undefined);

	const facts: { label: string; value: string | null; ref?: EntryRef }[] = [];
	if (entry.character) {
		const c = entry.character;
		if (c.title) facts.push({ label: 'Role', value: c.title });
		const aff = find(c.affiliationId);
		if (aff) facts.push({ label: 'Affiliation', value: null, ref: toRef(aff) });
		for (const p of data.entryPlaces.filter((p) => p.entryId === entry.id)) {
			const loc = find(p.locationId);
			if (loc) facts.push({ label: 'Location', value: null, ref: toRef(loc) });
		}
		if (!visitor) facts.push({ label: 'Player', value: userName(data, c.playerId) ?? (c.role === 'pc' ? 'Unassigned' : 'None (GM character)') });
	}
	if (entry.session) {
		facts.push({ label: 'Session', value: `#${entry.session.number}` });
		facts.push({ label: 'Played on', value: entry.session.playedOn });
	}
	const eventDates: { calendar: EntryRef; date: string; weekday: string }[] = [];
	if (entry.event) {
		for (const cid of entry.event.calendarIds) {
			const cal = find(cid);
			if (cal?.calendar) {
				const d = dateFor(cal.calendar, entry.event.day);
				eventDates.push({ calendar: toRef(cal), date: d.label, weekday: d.weekday });
			}
		}
		if (!visitor) facts.push({ label: 'When', value: relativeDays(entry.event.day - (campaign.currentDay ?? 0)) });
	}

	const people =
		entry.kind === 'location'
			? data.entryPlaces
					.filter((p) => p.locationId === entry.id)
					.map((p) => find(p.entryId))
					.filter((e): e is Entry => !!e)
					.map(toRef)
			: entry.kind === 'faction'
				? visible.filter((e) => e.character?.affiliationId === entry.id).map(toRef)
				: [];

	// Everything that links here. Sessions get their own list (the session
	// trail), newest first, so "when were we last here?" is one glance.
	// …including timelines with an element about it and entries with a property pointing at it
	const extra = new Set([...timelineBacklinkIds(data, viewer, campaign, entry.id), ...propertyBacklinkIds(data, viewer, campaign, entry.id)]);
	const mentions = visible.filter((e) => e.id !== entry.id && (extra.has(e.id) || mentionIds(viewer, campaign, e).includes(entry.id)));
	const sessionTrail = mentions
		.filter((e) => e.kind === 'session')
		.sort(newestSessionFirst)
		.map((e) => ({ ref: toRef(e), number: e.session?.number ?? null, playedOn: e.session?.playedOn ?? null }));
	const backlinks = mentions.filter((e) => e.kind !== 'session').map(toRef);

	return {
		ref: toRef(entry),
		/** the picture's description and display settings (null without a picture) */
		figure: entry.picture ? normalizeFigure(entry.figure, entry.kind) : null,
		/** the banner across the top of the page */
		banner: normalizeBanner(entry.banner),
		summary: entry.summary,
		body: renderDoc(data, viewer, campaign, entry.body, seesHidden(viewer, campaign, entry)),
		facts,
		eventDates,
		people,
		backlinks,
		sessionTrail,
		leftOpen: leftOpenView(data, viewer, campaign, entry),
		updatedAt: entry.updatedAt,
		editor: visitor ? null : userName(data, entry.updatedBy),
		gmNote: gmNoteFor(data, viewer, campaign, entry),
		bookmarked: data.bookmarks.some((b) => b.userId === viewer.id && b.entryId === entry.id),
		/** may this viewer edit it? */
		isGm: mayEdit(viewer, campaign, entry)
	};
}

export function listByKind(data: LedgerData, viewer: User, campaign: Campaign, kind: EntryKind) {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === kind)
		.sort((a, b) => (kind === 'session' ? (b.session?.number ?? 0) - (a.session?.number ?? 0) : a.name.localeCompare(b.name)))
		.map((e) => ({ ref: toRef(e), summary: e.summary, player: isPublicViewer(viewer) ? null : userName(data, e.character?.playerId), title: e.character?.title ?? null }));
}

// ---------- sessions: trail, "Left open", "Previously on" ----------

function newestSessionFirst(a: Entry, b: Entry): number {
	return (b.session?.playedOn ?? '').localeCompare(a.session?.playedOn ?? '') || (b.session?.number ?? 0) - (a.session?.number ?? 0);
}

/** Whether this viewer may read the session's Left open line (players only when it is shared). */
function canSeeLeftOpen(viewer: User, campaign: Campaign, entry: Entry): boolean {
	const lo = entry.session?.leftOpen;
	return !!lo && !isPublicViewer(viewer) && canView(viewer, campaign, entry) && (lo.visibility === 'members' || seesHidden(viewer, campaign, entry));
}

/**
 * The ids an entry's text references, with GM secrets or without, kept per
 * entry until its body is replaced (edits assign a new body; nothing edits
 * one in place). Backlinks read every visible entry's references, which
 * walked every document on each entry page and dashboard.
 */
const refsByEntry = new WeakMap<Entry, { body: Entry['body']; gm?: readonly string[]; members?: readonly string[] }>();
function bodyRefIds(e: Entry, gm: boolean): readonly string[] {
	let c = refsByEntry.get(e);
	if (!c || c.body !== e.body) refsByEntry.set(e, (c = { body: e.body }));
	return gm ? (c.gm ??= refIds(e.body, true)) : (c.members ??= refIds(e.body, false));
}

/** Ids an entry links to that this viewer can know about: its text, plus a Left open line they may read. */
function mentionIds(viewer: User, campaign: Campaign, e: Entry): readonly string[] {
	const ids = bodyRefIds(e, seesHidden(viewer, campaign, e));
	const lo = e.session?.leftOpen;
	if (lo && canSeeLeftOpen(viewer, campaign, e)) {
		const more = [lo.knownById, lo.followUpAtId].filter((x): x is string => !!x);
		if (more.length) return [...ids, ...more];
	}
	return ids;
}

export function leftOpenView(data: LedgerData, viewer: User, campaign: Campaign, entry: Entry): LeftOpenView | null {
	const lo = entry.session?.leftOpen;
	if (!lo || !canSeeLeftOpen(viewer, campaign, entry)) return null;
	const link = (id: string | null): LeftOpenLink => {
		if (!id) return null;
		const t = data.entries.find((e) => e.id === id);
		return t && canView(viewer, campaign, t) ? toRef(t) : 'unknown';
	};
	return { clue: lo.clue, knownBy: link(lo.knownById), followUpAt: link(lo.followUpAtId), gmOnly: lo.visibility === 'gm' };
}

/**
 * The most recent session already played (by real-world date, so next week's
 * prep entry doesn't jump the queue), for the "Previously on" section.
 */
export function lastSession(data: LedgerData, viewer: User, campaign: Campaign, today: string) {
	const s = visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === 'session' && e.session && e.session.playedOn <= today)
		.sort(newestSessionFirst)[0];
	if (!s) return null;
	return {
		ref: toRef(s),
		number: s.session!.number,
		playedOn: s.session!.playedOn,
		summary: s.summary,
		leftOpen: leftOpenView(data, viewer, campaign, s)
	};
}
