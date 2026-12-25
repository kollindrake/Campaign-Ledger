import { isMaster } from './auth/roles';
import { addMonths, addYears, dateFor, daysInMonth, monthGrid, moonPhase, partsFor, relativeDays, seasonFor, toCampaignDay, validateDate } from '#lib/calendar';
import { occurrences } from '#lib/reminders';
import type { CalendarDateParts, CalendarDetail, Campaign, Entry, EntryRef, LedgerData, Reminder, ReminderRecurrence, User, Visibility } from '#lib/types';
import { canView, everyoneSeesEntry, inScope, isMember, mayEdit, seesHidden, visibleEntries } from './access';
import { entryPath } from './entries';
import { newId } from './relations';
import { db, mutate } from './store';
import { emit } from './webhooks';
import { toRef } from './views';

// Calendar views, reminders, parent calendars and day advancement.
//
// Everything is expressed in campaign days, so an event or reminder shows up
// on the right square of every calendar, whichever calendar it was written in.
// Recurring reminders are expanded only for the range on screen.

const MAX_RANGE = 800; // days computed for one view at most

export function presentDay(campaign: Campaign, c: CalendarDetail): number {
	return c.currentDay ?? campaign.currentDay ?? 0;
}

function calendarEntry(data: LedgerData, viewer: User, campaign: Campaign, id: string): Entry | null {
	const e = data.entries.find((x) => x.id === id);
	return e?.calendar && canView(viewer, campaign, e) ? e : null;
}

/** This calendar, then its parent, grandparent … (stopping at a loop or a calendar the viewer can't see). */
export function calendarChain(data: LedgerData, viewer: User, campaign: Campaign, cal: Entry): Entry[] {
	const chain: Entry[] = [cal];
	let next = cal.calendar?.parentId;
	while (next && chain.length < 20 && !chain.some((c) => c.id === next)) {
		const p = calendarEntry(data, viewer, campaign, next);
		if (!p) break;
		chain.push(p);
		next = p.calendar?.parentId;
	}
	return chain;
}

export function canSeeReminder(data: LedgerData, viewer: User, campaign: Campaign, r: Reminder): boolean {
	if (r.campaignId !== campaign.id) return false;
	// reminders are for members: the public site shows none
	if (!isMember(campaign, viewer)) return false;
	const cal = calendarEntry(data, viewer, campaign, r.calendarId);
	if (!cal || (r.visibility !== 'members' && !seesHidden(viewer, campaign, cal))) return false;
	// a reminder about an entry the viewer can't see would give the entry away
	if (r.entryId) {
		const e = data.entries.find((x) => x.id === r.entryId);
		if (e && !e.deletedAt && !canView(viewer, campaign, e)) return false;
	}
	return true;
}

export interface CalendarItem {
	key: string;
	type: 'reminder' | 'event';
	id: string;
	title: string;
	description: string;
	start: number;
	end: number;
	color: string | null;
	gmOnly: boolean;
	recurrence: ReminderRecurrence | null;
	/** the entry it is about (reminders) or the event entry itself */
	ref: EntryRef | 'removed' | null;
	/** set when shown from a parent calendar */
	inheritedFrom: EntryRef | null;
	calendarId: string;
}

/** Reminders and events that touch [from, to] on this calendar, for this viewer. */
export function itemsInRange(data: LedgerData, viewer: User, campaign: Campaign, cal: Entry, from: number, to: number): CalendarItem[] {
	to = Math.min(to, from + MAX_RANGE);
	const items: CalendarItem[] = [];
	for (const [depth, source] of calendarChain(data, viewer, campaign, cal).entries()) {
		for (const r of data.reminders.filter((x) => x.calendarId === source.id)) {
			if (!canSeeReminder(data, viewer, campaign, r)) continue;
			const target = r.entryId ? data.entries.find((e) => e.id === r.entryId) : null;
			const ref = target ? (canView(viewer, campaign, target) ? toRef(target) : 'removed') : null;
			for (const o of occurrences(source.calendar!, r, from, to))
				items.push({ key: `${r.id}@${o.start}`, type: 'reminder', id: r.id, title: r.title, description: r.description, start: o.start, end: o.end, color: r.color, gmOnly: r.visibility === 'gm', recurrence: r.recurrence, ref, inheritedFrom: depth ? toRef(source) : null, calendarId: source.id });
		}
	}
	for (const e of visibleEntries(data, viewer, campaign)) {
		if (e.kind !== 'event' || !e.event?.calendarIds.includes(cal.id) || e.event.day < from || e.event.day > to) continue;
		items.push({ key: `${e.id}@${e.event.day}`, type: 'event', id: e.id, title: e.name, description: e.summary, start: e.event.day, end: e.event.day, color: null, gmOnly: e.visibility === 'gm', recurrence: null, ref: toRef(e), inheritedFrom: null, calendarId: cal.id });
	}
	return items.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}

