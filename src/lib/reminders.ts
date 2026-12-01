import { addMonths, addYears, daysInMonth, partsFor, toCampaignDay, validateDate } from './calendar';
import type { CalendarDateParts, CalendarDetail, Reminder } from './types';

// Reminder occurrences, computed only for the range being looked at. A
// reminder is stored once, on its own calendar; recurring ones are expanded
// here on demand, so a birthday costs one row however many years are shown.

export interface Occurrence {
	/** campaign day the occurrence starts and ends (inclusive) */
	start: number;
	end: number;
}

const MAX_STEPS = 2000;

function clampDay(c: CalendarDetail, year: number, month: number, day: number): CalendarDateParts {
	return { year, month, day: Math.min(day, daysInMonth(c, year, month)) };
}

export function reminderSpan(c: CalendarDetail, r: Pick<Reminder, 'start' | 'end'>): { start: number; length: number } | null {
	if (validateDate(c, r.start)) return null;
	const start = toCampaignDay(c, r.start);
	const end = r.end && !validateDate(c, r.end) ? toCampaignDay(c, r.end) : start;
	return { start, length: Math.max(0, end - start) };
}

/** Occurrences of a reminder that overlap [from, to] (campaign days, inclusive). */
export function occurrences(c: CalendarDetail, r: Pick<Reminder, 'start' | 'end' | 'recurrence'>, from: number, to: number): Occurrence[] {
	const span = reminderSpan(c, r);
	if (!span || to < from) return [];
	const { start, length } = span;
	const out: Occurrence[] = [];
	const push = (s: number) => {
		if (s >= start && s <= to && s + length >= from) out.push({ start: s, end: s + length });
	};
	switch (r.recurrence) {
		case 'none':
			push(start);
			break;
		case 'weekly': {
			const week = c.weekdays.length;
			const k0 = Math.max(0, Math.ceil((from - length - start) / week));
			const k1 = Math.floor((to - start) / week);
			for (let k = k0; k <= k1 && k - k0 < MAX_STEPS; k++) push(start + k * week);
			break;
		}
		case 'monthly': {
			const first = partsFor(c, Math.max(start, from - length));
			let ym = { year: first.year, month: first.month };
			for (let i = 0; i < MAX_STEPS; i++) {
				const s = toCampaignDay(c, clampDay(c, ym.year, ym.month, r.start.day));
				if (s > to) break;
				push(s);
				ym = addMonths(c, ym.year, ym.month, 1);
			}
			break;
		}
		case 'yearly': {
			let year = partsFor(c, Math.max(start, from - length)).year;
			for (let i = 0; i < MAX_STEPS; i++) {
				const s = toCampaignDay(c, clampDay(c, year, r.start.month, r.start.day));
				if (s > to) break;
				push(s);
				year = addYears(c, year, 1);
			}
			break;
		}
	}
	return out;
}
