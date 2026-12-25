import { dateFor, toCampaignDay, validateDate } from '#lib/calendar';
import { KINDS, MARKER_ICONS } from '#lib/nav';
import { doc } from '#lib/richtext';
import { eraForYear, sortElements, sortEras } from '#lib/timeline';
import type { Campaign, Entry, EntryKind, EntryRef, LedgerData, RichBlock, TimelineElement, TimelineEra, User, Visibility } from '#lib/types';
import { entryById, canEnter, canView, everyoneSeesEntry, inScope, isPublicViewer, mayEdit, rowScope, seesHidden } from './access';
import { entryPath } from './entries';
import { newId } from './relations';
import { db, mutate } from './store';
import { emit } from './webhooks';
import { renderDoc, toRef } from './views';
import { editorLookup, withIdLinks, withNameLinks } from './identifiers';

// Timelines: eras and elements, their visibility, the view model for the
// central-axis page, and mutation services.

/** An era or element follows its timeline: GM-only ones need View GM-only Content there. */
export function canSeeTimelineRow(viewer: User, campaign: Campaign, row: { worldId: string; campaignId: string | null; visibility: Visibility; timelineId: string }) {
	if (!inScope(row, campaign) || !canEnter(campaign, viewer)) return false;
	if (row.visibility === 'members') return true;
	const tl = entryById(db(), row.timelineId);
	return !!tl && seesHidden(viewer, campaign, tl);
}

function timelineEntry(data: LedgerData, viewer: User, campaign: Campaign, id: string): Entry | null {
	const e = data.entries.find((x) => x.id === id);
	return e && e.kind === 'timeline' && canView(viewer, campaign, e) ? e : null;
}

export interface TimelineElementView {
	id: string;
	name: string;
	description: RichBlock[];
	descriptionSource: string | null;
	year: number | null;
	yearLabel: string;
	calendarLabel: string | null;
	calendarDate: TimelineElement['calendarDate'];
	color: string | null;
	icon: string | null;
	gmOnly: boolean;
	ref: EntryRef | 'removed' | null;
	linkedKind: EntryKind | null;
	tags: string[];
	eraId: string | null;
	dateLabel: string;
}

export interface TimelineEraView {
	id: string | null;
	name: string;
	abbreviation: string;
	description: RichBlock[];
	descriptionSource: string | null;
	startYear: number | null;
	endYear: number | null;
	range: string;
	color: string | null;
	icon: string | null;
	gmOnly: boolean;
	sort: 'auto' | 'manual';
	elements: TimelineElementView[];
}

function rangeLabel(e: Pick<TimelineEra, 'startYear' | 'endYear'>): string {
	if (e.startYear === null && e.endYear === null) return '';
	if (e.endYear === null) return `${e.startYear} onward`;
	if (e.startYear === null) return `until ${e.endYear}`;
	return e.startYear === e.endYear ? `${e.startYear}` : `${e.startYear}–${e.endYear}`;
}