function dayInfo(c: CalendarDetail, day: number) {
	const d = dateFor(c, day);
	return { label: d.label, weekday: d.weekday, season: seasonFor(c, d)?.name ?? null, moons: (c.moons ?? []).map((m) => moonPhase(m, day)) };
}

export function calendarMonth(data: LedgerData, viewer: User, campaign: Campaign, calendarId: string, year?: number, month?: number) {
	const cal = calendarEntry(data, viewer, campaign, calendarId);
	if (!cal) return null;
	const c = cal.calendar!;
	const today = presentDay(campaign, c);
	const at = year !== undefined && month !== undefined && !validateDate(c, { year, month, day: 1 }) ? { year, month } : partsFor(c, today);
	const grid = monthGrid(c, at.year, at.month);
	const items = itemsInRange(data, viewer, campaign, cal, grid.firstDay, grid.lastDay);
	const season = seasonFor(c, { monthIndex: at.month - 1, day: 1 });
	return {
		ref: toRef(cal),
		year: at.year,
		month: at.month,
		monthName: c.months[at.month - 1].name,
		title: `${c.months[at.month - 1].name} ${at.year}${c.suffix ? ` ${c.suffix}` : ''}`,
		weekdays: grid.weekdays,
		weeks: grid.weeks.map((w) =>
			w.map((cell) =>
				cell
					? {
							day: cell.day,
							campaignDay: cell.campaignDay,
							today: cell.campaignDay === today,
							moons: (c.moons ?? []).map((m) => moonPhase(m, cell.campaignDay)).filter((p) => p.index === 0 || p.index === 4),
							items: items.filter((i) => i.start <= cell.campaignDay && i.end >= cell.campaignDay)
						}
					: null
			)
		),
		season: season?.name ?? null,
		prev: addMonths(c, at.year, at.month, -1),
		next: addMonths(c, at.year, at.month, 1),
		prevYear: addYears(c, at.year, -1),
		nextYear: addYears(c, at.year, 1),
		today: { ...dayInfo(c, today), parts: partsFor(c, today), offsetFromCampaign: today - (campaign.currentDay ?? 0) }
	};
}

export function calendarYear(data: LedgerData, viewer: User, campaign: Campaign, calendarId: string, year?: number) {
	const cal = calendarEntry(data, viewer, campaign, calendarId);
	if (!cal) return null;
	const c = cal.calendar!;
	const today = presentDay(campaign, c);
	const y = year !== undefined && !validateDate(c, { year, month: 1, day: 1 }) ? year : partsFor(c, today).year;
	const first = toCampaignDay(c, { year: y, month: 1, day: 1 });
	const last = toCampaignDay(c, { year: y, month: c.months.length, day: daysInMonth(c, y, c.months.length) });
	const items = itemsInRange(data, viewer, campaign, cal, first, last);
	return {
		ref: toRef(cal),
		year: y,
		title: `${y}${c.suffix ? ` ${c.suffix}` : ''}`,
		months: c.months.map((m, i) => {
			const g = monthGrid(c, y, i + 1);
			return {
				month: i + 1,
				name: m.name,
				season: seasonFor(c, { monthIndex: i, day: 1 })?.name ?? null,
				weekdays: g.weekdays.map((w) => w.slice(0, 2)),
				weeks: g.weeks.map((w) => w.map((cell) => (cell ? { day: cell.day, today: cell.campaignDay === today, count: items.filter((it) => it.start <= cell.campaignDay && it.end >= cell.campaignDay).length } : null))),
				items: items.filter((it) => it.start <= g.lastDay && it.end >= g.firstDay).length
			};
		}),
		prevYear: addYears(c, y, -1),
		nextYear: addYears(c, y, 1)
	};
}

