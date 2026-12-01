import { dateFor, relativeDays } from '#lib/calendar';
import { KINDS, NAV_GROUPS } from '#lib/nav';
import { refIds, slugify } from '#lib/richtext';
import type { BlockNode, Campaign, DocNode, Entry, EntryKind, EntryRef, InlineNode, LeftOpenLink, LeftOpenView, LedgerData, RichBlock, Segment, User } from '#lib/types';
import { canView, gmNoteFor, roleIn, visibleEntries } from './access';
import { presentDay } from './calendars';
import { propertyBacklinkIds } from './properties';
import { timelineBacklinkIds } from './timelines';

// Builders that turn stored rows into what a page needs. Each one takes the
// viewer and goes through canView, so nothing hidden leaves the server.

export function toRef(e: Entry): EntryRef {
	return { id: e.id, name: e.name, kind: e.kind, image: e.image, visibility: e.visibility };
}

/** Resolve one run of inline nodes for this viewer. Hidden targets lose their id (brief: strip entryId). */
function renderInline(data: LedgerData, viewer: User, campaign: Campaign, nodes: InlineNode[]): Segment[] {
	return nodes.map((n): Segment => {
		if (n.type === 'text') {
			const marks = n.marks?.map((m) => m.type) ?? [];
			const seg: Segment = { t: 'text', text: n.text };
			if (marks.includes('bold')) seg.bold = true;
			if (marks.includes('italic')) seg.italic = true;
			if (marks.includes('underline')) seg.underline = true;
			if (marks.includes('strike')) seg.strike = true;
			if (marks.includes('code')) seg.code = true;
			return seg;
		}
		const target = n.attrs.entryId ? data.entries.find((e) => e.id === n.attrs.entryId) : undefined;
		if (target && canView(viewer, campaign, target)) return { t: 'link', ref: toRef(target), label: n.attrs.label ?? target.name };
		return { t: 'hidden', label: n.attrs.label };
	});
}

/** Resolve a whole document for this viewer: references checked, images turned into campaign asset URLs. */
export function renderDoc(data: LedgerData, viewer: User, campaign: Campaign, d: DocNode): RichBlock[] {
	const seen = new Map<string, number>();
	const anchor = (segs: Segment[]) => {
		const base = slugify(segs.map((s) => (s.t === 'text' ? s.text : (s.label ?? ''))).join(''));
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return n ? `${base}-${n + 1}` : base;
	};
	const inl = (nodes: InlineNode[]) => renderInline(data, viewer, campaign, nodes);
	const blocks = (list: BlockNode[]): RichBlock[] =>
		list.map((b): RichBlock => {
			switch (b.type) {
				case 'paragraph':
					return b.attrs?.textAlign ? { t: 'p', align: b.attrs.textAlign, segs: inl(b.content) } : { t: 'p', segs: inl(b.content) };
				case 'heading': {
					const segs = inl(b.content);
					return { t: 'h', level: b.attrs.level, align: b.attrs.textAlign, segs, anchor: anchor(segs) };
				}
				case 'bulletList':
					return { t: 'ul', items: b.content.map((li) => blocks(li.content)) };
				case 'orderedList':
					return { t: 'ol', start: b.attrs?.start ?? 1, items: b.content.map((li) => blocks(li.content)) };
				case 'blockquote':
					return { t: 'quote', cite: b.attrs?.cite, blocks: blocks(b.content) };
				case 'image':
					return { t: 'img', url: `/c/${campaign.slug}/theme-assets/${b.attrs.src}`, alt: b.attrs.alt, caption: b.attrs.caption, align: b.attrs.align ?? 'center' };
				case 'table':
					return {
						t: 'table',
						rows: b.content.map((r) => ({
							header: r.content.length > 0 && r.content.every((c) => c.type === 'tableHeader'),
							cells: r.content.map((c) => c.content.flatMap((p, i) => (i ? [{ t: 'text', text: ' ' } as Segment, ...inl(p.content)] : inl(p.content))))
						}))
					};
				case 'callout':
					return { t: 'callout', tone: b.attrs.tone, title: b.attrs.title, blocks: blocks(b.content) };
				case 'spoiler':
					return { t: 'spoiler', label: b.attrs.label, blocks: blocks(b.content) };
				case 'details':
					return { t: 'details', summary: b.attrs.summary, open: !!b.attrs.open, blocks: blocks(b.content) };
				case 'horizontalRule':
					return { t: 'hr' };
				case 'columns':
					return { t: 'cols', cols: b.content.map((c) => blocks(c.content)) };
			}
		});
	return blocks(d.content ?? []);
}

/** Inline segments of a rich document, flattened (tests and plain previews). */
export function segmentsOf(blocks: RichBlock[]): Segment[] {
	const out: Segment[] = [];
	const walk = (bs: RichBlock[]) => {
		for (const b of bs) {
			if (b.t === 'p' || b.t === 'h') out.push(...b.segs);
			else if (b.t === 'ul' || b.t === 'ol') b.items.forEach(walk);
			else if (b.t === 'quote' || b.t === 'callout' || b.t === 'spoiler' || b.t === 'details') walk(b.blocks);
			else if (b.t === 'table') b.rows.forEach((r) => r.cells.forEach((c) => out.push(...c)));
			else if (b.t === 'cols') b.cols.forEach(walk);
		}
	};
	walk(blocks);
	return out;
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
	const isGm = roleIn(campaign, viewer) === 'gm';
	const base = `/c/${campaign.slug}`;
	return NAV_GROUPS.filter((g) => campaign.navGroups.includes(g.id))
		.map((g) => {
			const items: NavItem[] = g.kinds
				.map((k) => ({ kind: k as string, label: KINDS[k].label, icon: KINDS[k].icon as string, count: visible.filter((e) => e.kind === k).length, href: `${base}/k/${k}` }))
				// players see only destinations with something in them; GMs also see empty ones, to create the first entry
				.filter((i) => i.count > 0 || isGm);
			if (g.id === 'config') {
				const kits = data.propertyKits.filter((k) => k.campaignId === campaign.id && (isGm || k.visibility === 'members')).length;
				if (kits || isGm) items.push({ kind: 'kits', label: 'Property Kits', icon: 'kit', count: kits, href: `${base}/kits` });
			}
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
			updatedAt: e.updatedAt,
			relatesToFeature: !!campaign.featureId && e.id !== campaign.featureId && refIds(e.body).includes(campaign.featureId)
		}));
}