export function timelineView(data: LedgerData, viewer: User, campaign: Campaign, timelineId: string) {
	const tl = timelineEntry(data, viewer, campaign, timelineId);
	if (!tl) return null;
	const isGm = mayEdit(viewer, campaign, tl);
	let lookup: ReturnType<typeof editorLookup> | undefined;
	const editable = (md: string) => withNameLinks(data, viewer, campaign, md, (lookup ??= editorLookup(data, viewer, campaign)));
	const eras = sortEras(data.timelineEras.filter((e) => e.timelineId === tl.id && canSeeTimelineRow(viewer, campaign, e)));
	const hiddenEras = new Set(data.timelineEras.filter((e) => e.timelineId === tl.id && !canSeeTimelineRow(viewer, campaign, e)).map((e) => e.id));

	const elementView = (el: TimelineElement, era: TimelineEra | null): TimelineElementView | null => {
		const target = el.entryId ? data.entries.find((e) => e.id === el.entryId) : null;
		// an element about an entry the viewer can't see would give it away
		if (target && !target.deletedAt && !canView(viewer, campaign, target)) return null;
		if (el.entryId && isPublicViewer(viewer) && (!target || target.deletedAt)) return null;
		const ref = target ? (canView(viewer, campaign, target) ? toRef(target) : 'removed') : null;
		let calendarLabel: string | null = null;
		if (el.calendarDate) {
			const cal = data.entries.find((e) => e.id === el.calendarDate!.calendarId);
			if (cal?.calendar && canView(viewer, campaign, cal) && !validateDate(cal.calendar, el.calendarDate)) calendarLabel = `${dateFor(cal.calendar, toCampaignDay(cal.calendar, el.calendarDate)).label} · ${cal.name}`;
		}
		const yearLabel = el.dateLabel || (el.year !== null ? `${el.year}${era?.abbreviation ? ` ${era.abbreviation}` : ''}` : '');
		return {
			id: el.id,
			name: el.name,
			description: el.description ? renderDoc(data, viewer, campaign, doc(el.description), seesHidden(viewer, campaign, tl)) : [],
			descriptionSource: isGm ? editable(el.description) : null,
			year: el.year,
			yearLabel,
			calendarLabel,
			calendarDate: isGm ? el.calendarDate : null,
			color: el.color ?? era?.color ?? null,
			icon: el.icon ?? null,
			gmOnly: el.visibility === 'gm',
			ref,
			linkedKind: ref && ref !== 'removed' ? ref.kind : null,
			tags: ref && ref !== 'removed' && target ? (target.tags ?? []) : [],
			eraId: el.eraId,
			dateLabel: el.dateLabel
		};
	};

	const all = data.timelineElements.filter((x) => x.timelineId === tl.id && canSeeTimelineRow(viewer, campaign, x) && !(x.eraId && hiddenEras.has(x.eraId)));
	const groups: TimelineEraView[] = eras.map((era) => ({
		id: era.id,
		name: era.name,
		abbreviation: era.abbreviation,
		description: era.description ? renderDoc(data, viewer, campaign, doc(era.description), seesHidden(viewer, campaign, tl)) : [],
		descriptionSource: isGm ? editable(era.description) : null,
		startYear: era.startYear,
		endYear: era.endYear,
		range: rangeLabel(era),
		color: era.color,
		icon: era.icon,
		gmOnly: era.visibility === 'gm',
		sort: era.sort,
		elements: sortElements(all.filter((x) => x.eraId === era.id), era.sort)
			.map((x) => elementView(x, era))
			.filter((x): x is TimelineElementView => !!x)
	}));
	const loose = sortElements(all.filter((x) => !x.eraId || !eras.some((e) => e.id === x.eraId)))
		.map((x) => elementView(x, null))
		.filter((x): x is TimelineElementView => !!x);
	if (loose.length || (isGm && !eras.length)) groups.push({ id: null, name: eras.length ? 'Outside any era' : 'Events', abbreviation: '', description: [], descriptionSource: null, startYear: null, endYear: null, range: '', color: null, icon: null, gmOnly: false, sort: 'auto', elements: loose });

	const elements = groups.flatMap((g) => g.elements);
	const kinds = [...new Set(elements.map((e) => e.linkedKind).filter((k): k is EntryKind => !!k))].map((k) => ({ kind: k, label: KINDS[k].label }));
	const tags = [...new Set(elements.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b));
	return {
		ref: toRef(tl),
		type: tl.timeline?.type ?? '',
		related: (tl.timeline?.relatedIds ?? []).map((id) => data.entries.find((e) => e.id === id)).filter((e): e is Entry => !!e && canView(viewer, campaign, e)).map(toRef),
		groups,
		count: elements.length,
		filters: { kinds, tags },
		canEdit: isGm
	};
}

/** Timelines that mention an entry through an element, for backlinks. */
export function timelineBacklinkIds(data: LedgerData, viewer: User, campaign: Campaign, targetId: string): string[] {
	return [
		...new Set(
			data.timelineElements
				.filter((x) => x.entryId === targetId && canSeeTimelineRow(viewer, campaign, x))
				.map((x) => x.timelineId)
		)
	];
}

/** Timeline elements that link to an entry, shown on that entry's page. */
export function timelineMentions(data: LedgerData, viewer: User, campaign: Campaign, targetId: string) {
	return data.timelineElements
		.filter((x) => x.entryId === targetId && canSeeTimelineRow(viewer, campaign, x))
		.map((x) => ({ el: x, tl: data.entries.find((e) => e.id === x.timelineId) }))
		.filter((r): r is { el: TimelineElement; tl: Entry } => !!r.tl && canView(viewer, campaign, r.tl))
		.filter((r) => {
			const era = r.el.eraId ? data.timelineEras.find((e) => e.id === r.el.eraId) : null;
			return !era || canSeeTimelineRow(viewer, campaign, era);
		})
		.map((r) => ({ id: r.el.id, name: r.el.name, year: r.el.dateLabel || (r.el.year !== null ? String(r.el.year) : ''), timeline: toRef(r.tl) }));
}

// ---------- forms ----------

