import type { CalendarDetail } from './types';

export interface CalendarDate {
	year: number;
	monthIndex: number;
	month: string;
	day: number;
	weekday: string;
	label: string;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function ordinal(n: number): string {
	const s = ['th', 'st', 'nd', 'rd'];
	const v = n % 100;
	return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function yearLength(c: CalendarDetail): number {
	return c.months.reduce((t, m) => t + m.days, 0);
}

/** Convert an absolute campaign day into a date in this calendar. */
export function dateFor(c: CalendarDetail, campaignDay: number): CalendarDate {
	const len = yearLength(c);
	const total = c.dayOfYearAtEpoch + campaignDay;
	const year = c.yearAtEpoch + Math.floor(total / len);
	let doy = mod(total, len);
	let monthIndex = 0;
	while (doy >= c.months[monthIndex].days) {
		doy -= c.months[monthIndex].days;
		monthIndex++;
	}
	const day = doy + 1;
	const month = c.months[monthIndex].name;
	const weekday = c.weekdays[mod(c.weekdayAtEpoch + campaignDay, c.weekdays.length)];
	const label = c.format
		.replace('{day}', String(day))
		.replace('{ordinal}', ordinal(day))
		.replace('{month}', month)
		.replace('{year}', String(year));
	return { year, monthIndex, month, day, weekday, label };
}

export function relativeDays(delta: number): string {
	if (delta === 0) return 'today';
	if (delta === 1) return 'tomorrow';
	if (delta === -1) return 'yesterday';
	return delta > 0 ? `in ${delta} days` : `${-delta} days ago`;
}