export interface CharacterRow {
	ref: EntryRef;
	title: string | null;
	player: string | null;
	summary: string;
}

export function characterRows(data: LedgerData, viewer: User, campaign: Campaign, role?: 'pc' | 'ally' | 'npc'): CharacterRow[] {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === 'character' && (!role || e.character?.role === role))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((e) => ({ ref: toRef(e), title: e.character?.title ?? null, player: userName(data, e.character?.playerId), summary: e.summary }));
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
	return chars.map((e) => ({ ref: toRef(e), title: e.character?.title ?? null }));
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

/** Campaign-scoped search. Only entries this viewer can see are considered, and GM notes are never searched. */
export function search(data: LedgerData, viewer: User, campaign: Campaign, q: string, limit = 20): SearchHit[] {
	const needle = q.trim().toLocaleLowerCase();
	if (!needle) return [];
	const scored: { score: number; hit: SearchHit }[] = [];
	const isGm = roleIn(campaign, viewer) === 'gm';
	const propText = new Map<string, string>();
	for (const p of data.properties) {
		if (p.campaignId !== campaign.id || (!isGm && p.visibility !== 'members') || typeof p.value !== 'string' || p.type === 'entry') continue;
		propText.set(p.entryId, (propText.get(p.entryId) ?? '') + ' ' + p.value);
	}
	for (const e of visibleEntries(data, viewer, campaign)) {
		const name = e.name.toLocaleLowerCase();
		const player = userName(data, e.character?.playerId);
		let score = 0;
		let matched: SearchHit['matched'] = 'text';
		if (name.startsWith(needle)) (score = 100), (matched = 'name');
		else if (name.split(/[\s“”"'-]+/).some((w) => w.startsWith(needle))) (score = 80), (matched = 'name');
		else if (name.includes(needle)) (score = 60), (matched = 'name');
		else if (player?.toLocaleLowerCase().split(' ').some((w) => w.startsWith(needle)) || player?.toLocaleLowerCase().includes(needle)) (score = 70), (matched = 'player');
		else if ((e.summary + ' ' + (e.tags ?? []).join(' ') + ' ' + (e.character?.title ?? '') + ' ' + (e.timeline?.type ?? '')).toLocaleLowerCase().includes(needle)) score = 20;
		else if (propText.get(e.id)?.toLocaleLowerCase().includes(needle)) score = 15;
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
		const player = userName(data, c.playerId);
		facts.push({ label: 'Player', value: player ?? (c.role === 'pc' ? 'Unassigned' : 'None (GM character)') });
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
		facts.push({ label: 'When', value: relativeDays(entry.event.day - (campaign.currentDay ?? 0)) });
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
		summary: entry.summary,
		body: renderDoc(data, viewer, campaign, entry.body),
		facts,
		eventDates,
		people,
		backlinks,
		sessionTrail,
		leftOpen: leftOpenView(data, viewer, campaign, entry),
		updatedAt: entry.updatedAt,
		editor: userName(data, entry.updatedBy),
		gmNote: gmNoteFor(data, viewer, campaign, entry),
		bookmarked: data.bookmarks.some((b) => b.userId === viewer.id && b.entryId === entry.id),
		isGm: roleIn(campaign, viewer) === 'gm'
	};
}

export function listByKind(data: LedgerData, viewer: User, campaign: Campaign, kind: EntryKind) {
	return visibleEntries(data, viewer, campaign)
		.filter((e) => e.kind === kind)
		.sort((a, b) => (kind === 'session' ? (b.session?.number ?? 0) - (a.session?.number ?? 0) : a.name.localeCompare(b.name)))
		.map((e) => ({ ref: toRef(e), summary: e.summary, player: userName(data, e.character?.playerId), title: e.character?.title ?? null }));
}

// ---------- sessions: trail, "Left open", "Previously on" ----------

function newestSessionFirst(a: Entry, b: Entry): number {
	return (b.session?.playedOn ?? '').localeCompare(a.session?.playedOn ?? '') || (b.session?.number ?? 0) - (a.session?.number ?? 0);
}

/** Whether this viewer may read the session's Left open line (players only when it is shared). */
function canSeeLeftOpen(viewer: User, campaign: Campaign, entry: Entry): boolean {
	const lo = entry.session?.leftOpen;
	return !!lo && canView(viewer, campaign, entry) && (lo.visibility === 'members' || roleIn(campaign, viewer) === 'gm');
}

/** Ids an entry links to that this viewer can know about: its text, plus a Left open line they may read. */
function mentionIds(viewer: User, campaign: Campaign, e: Entry): string[] {
	const ids = refIds(e.body);
	const lo = e.session?.leftOpen;
	if (lo && canSeeLeftOpen(viewer, campaign, e)) {
		if (lo.knownById) ids.push(lo.knownById);
		if (lo.followUpAtId) ids.push(lo.followUpAtId);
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