export function agenda(data: LedgerData, viewer: User, campaign: Campaign, calendarId: string, fromDay?: number, days = 60) {
	const cal = calendarEntry(data, viewer, campaign, calendarId);
	if (!cal) return null;
	const c = cal.calendar!;
	const today = presentDay(campaign, c);
	const from = fromDay ?? today;
	const to = from + Math.min(days, MAX_RANGE);
	return {
		ref: toRef(cal),
		from,
		to,
		fromLabel: dateFor(c, from).label,
		toLabel: dateFor(c, to).label,
		items: itemsInRange(data, viewer, campaign, cal, from, to).map((i) => ({ ...i, date: dateFor(c, i.start).label, weekday: dateFor(c, i.start).weekday, endDate: i.end > i.start ? dateFor(c, i.end).label : null, relative: relativeDays(i.start - today) }))
	};
}

/** Upcoming items for the dashboard: today first, then the next `days` days. */
export function upcoming(data: LedgerData, viewer: User, campaign: Campaign, calendarId: string, days = 30, limit = 5) {
	const a = agenda(data, viewer, campaign, calendarId, undefined, days);
	if (!a) return null;
	const today = a.from;
	return {
		today: a.items.filter((i) => i.start <= today && i.end >= today),
		next: a.items.filter((i) => i.start > today).slice(0, limit)
	};
}

// ---------- reminders ----------

const str = (form: FormData, k: string) => String(form.get(k) ?? '').trim();
const num = (form: FormData, k: string) => (str(form, k) === '' ? NaN : Number(str(form, k)));

export type ReminderInput = Omit<Reminder, 'id' | 'worldId' | 'campaignId' | 'createdAt' | 'updatedAt' | 'updatedBy'>;

export function readReminderForm(data: LedgerData, viewer: User, campaign: Campaign, form: FormData): ReminderInput | { error: string } {
	const cal = calendarEntry(data, viewer, campaign, str(form, 'calendarId'));
	if (!cal) return { error: 'Pick a calendar.' };
	const title = str(form, 'title').replace(/\s+/g, ' ').slice(0, 120);
	if (!title) return { error: 'Give the reminder a title.' };
	const start: CalendarDateParts = { year: num(form, 'year'), month: num(form, 'month'), day: num(form, 'day') };
	const err = validateDate(cal.calendar!, start);
	if (err) return { error: `Start: ${err}` };
	let end: CalendarDateParts | null = null;
	if (str(form, 'endYear') || str(form, 'endMonth') || str(form, 'endDay')) {
		end = { year: num(form, 'endYear'), month: num(form, 'endMonth'), day: num(form, 'endDay') };
		const e2 = validateDate(cal.calendar!, end);
		if (e2) return { error: `End: ${e2}` };
		if (toCampaignDay(cal.calendar!, end) < toCampaignDay(cal.calendar!, start)) return { error: 'The end comes before the start.' };
	}
	const recurrence = (['none', 'yearly', 'monthly', 'weekly'] as const).find((r) => r === str(form, 'recurrence')) ?? 'none';
	const entryId = str(form, 'entryId') || null;
	if (entryId) {
		const t = data.entries.find((e) => e.id === entryId);
		if (!t || !canView(viewer, campaign, t)) return { error: 'Pick an entry from this campaign.' };
	}
	const color = /^#[0-9a-f]{6}$/i.test(str(form, 'color')) ? str(form, 'color') : null;
	const visibility: Visibility = str(form, 'visibility') === 'gm' ? 'gm' : 'members';
	return { calendarId: cal.id, title, description: str(form, 'description').slice(0, 1000), start, end, entryId, recurrence, color, visibility };
}

function reminderEvent(data: LedgerData, campaign: Campaign, r: Reminder) {
	const target = r.entryId ? data.entries.find((e) => e.id === r.entryId) : null;
	const cal = data.entries.find((e) => e.id === r.calendarId)!;
	const subject = target ?? cal;
	const visibility: Visibility = r.visibility === 'members' && everyoneSeesEntry(subject) && everyoneSeesEntry(cal) ? 'members' : 'gm';
	return { type: 'reminder', id: r.id, name: `${r.title} (${subject.name})`, kind: subject.kind, path: entryPath(campaign, cal), visibility, tags: subject.tags ?? [] };
}

