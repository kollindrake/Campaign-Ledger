import { dateFor, yearLength } from '#lib/calendar';
import type { CalendarDetail } from '#lib/types';

// Month grids for the homepage calendar widget, computed in the browser from
// a calendar's definition so readers can page through months without a
// request. (Kept apart from #lib/calendar so it merges cleanly with the
// calendars work, which adds its own toCampaignDay there.)

/** Campaign day of the first day of a month. */
export function monthStartDay(c: CalendarDetail, year: number, monthIndex: number): number {
	const before = c.months.slice(0, monthIndex).reduce((t, m) => t + m.days, 0);
	return (year - c.yearAtEpoch) * yearLength(c) + before - c.dayOfYearAtEpoch;
}

export interface MonthCell {
	day: number; // campaign day
	date: number; // day of month
}

/** The weeks of one month, padded so each week starts on the calendar's first weekday. */
export function monthGrid(c: CalendarDetail, year: number, monthIndex: number): { weeks: (MonthCell | null)[][]; label: string } {
	const start = monthStartDay(c, year, monthIndex);
	const days = c.months[monthIndex].days;
	const w = c.weekdays.length;
	const lead = (((c.weekdayAtEpoch + start) % w) + w) % w;
	const cells: (MonthCell | null)[] = Array.from({ length: lead }, () => null);
	for (let i = 0; i < days; i++) cells.push({ day: start + i, date: i + 1 });
	while (cells.length % w) cells.push(null);
	const weeks: (MonthCell | null)[][] = [];
	for (let i = 0; i < cells.length; i += w) weeks.push(cells.slice(i, i + w));
	return { weeks, label: `${c.months[monthIndex].name} ${year}` };
}

export function stepMonth(c: CalendarDetail, year: number, monthIndex: number, delta: number): { year: number; monthIndex: number } {
	let m = monthIndex + delta;
	let y = year;
	while (m < 0) {
		m += c.months.length;
		y--;
	}
	while (m >= c.months.length) {
		m -= c.months.length;
		y++;
	}
	return { year: y, monthIndex: m };
}

export function monthOf(c: CalendarDetail, day: number): { year: number; monthIndex: number } {
	const d = dateFor(c, day);
	return { year: d.year, monthIndex: d.monthIndex };
}
