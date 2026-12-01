import { describe, expect, it } from 'vitest';
import { addMonths, blankTemplate, dateFor, daysBeforeYear, epochFor, formatCalendarDate, gregorianTemplate, monthGrid, moonPhase, partsFor, seasonFor, toCampaignDay, validateCalendar, validateDate } from './calendar';
import { occurrences } from './reminders';
import type { CalendarDetail } from './types';

const greg = gregorianTemplate();
const MS = 86_400_000;
const EPOCH = Date.UTC(2000, 0, 1);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

describe('calendar engine: Gregorian template against real dates', () => {
	it('matches JavaScript dates for a spread of days, including leap days and century years', () => {
		// the test uses Date only as an oracle; the engine never does
		for (const day of [0, 59, 60, 365, 366, 1500, 9000, 36524, 36525, 36890, 146097, -1, -366, -36524, -100000, 2_000_000]) {
			const real = new Date(EPOCH + day * MS);
			const d = dateFor(greg, day);
			if (real.getUTCFullYear() > 0) expect([d.year, d.monthIndex + 1, d.day]).toEqual([real.getUTCFullYear(), real.getUTCMonth() + 1, real.getUTCDate()]);
			expect(d.weekday).toBe(WEEKDAYS[real.getUTCDay()]);
		}
	});
	it('knows 2024 and 2000 are leap years and 1900 and 2100 are not', () => {
		expect(validateDate(greg, { year: 2024, month: 2, day: 29 })).toBeNull();
		expect(validateDate(greg, { year: 2000, month: 2, day: 29 })).toBeNull();
		expect(validateDate(greg, { year: 1900, month: 2, day: 29 })).toMatch(/28 days/);
		expect(validateDate(greg, { year: 2100, month: 2, day: 29 })).toMatch(/28 days/);
	});
	it('round-trips dates to campaign days and back', () => {
		for (const d of [
			{ year: 2024, month: 2, day: 29 },
			{ year: 1, month: 1, day: 1 },
			{ year: -1, month: 12, day: 31 },
			{ year: -4713, month: 11, day: 24 },
			{ year: 1923, month: 4, day: 12 }
		])
			expect(partsFor(greg, toCampaignDay(greg, d))).toEqual(d);
	});
});

describe('year zero and negative years', () => {
	it('goes from 31 December -1 to 1 January 1 without a year zero', () => {
		const lastBc = toCampaignDay(greg, { year: -1, month: 12, day: 31 });
		expect(partsFor(greg, lastBc + 1)).toEqual({ year: 1, month: 1, day: 1 });
		expect(validateDate(greg, { year: 0, month: 1, day: 1 })).toMatch(/no year zero/);
	});
	it('includes year zero when the calendar has one', () => {
		const c: CalendarDetail = { ...blankTemplate(), yearAtEpoch: 1 };
		const end = toCampaignDay(c, { year: -1, month: 10, day: 30 });
		expect(partsFor(c, end + 1)).toEqual({ year: 0, month: 1, day: 1 });
		expect(partsFor(c, end + 301)).toEqual({ year: 1, month: 1, day: 1 });
	});
	it('handles negative years with leap rules (year 0 astronomical = 1 BC is a leap year)', () => {
		expect(validateDate(greg, { year: -1, month: 2, day: 29 })).toBeNull();
		expect(validateDate(greg, { year: -2, month: 2, day: 29 })).toMatch(/28 days/);
		expect(validateDate(greg, { year: -5, month: 2, day: 29 })).toBeNull();
	});
	it('counts leap days in closed form, for negative and positive years', () => {
		// days in [-400, 400) Gregorian astronomical years = 800 * 365 + 2 * 97
		expect(daysBeforeYear(greg, 400) - daysBeforeYear(greg, -400)).toBe(800 * 365 + 194);
	});
});

describe('distant dates', () => {
	it('converts dates two billion years away without iterating', () => {
		for (const year of [2_000_000_000, -2_000_000_000, 1_999_999_999, -1_234_567_890]) {
			const d = { year, month: 7, day: 4 };
			const t0 = performance.now();
			const day = toCampaignDay(greg, d);
			expect(partsFor(greg, day)).toEqual(d);
			expect(performance.now() - t0).toBeLessThan(50);
		}
		expect(validateDate(greg, { year: 2_000_000_001, month: 1, day: 1 })).toMatch(/Years run/);
	});
	it('keeps weekdays consistent across a huge jump', () => {
		const a = toCampaignDay(greg, { year: 2026, month: 12, day: 1 });
		const b = toCampaignDay(greg, { year: 2026 - 2_000_001_600 - 1, month: 12, day: 1 });
		// 400 Gregorian years are exactly 20871 weeks, and the jump is a multiple of 400 years (minus one for the missing year zero)
		expect(dateFor(greg, b).weekday).toBe(dateFor(greg, a).weekday);
		expect((a - b) % 7).toBe(0);
	});
});

describe('synchronised calendars', () => {
	it('aligns a new calendar on the campaign day without moving others', () => {
		const c = blankTemplate();
		Object.assign(c, epochFor(c, { year: 812, month: 3, day: 9 }, 4400));
		expect(partsFor(c, 4400)).toEqual({ year: 812, month: 3, day: 9 });
		const g = gregorianTemplate();
		Object.assign(g, epochFor(g, { year: 2026, month: 12, day: 1 }, 4400));
		expect(partsFor(g, 4401)).toEqual({ year: 2026, month: 12, day: 2 });
		expect(partsFor(c, 4401)).toEqual({ year: 812, month: 3, day: 10 });
	});
});