export function createReminder(data: LedgerData, campaign: Campaign, viewer: User, input: ReminderInput): Reminder {
	const now = new Date().toISOString();
	const r: Reminder = { id: newId('rem'), worldId: campaign.worldId, campaignId: campaign.id, ...input, createdAt: now, updatedAt: now, updatedBy: viewer.id };
	mutate((d) => d.reminders.push(r));
	emit({ campaignId: campaign.id, event: 'reminder.created', actorId: viewer.id, subject: reminderEvent(data, campaign, r), details: { recurrence: r.recurrence } });
	return r;
}

export function updateReminder(campaign: Campaign, viewer: User, id: string, input: ReminderInput): boolean {
	return mutate((d) => {
		const r = d.reminders.find((x) => x.id === id && x.campaignId === campaign.id);
		if (!r) return false;
		Object.assign(r, input, { updatedAt: new Date().toISOString(), updatedBy: viewer.id });
		return true;
	});
}

/** Delete a reminder, but only from its own calendar: an inherited reminder can't be removed from a child calendar's page. */
export function deleteReminder(campaign: Campaign, id: string, fromCalendarId: string | null): boolean {
	return mutate((d) => {
		const r = d.reminders.find((x) => x.id === id && x.campaignId === campaign.id);
		if (!r || (fromCalendarId && r.calendarId !== fromCalendarId)) return false;
		d.reminders = d.reminders.filter((x) => x.id !== id);
		return true;
	});
}

export function remindersAbout(data: LedgerData, viewer: User, campaign: Campaign, entryId: string) {
	return data.reminders
		.filter((r) => r.entryId === entryId && canSeeReminder(data, viewer, campaign, r))
		.map((r) => {
			const cal = data.entries.find((e) => e.id === r.calendarId)!;
			const c = cal.calendar!;
			const today = presentDay(campaign, c);
			const next = occurrences(c, r, today, today + 800)[0];
			const startLabel = validateDate(c, r.start) ? 'date no longer in this calendar' : dateFor(c, toCampaignDay(c, r.start)).label;
			return { id: r.id, title: r.title, calendar: toRef(cal), recurrence: r.recurrence, start: startLabel, next: next ? { date: dateFor(c, next.start).label, relative: relativeDays(next.start - today) } : null, gmOnly: r.visibility === 'gm', color: r.color };
		});
}

// ---------- advancing the date ----------

function emitAdvanced(campaign: Campaign, actorId: string, cal: Entry, days: number) {
	const c = cal.calendar!;
	emit({
		campaignId: campaign.id,
		event: 'calendar.advanced',
		actorId,
		subject: { type: 'calendar', id: cal.id, name: cal.name, kind: 'calendar', path: entryPath(campaign, cal), visibility: cal.visibility, tags: cal.tags ?? [] },
		details: { days, date: dateFor(c, presentDay(campaign, c)).label }
	});
}

/**
 * Move a calendar's present date. A calendar that follows the campaign day
 * moves the campaign day, so every synchronised calendar moves with it; one
 * with its own present date moves alone.
 */
export function advanceCalendar(data: LedgerData, campaign: Campaign, viewer: User, calendarId: string, days: number): { ok: true; synced: boolean } | { error: string } {
	if (!Number.isInteger(days) || days === 0 || Math.abs(days) > 100_000) return { error: 'Advance by a whole number of days.' };
	const cal = calendarEntry(data, viewer, campaign, calendarId);
	if (!cal || !mayEdit(viewer, campaign, cal)) return { error: 'You need Edit Entries on this calendar to change the date.' };
	const synced = cal.calendar!.currentDay == null;
	mutate((d) => {
		if (synced) {
			const c = d.campaigns.find((x) => x.id === campaign.id)!;
			c.currentDay = (c.currentDay ?? 0) + days;
		} else {
			const e = d.entries.find((x) => x.id === cal.id)!;
			e.calendar!.currentDay = (e.calendar!.currentDay ?? 0) + days;
		}
	});
	emitAdvanced(campaign, viewer.id, data.entries.find((e) => e.id === cal.id)!, days);
	return { ok: true, synced };
}