const str = (form: FormData, k: string) => String(form.get(k) ?? '').trim();
const optInt = (form: FormData, k: string): number | null | 'bad' => {
	const v = str(form, k);
	if (v === '') return null;
	const n = Number(v);
	return Number.isInteger(n) && Math.abs(n) <= 2_000_000_000 ? n : 'bad';
};
const color = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : null);
const icon = (v: string) => ((MARKER_ICONS as string[]).includes(v) ? v : null);

type EraInput = Pick<TimelineEra, 'name' | 'abbreviation' | 'description' | 'startYear' | 'endYear' | 'color' | 'icon' | 'visibility'>;

export function readEraForm(form: FormData): EraInput | { error: string } {
	const name = str(form, 'name').replace(/\s+/g, ' ').slice(0, 100);
	if (!name) return { error: 'Give the era a name.' };
	const startYear = optInt(form, 'startYear');
	const endYear = optInt(form, 'endYear');
	if (startYear === 'bad' || endYear === 'bad') return { error: 'Years must be whole numbers.' };
	if (startYear !== null && endYear !== null && endYear < startYear) return { error: 'The era ends before it starts.' };
	return { name, abbreviation: str(form, 'abbreviation').slice(0, 12), description: str(form, 'description').slice(0, 4000), startYear, endYear, color: color(str(form, 'color')), icon: icon(str(form, 'icon')), visibility: str(form, 'visibility') === 'gm' ? 'gm' : 'members' };
}

type ElementInput = Pick<TimelineElement, 'name' | 'description' | 'year' | 'dateLabel' | 'eraId' | 'entryId' | 'calendarDate' | 'color' | 'icon' | 'visibility'>;

export function readElementForm(data: LedgerData, viewer: User, campaign: Campaign, timelineId: string, form: FormData): ElementInput | { error: string } {
	const entryId = str(form, 'entryId') || null;
	const target = entryId ? data.entries.find((e) => e.id === entryId) : null;
	if (entryId && (!target || !canView(viewer, campaign, target))) return { error: 'Pick an entry from this campaign.' };
	const name = str(form, 'name').replace(/\s+/g, ' ').slice(0, 140) || target?.name || '';
	if (!name) return { error: 'Give the element a name, or link it to an entry.' };
	const year = optInt(form, 'year');
	if (year === 'bad') return { error: 'The year must be a whole number.' };
	const eras = data.timelineEras.filter((e) => e.timelineId === timelineId);
	let eraId = str(form, 'eraId') || null;
	if (eraId === 'auto') eraId = year !== null ? (eraForYear(eras, year)?.id ?? null) : null;
	if (eraId && !eras.some((e) => e.id === eraId)) return { error: 'Pick one of this timeline’s eras.' };
	let calendarDate: TimelineElement['calendarDate'] = null;
	const calId = str(form, 'calendarId');
	if (calId) {
		const cal = data.entries.find((e) => e.id === calId && e.calendar && canView(viewer, campaign, e));
		if (!cal) return { error: 'Pick a calendar from this campaign.' };
		const d = { year: Number(str(form, 'calYear')), month: Number(str(form, 'calMonth')), day: Number(str(form, 'calDay')) };
		const err = validateDate(cal.calendar!, d);
		if (err) return { error: `Calendar date: ${err}` };
		calendarDate = { calendarId: cal.id, ...d };
	}
	return { name, description: str(form, 'description').slice(0, 4000), year, dateLabel: str(form, 'dateLabel').slice(0, 60), eraId, entryId, calendarDate, color: color(str(form, 'color')), icon: icon(str(form, 'icon')), visibility: str(form, 'visibility') === 'gm' ? 'gm' : 'members' };
}

// ---------- mutations ----------

function emitTimeline(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, visibility: Visibility, details: Record<string, string>) {
	const tl = data.entries.find((e) => e.id === timelineId)!;
	emit({
		campaignId: campaign.id,
		event: 'timeline.updated',
		actorId: viewer.id,
		subject: { type: 'timeline', id: tl.id, name: tl.name, kind: 'timeline', path: entryPath(campaign, tl), visibility: visibility === 'gm' || !everyoneSeesEntry(tl) ? 'gm' : 'members', tags: tl.tags ?? [] },
		details
	});
}