describe('formatting', () => {
	it('keeps the brace tokens and adds monthNumber, era, suffix and weekday', () => {
		const c = { ...gregorianTemplate(), era: 'Common Era', suffix: 'AD', format: '{weekday}, {ordinal} of {month} ({monthNumber}) {year} {suffix}, {era}' };
		expect(dateFor(c, 34).label).toBe('Friday, 4th of February (2) 2000 AD, Common Era');
	});
	it('reads Kanka-style tokens for imported calendars', () => {
		const c = { ...gregorianTemplate(), formatStyle: 'kanka' as const, era: 'CE', suffix: 'AD', format: 'd M y s (E) \\d m' };
		expect(formatCalendarDate(c, { year: 2023, monthIndex: 1, month: 'February', day: 4, weekday: 'Saturday' })).toBe('4 February 2023 AD (CE) d 2');
	});
});

describe('validation, seasons, moons, grids', () => {
	it('rejects broken month configurations', () => {
		expect(validateCalendar({ ...blankTemplate(), months: [] })).toContain('Add at least one month.');
		expect(validateCalendar({ ...blankTemplate(), months: [{ name: 'A', days: 0 }] }).join()).toMatch(/between 1/);
		expect(validateCalendar({ ...blankTemplate(), leapRules: [{ month: 1, days: -31, every: 4, offset: 0 }] }).join()).toMatch(/no days|leave/);
		expect(validateCalendar(gregorianTemplate())).toEqual([]);
	});
	it('finds the season, wrapping from the previous year', () => {
		const c = gregorianTemplate();
		expect(seasonFor(c, { monthIndex: 0, day: 5 })?.name).toBe('Winter');
		expect(seasonFor(c, { monthIndex: 6, day: 1 })?.name).toBe('Summer');
	});
	it('cycles moon phases', () => {
		const m = { name: 'Moon', cycle: 28, offset: 0 };
		expect(moonPhase(m, 0).phase).toBe('New moon');
		expect(moonPhase(m, 14).phase).toBe('Full moon');
		expect(moonPhase(m, 28 * 1000 + 7).phase).toBe('First quarter');
		expect(moonPhase(m, -7).phase).toBe('Last quarter');
	});
	it('lays out a month starting on the configured first weekday', () => {
		const c = { ...gregorianTemplate(), firstWeekday: 6 }; // Sunday first
		const g = monthGrid(c, 2026, 12);
		expect(g.weekdays[0]).toBe('Sunday');
		// 1 December 2026 is a Tuesday: two blanks (Sun, Mon)
		expect(g.weeks[0].slice(0, 3).map((x) => x?.day ?? null)).toEqual([null, null, 1]);
	});
	it('steps months across year boundaries, skipping year zero', () => {
		expect(addMonths(greg, -1, 12, 1)).toEqual({ year: 1, month: 1 });
		expect(addMonths(greg, 1, 1, -1)).toEqual({ year: -1, month: 12 });
	});
});

describe('recurring reminders', () => {
	const c = gregorianTemplate();
	const day = (year: number, month: number, d: number) => toCampaignDay(c, { year, month, day: d });
	it('expands a yearly birthday only inside the visible range', () => {
		const r = { start: { year: 1990, month: 6, day: 15 }, end: null, recurrence: 'yearly' as const };
		const occ = occurrences(c, r, day(2026, 1, 1), day(2027, 12, 31));
		expect(occ.map((o) => partsFor(c, o.start))).toEqual([
			{ year: 2026, month: 6, day: 15 },
			{ year: 2027, month: 6, day: 15 }
		]);
		expect(occurrences(c, r, day(1980, 1, 1), day(1989, 12, 31))).toEqual([]);
	});
	it('moves a 29 February anniversary to 28 February in common years', () => {
		const r = { start: { year: 2024, month: 2, day: 29 }, end: null, recurrence: 'yearly' as const };
		expect(occurrences(c, r, day(2025, 1, 1), day(2025, 12, 31)).map((o) => partsFor(c, o.start))).toEqual([{ year: 2025, month: 2, day: 28 }]);
	});
	it('finds a multi-month festival that started before the range', () => {
		const r = { start: { year: 2020, month: 11, day: 20 }, end: { year: 2021, month: 1, day: 10 }, recurrence: 'yearly' as const };
		const occ = occurrences(c, r, day(2026, 1, 1), day(2026, 1, 31));
		expect(occ).toHaveLength(1);
		expect(partsFor(c, occ[0].start)).toEqual({ year: 2025, month: 11, day: 20 });
	});
	it('handles monthly and weekly reminders, and a reminder far in the past cheaply', () => {
		const monthly = { start: { year: 2026, month: 1, day: 31 }, end: null, recurrence: 'monthly' as const };
		expect(occurrences(c, monthly, day(2026, 2, 1), day(2026, 4, 30)).map((o) => partsFor(c, o.start).day)).toEqual([28, 31, 30]);
		const weekly = { start: { year: -1_000_000, month: 1, day: 1 }, end: null, recurrence: 'weekly' as const };
		const t0 = performance.now();
		const weeks = occurrences(c, weekly, day(2026, 12, 1), day(2026, 12, 31));
		expect(weeks.length).toBeGreaterThanOrEqual(4);
		expect(weeks.length).toBeLessThanOrEqual(5);
		expect(new Set(weeks.map((o) => dateFor(c, o.start).weekday))).toEqual(new Set([dateFor(c, toCampaignDay(c, weekly.start)).weekday]));
		expect(performance.now() - t0).toBeLessThan(50);
	});
});