/** Set the calendar's present date to a date in that calendar. */
export function setCalendarDate(data: LedgerData, campaign: Campaign, viewer: User, calendarId: string, date: CalendarDateParts) {
	const cal = calendarEntry(data, viewer, campaign, calendarId);
	if (!cal || !mayEdit(viewer, campaign, cal)) return { error: 'You need Edit Entries on this calendar to change the date.' };
	const err = validateDate(cal.calendar!, date);
	if (err) return { error: err };
	const target = toCampaignDay(cal.calendar!, date);
	const current = presentDay(campaign, cal.calendar!);
	if (target === current) return { ok: true as const, synced: cal.calendar!.currentDay == null };
	return advanceCalendar(data, campaign, viewer, calendarId, target - current);
}

const utcDate = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);

/**
 * Automatic advancement: one fictional day per real day at midnight UTC, for
 * calendars where the GM switched it on. Missed days (downtime, restarts) are
 * caught up on the next run; the last advancement date is stored with the
 * calendar so running twice never advances twice. Calendars that follow the
 * campaign day share one advancement per campaign.
 */
export function runAutoAdvance(now = new Date()): { campaignId: string; calendarId: string; days: number }[] {
	const today = utcDate(now);
	const moved: { campaignId: string; calendarId: string; days: number }[] = [];
	mutate((d) => {
		for (const campaign of d.campaigns) {
			const cals = d.entries.filter((e) => inScope(e, campaign) && !e.deletedAt && e.calendar?.autoAdvance?.enabled);
			let syncedDays = 0;
			let syncedCal: Entry | null = null;
			for (const e of cals) {
				const a = e.calendar!.autoAdvance!;
				if (!a.lastAdvancedOn) {
					a.lastAdvancedOn = today; // start counting from today
					continue;
				}
				const n = daysBetween(a.lastAdvancedOn, today);
				if (n <= 0) continue;
				a.lastAdvancedOn = today;
				if (e.calendar!.currentDay == null) {
					if (n > syncedDays) (syncedDays = n), (syncedCal = e);
				} else {
					e.calendar!.currentDay += n;
					moved.push({ campaignId: campaign.id, calendarId: e.id, days: n });
				}
			}
			if (syncedDays && syncedCal) {
				campaign.currentDay = (campaign.currentDay ?? 0) + syncedDays;
				moved.push({ campaignId: campaign.id, calendarId: syncedCal.id, days: syncedDays });
			}
		}
	});
	for (const m of moved) {
		const campaign = db().campaigns.find((c) => c.id === m.campaignId)!;
		const cal = db().entries.find((e) => e.id === m.calendarId)!;
		// nobody pressed a button: it is recorded as the Master User
		emitAdvanced(campaign, db().users.find(isMaster)?.id ?? 'system', cal, m.days);
	}
	return moved;
}

let lastCheck = 0;
/** Cheap enough to call on every request: runs the advancement check at most once a minute. */
export function autoAdvanceTick(now = Date.now()) {
	if (now - lastCheck < 60_000) return;
	lastCheck = now;
	try {
		const due = db().entries.some((e) => e.calendar?.autoAdvance?.enabled && e.calendar.autoAdvance.lastAdvancedOn !== utcDate(new Date(now)));
		if (due) runAutoAdvance(new Date(now));
	} catch (e) {
		console.error('[calendars] automatic advancement failed', e);
	}
}

/** Dashboard calendar card: today, moons, season, a compact month and what's coming. */
export function dashboardCalendar(data: LedgerData, viewer: User, campaign: Campaign, calendarId: string) {
	const month = calendarMonth(data, viewer, campaign, calendarId);
	const soon = upcoming(data, viewer, campaign, calendarId, 30, 12);
	if (!month || !soon) return null;
	const cal = data.entries.find((e) => e.id === calendarId)!;
	return {
		month: { title: month.title, weekdays: month.weekdays.map((w) => w.slice(0, 2)), weeks: month.weeks.map((w) => w.map((c) => (c ? { day: c.day, today: c.today, marked: c.items.length > 0 } : null))) },
		today: month.today,
		todayItems: soon.today,
		nextItems: soon.next.filter((i) => i.type === 'reminder').slice(0, 4).map((i) => ({ ...i, when: `${dateFor(cal.calendar!, i.start).label} · ${relativeDays(i.start - presentDay(campaign, cal.calendar!))}` })),
		synced: cal.calendar!.currentDay == null,
		autoAdvance: !!cal.calendar!.autoAdvance?.enabled
	};
}