export function saveEra(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, id: string | null, input: EraInput): string | null {
	input = { ...input, description: withIdLinks(data, viewer, campaign, input.description) };
	const saved = mutate((d) => {
		if (id) {
			const era = d.timelineEras.find((e) => e.id === id && e.timelineId === timelineId);
			if (!era) return null;
			Object.assign(era, input);
			return era.id;
		}
		const siblings = sortEras(d.timelineEras.filter((e) => e.timelineId === timelineId));
		// place a new era by its starting year among the existing ones
		let at = siblings.length;
		if (input.startYear !== null) {
			const i = siblings.findIndex((e) => e.startYear !== null && e.startYear > input.startYear!);
			if (i >= 0) at = i;
		}
		const tl = d.entries.find((e) => e.id === timelineId)!;
		const era: TimelineEra = { id: newId('era'), worldId: tl.worldId, campaignId: tl.campaignId, timelineId, ...input, order: at, sort: 'auto' };
		siblings.splice(at, 0, era);
		siblings.forEach((e, i) => (e.order = i));
		d.timelineEras.push(era);
		return era.id;
	});
	if (saved) emitTimeline(data, campaign, viewer, timelineId, input.visibility, { change: id ? 'era updated' : 'era added', era: input.name });
	return saved;
}

/** Remove an era. Its elements are kept and move to "Outside any era". */
export function deleteEra(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, id: string): boolean {
	const era = data.timelineEras.find((e) => e.id === id && e.timelineId === timelineId);
	if (!era) return false;
	mutate((d) => {
		d.timelineEras = d.timelineEras.filter((e) => e.id !== id);
		for (const el of d.timelineElements) if (el.eraId === id) el.eraId = null;
	});
	emitTimeline(data, campaign, viewer, timelineId, era.visibility, { change: 'era removed', era: era.name });
	return true;
}

export function reorderEras(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, ids: string[]) {
	mutate((d) => {
		const mine = sortEras(d.timelineEras.filter((e) => e.timelineId === timelineId));
		const pos = new Map(ids.map((id, i) => [id, i]));
		mine.sort((a, b) => (pos.get(a.id) ?? 1e9 + a.order) - (pos.get(b.id) ?? 1e9 + b.order)).forEach((e, i) => (e.order = i));
	});
	emitTimeline(data, campaign, viewer, timelineId, 'members', { change: 'eras reordered' });
}

export function saveElement(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, id: string | null, input: ElementInput): string | null {
	input = { ...input, description: withIdLinks(data, viewer, campaign, input.description) };
	const now = new Date().toISOString();
	const saved = mutate((d) => {
		if (id) {
			const el = d.timelineElements.find((e) => e.id === id && e.timelineId === timelineId);
			if (!el) return null;
			Object.assign(el, input, { updatedAt: now });
			return el.id;
		}
		const order = d.timelineElements.filter((e) => e.timelineId === timelineId).reduce((m, e) => Math.max(m, e.order), -1) + 1;
		const el: TimelineElement = { id: newId('tle'), ...rowScope(d, timelineId, input.entryId), timelineId, ...input, order, createdAt: now, updatedAt: now };
		d.timelineElements.push(el);
		return el.id;
	});
	if (saved) emitTimeline(data, campaign, viewer, timelineId, input.visibility, { change: id ? 'element updated' : 'element added', element: input.name });
	return saved;
}

export function deleteElement(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, id: string): boolean {
	const el = data.timelineElements.find((e) => e.id === id && e.timelineId === timelineId);
	if (!el) return false;
	mutate((d) => (d.timelineElements = d.timelineElements.filter((e) => e.id !== id)));
	emitTimeline(data, campaign, viewer, timelineId, el.visibility, { change: 'element removed', element: el.name });
	return true;
}

/**
 * Manual override: store the dragged order for one era (or the loose group,
 * eraId null). Elements dragged in from another era move into this one. The
 * era switches to manual order until "Sort by year" puts it back.
 */
export function reorderElements(data: LedgerData, campaign: Campaign, viewer: User, timelineId: string, eraId: string | null, ids: string[]) {
	if (eraId && !data.timelineEras.some((e) => e.id === eraId && e.timelineId === timelineId)) return false;
	mutate((d) => {
		ids.forEach((id, i) => {
			const el = d.timelineElements.find((e) => e.id === id && e.timelineId === timelineId);
			if (el) {
				el.eraId = eraId;
				el.order = i;
			}
		});
		const era = eraId ? d.timelineEras.find((e) => e.id === eraId) : null;
		if (era) era.sort = 'manual';
	});
	emitTimeline(data, campaign, viewer, timelineId, 'members', { change: 'elements reordered' });
	return true;
}

export function setEraSort(timelineId: string, eraId: string, sort: 'auto' | 'manual') {
	return mutate((d) => {
		const era = d.timelineEras.find((e) => e.id === eraId && e.timelineId === timelineId);
		if (era) era.sort = sort;
		return !!era;
	});
}
