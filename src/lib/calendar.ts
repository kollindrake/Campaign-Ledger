import type { CalendarDateParts, CalendarDetail, CalendarMoon, CalendarSeason, LeapRule } from './types';

// Fictional calendar engine. Pure functions only, so they run the same on the
// server, in the browser and in tests.
//
// Every calendar in a campaign maps onto one shared count of "campaign days".
// Day 0 is the calendar's epoch (yearAtEpoch / dayOfYearAtEpoch), and two
// calendars describe the same moment when they are given the same campaign
// day. Nothing here uses JavaScript's Date: years, months and leap days come
// only from the calendar's own configuration.
//
// Years are handled in closed form (no loop over years), so dates two billion
// years away cost the same as tomorrow. Internally years are "astronomical":
// with year zero switched off, displayed year -1 is stored as 0, -2 as -1.

export const MIN_YEAR = -2_000_000_000;
export const MAX_YEAR = 2_000_000_000;
const MAX_MONTH_DAYS = 10_000;

export interface CalendarDate {
	year: number;
	monthIndex: number;
	month: string;
	day: number;
	weekday: string;
	weekdayIndex: number;
	/** zero-based day within the year */
	dayOfYear: number;
	label: string;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const floorDiv = (a: number, b: number) => Math.floor(a / b);

export function ordinal(n: number): string {
	const s = ['th', 'st', 'nd', 'rd'];
	const v = Math.abs(n) % 100;
	return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ---------- years ----------

const hasYearZero = (c: CalendarDetail) => c.yearZero !== false;

/** Displayed year → internal (astronomical) year. */
export function toAstro(c: CalendarDetail, year: number): number {
	return hasYearZero(c) || year > 0 ? year : year + 1;
}

/** Internal (astronomical) year → displayed year. */
export function fromAstro(c: CalendarDetail, astro: number): number {
	return hasYearZero(c) || astro > 0 ? astro : astro - 1;
}

const rules = (c: CalendarDetail): LeapRule[] => c.leapRules ?? [];

function baseYearLength(c: CalendarDetail): number {
	return c.months.reduce((t, m) => t + m.days, 0);
}

function isLeapFor(rule: LeapRule, astro: number): boolean {
	return mod(astro - rule.offset, rule.every) === 0;
}

/** Month lengths in a given (astronomical) year, leap rules applied. */
export function monthLengths(c: CalendarDetail, astro = 0): number[] {
	const out = c.months.map((m) => m.days);
	for (const r of rules(c)) if (out[r.month - 1] !== undefined && isLeapFor(r, astro)) out[r.month - 1] += r.days;
	return out;
}

/** Days in a year. Without a year it is the base length (no leap days). */
export function yearLength(c: CalendarDetail, astro?: number): number {
	return astro === undefined ? baseYearLength(c) : monthLengths(c, astro).reduce((t, d) => t + d, 0);
}

/** Days from the start of astronomical year 0 to the start of `astro` (negative before year 0). Closed form. */
export function daysBeforeYear(c: CalendarDetail, astro: number): number {
	let total = baseYearLength(c) * astro;
	for (const r of rules(c)) {
		// number of leap years for this rule in [0, astro), signed
		total += r.days * (floorDiv(astro - 1 - r.offset, r.every) - floorDiv(-1 - r.offset, r.every));
	}
	return total;
}

function averageYear(c: CalendarDetail): number {
	return baseYearLength(c) + rules(c).reduce((t, r) => t + r.days / r.every, 0);
}

/** Absolute day (0 = first day of astronomical year 0) → year and day of year. */
function fromAbsolute(c: CalendarDetail, abs: number): { astro: number; doy: number } {
	let astro = Math.floor(abs / averageYear(c));
	// the estimate is off by at most a year or two; nudge it into place
	while (daysBeforeYear(c, astro) > abs) astro--;
	while (daysBeforeYear(c, astro + 1) <= abs) astro++;
	return { astro, doy: abs - daysBeforeYear(c, astro) };
}

function epochAbsolute(c: CalendarDetail): number {
	return daysBeforeYear(c, toAstro(c, c.yearAtEpoch)) + c.dayOfYearAtEpoch;
}

// ---------- conversion ----------

/** Convert an absolute campaign day into a date in this calendar. */
export function dateFor(c: CalendarDetail, campaignDay: number): CalendarDate {
	const { astro, doy } = fromAbsolute(c, epochAbsolute(c) + campaignDay);
	const lengths = monthLengths(c, astro);
	let rest = doy;
	let monthIndex = 0;
	while (monthIndex < lengths.length - 1 && rest >= lengths[monthIndex]) {
		rest -= lengths[monthIndex];
		monthIndex++;
	}
	const year = fromAstro(c, astro);
	const weekdayIndex = mod(c.weekdayAtEpoch + campaignDay, c.weekdays.length);
	const parts = { year, monthIndex, month: c.months[monthIndex].name, day: rest + 1, weekday: c.weekdays[weekdayIndex], weekdayIndex, dayOfYear: doy };
	return { ...parts, label: formatCalendarDate(c, parts) };
}

/** Campaign day of a calendar date. Throws on an invalid date; check with validateDate first. */
export function toCampaignDay(c: CalendarDetail, d: CalendarDateParts): number {
	const err = validateDate(c, d);
	if (err) throw new RangeError(err);
	const astro = toAstro(c, d.year);
	const lengths = monthLengths(c, astro);
	let doy = d.day - 1;
	for (let i = 0; i < d.month - 1; i++) doy += lengths[i];
	return daysBeforeYear(c, astro) + doy - epochAbsolute(c);
}

/** The calendar date (year, 1-based month, day) of a campaign day. */
export function partsFor(c: CalendarDetail, campaignDay: number): CalendarDateParts {
	const d = dateFor(c, campaignDay);
	return { year: d.year, month: d.monthIndex + 1, day: d.day };
}

export function daysInMonth(c: CalendarDetail, year: number, month: number): number {
	return monthLengths(c, toAstro(c, year))[month - 1] ?? 0;
}

/**
 * Epoch values that make `campaignDay` fall on `date` (used when a GM says
 * "today, this calendar reads 3 Gullwing 1207"). Leaves the calendar aligned
 * with every other calendar that describes the same campaign day.
 */
export function epochFor(c: CalendarDetail, date: CalendarDateParts, campaignDay: number): { yearAtEpoch: number; dayOfYearAtEpoch: number } {
	const astro = toAstro(c, date.year);
	const lengths = monthLengths(c, astro);
	let doy = date.day - 1;
	for (let i = 0; i < date.month - 1; i++) doy += lengths[i];
	const at = fromAbsolute(c, daysBeforeYear(c, astro) + doy - campaignDay);
	return { yearAtEpoch: fromAstro(c, at.astro), dayOfYearAtEpoch: at.doy };
}

// ---------- validation ----------

export function validateDate(c: CalendarDetail, d: CalendarDateParts): string | null {
	if (![d.year, d.month, d.day].every(Number.isInteger)) return 'Year, month and day must be whole numbers.';
	if (d.year < MIN_YEAR || d.year > MAX_YEAR) return `Years run from ${MIN_YEAR.toLocaleString('en')} to ${MAX_YEAR.toLocaleString('en')}.`;
	if (!hasYearZero(c) && d.year === 0) return 'This calendar has no year zero: the year before 1 is -1.';
	if (d.month < 1 || d.month > c.months.length) return `Month must be between 1 and ${c.months.length}.`;
	const len = daysInMonth(c, d.year, d.month);
	if (d.day < 1 || d.day > len) return `${c.months[d.month - 1].name} ${d.year} has ${len} days.`;
	return null;
}

/** Problems with a calendar's configuration, in plain words. Empty when it is usable. */
export function validateCalendar(c: CalendarDetail): string[] {
	const errors: string[] = [];
	if (!c.months.length) errors.push('Add at least one month.');
	c.months.forEach((m, i) => {
		if (!m.name.trim()) errors.push(`Month ${i + 1} needs a name.`);
		if (!Number.isInteger(m.days) || m.days < 1 || m.days > MAX_MONTH_DAYS) errors.push(`${m.name || `Month ${i + 1}`} must have between 1 and ${MAX_MONTH_DAYS} days.`);
	});
	if (!c.weekdays.length) errors.push('Add at least one weekday.');
	if (c.weekdays.some((w) => !w.trim())) errors.push('Every weekday needs a name.');
	if (!Number.isInteger(c.yearAtEpoch) || c.yearAtEpoch < MIN_YEAR || c.yearAtEpoch > MAX_YEAR) errors.push('The epoch year is out of range.');
	if (!hasYearZero(c) && c.yearAtEpoch === 0) errors.push('This calendar has no year zero, so the epoch cannot be in year 0.');
	for (const [i, r] of rules(c).entries()) {
		if (!Number.isInteger(r.every) || r.every < 1) errors.push(`Leap rule ${i + 1}: "every" must be a whole number of years, 1 or more.`);
		if (!Number.isInteger(r.days) || r.days === 0) errors.push(`Leap rule ${i + 1}: add or remove a whole number of days.`);
		if (!Number.isInteger(r.offset)) errors.push(`Leap rule ${i + 1}: the offset must be a whole number.`);
		if (r.month < 1 || r.month > c.months.length) errors.push(`Leap rule ${i + 1}: pick one of the calendar's months.`);
	}
	if (!errors.length) {
		// leap rules may not shrink a month to nothing in any year
		const worst = c.months.map((m) => m.days);
		for (const r of rules(c)) if (r.days < 0) worst[r.month - 1] += r.days;
		worst.forEach((d, i) => d < 1 && errors.push(`Leap rules can leave ${c.months[i].name} with no days.`));
		const doyMax = monthLengths(c, toAstro(c, c.yearAtEpoch)).reduce((t, d) => t + d, 0);
		if (!Number.isInteger(c.dayOfYearAtEpoch) || c.dayOfYearAtEpoch < 0 || c.dayOfYearAtEpoch >= doyMax) errors.push('The epoch day must fall inside the epoch year.');
	}
	if (!Number.isInteger(c.weekdayAtEpoch) || c.weekdayAtEpoch < 0 || c.weekdayAtEpoch >= Math.max(1, c.weekdays.length)) errors.push('Pick the weekday of the epoch.');
	for (const s of c.seasons ?? []) {
		if (!s.name.trim()) errors.push('Every season needs a name.');
		if (s.month < 1 || s.month > c.months.length || s.day < 1 || s.day > (c.months[s.month - 1]?.days ?? 0)) errors.push(`${s.name || 'A season'} starts on a date this calendar does not have.`);
	}
	for (const m of c.moons ?? []) {
		if (!m.name.trim()) errors.push('Every moon needs a name.');
		if (!(m.cycle > 0) || m.cycle > 100_000) errors.push(`${m.name || 'A moon'} needs a cycle length above 0 days.`);
	}
	return errors;
}

// ---------- formatting ----------

type FormatParts = { year: number; monthIndex: number; month: string; day: number; weekday: string };

/**
 * Format a date. The default style reads {day} {ordinal} {month} {monthNumber}
 * {year} {era} {suffix} {weekday}. Calendars imported from Kanka can use its
 * single-letter tokens instead (d M m y E s, backslash escapes a letter).
 */
export function formatCalendarDate(c: CalendarDetail, d: FormatParts, format = c.format): string {
	const values: Record<string, string> = {
		day: String(d.day),
		ordinal: ordinal(d.day),
		month: d.month,
		monthNumber: String(d.monthIndex + 1),
		year: String(d.year),
		era: c.era ?? '',
		suffix: c.suffix ?? '',
		weekday: d.weekday
	};
	if (c.formatStyle === 'kanka') {
		const letters: Record<string, string> = { d: values.day, M: values.month, m: values.monthNumber, y: values.year, E: values.era, s: values.suffix };
		let out = '';
		for (let i = 0; i < format.length; i++) {
			const ch = format[i];
			if (ch === '\\' && i + 1 < format.length) out += format[++i];
			else out += letters[ch] ?? ch;
		}
		return out.trim();
	}
	return format.replace(/\{(day|ordinal|month|monthNumber|year|era|suffix|weekday)\}/g, (_, k: string) => values[k]).trim();
}

// ---------- seasons and moons ----------

export function seasonFor(c: CalendarDetail, d: { monthIndex: number; day: number }): CalendarSeason | null {
	const seasons = [...(c.seasons ?? [])].sort((a, b) => a.month - b.month || a.day - b.day);
	if (!seasons.length) return null;
	const key = (d.monthIndex + 1) * 100_000 + d.day;
	let current = seasons[seasons.length - 1]; // wraps from the previous year
	for (const s of seasons) if (s.month * 100_000 + s.day <= key) current = s;
	return current;
}

export const MOON_PHASES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'] as const;

export interface MoonPhase {
	name: string;
	phase: (typeof MOON_PHASES)[number];
	/** 0..7, index into MOON_PHASES */
	index: number;
	/** 0 = new, 0.5 = full */
	fraction: number;
	color: string | null;
}

export function moonPhase(m: CalendarMoon, campaignDay: number): MoonPhase {
	const fraction = mod(campaignDay + m.offset, m.cycle) / m.cycle;
	const index = mod(Math.round(fraction * 8), 8);
	return { name: m.name, phase: MOON_PHASES[index], index, fraction, color: m.color ?? null };
}

// ---------- month grid ----------

export interface GridCell {
	day: number;
	campaignDay: number;
	weekday: string;
}

/** Weeks for a month view, starting on the calendar's first weekday; null pads the edges. */
export function monthGrid(c: CalendarDetail, year: number, month: number): { weekdays: string[]; weeks: (GridCell | null)[][]; firstDay: number; lastDay: number } {
	const first = toCampaignDay(c, { year, month, day: 1 });
	const len = daysInMonth(c, year, month);
	const n = c.weekdays.length;
	const start = mod(c.firstWeekday ?? 0, n);
	const weekdays = Array.from({ length: n }, (_, i) => c.weekdays[(start + i) % n]);
	const lead = mod(mod(c.weekdayAtEpoch + first, n) - start, n);
	const cells: (GridCell | null)[] = Array(lead).fill(null);
	for (let i = 0; i < len; i++) cells.push({ day: i + 1, campaignDay: first + i, weekday: c.weekdays[mod(c.weekdayAtEpoch + first + i, n)] });
	while (cells.length % n) cells.push(null);
	const weeks: (GridCell | null)[][] = [];
	for (let i = 0; i < cells.length; i += n) weeks.push(cells.slice(i, i + n));
	return { weekdays, weeks, firstDay: first, lastDay: first + len - 1 };
}

/** Step a (year, month) pair by whole months, crossing years and skipping year zero when the calendar has none. */
export function addMonths(c: CalendarDetail, year: number, month: number, delta: number): { year: number; month: number } {
	const n = c.months.length;
	const idx = toAstro(c, year) * n + (month - 1) + delta;
	return { year: fromAstro(c, floorDiv(idx, n)), month: mod(idx, n) + 1 };
}

export function addYears(c: CalendarDetail, year: number, delta: number): number {
	return fromAstro(c, toAstro(c, year) + delta);
}

// ---------- templates ----------

/** The real-world Gregorian calendar, with day 0 on 1 January 2000 (a Saturday). */
export function gregorianTemplate(): CalendarDetail {
	return {
		months: [
			['January', 31],
			['February', 28],
			['March', 31],
			['April', 30],
			['May', 31],
			['June', 30],
			['July', 31],
			['August', 31],
			['September', 30],
			['October', 31],
			['November', 30],
			['December', 31]
		].map(([name, days]) => ({ name: name as string, days: days as number })),
		weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
		yearAtEpoch: 2000,
		dayOfYearAtEpoch: 0,
		weekdayAtEpoch: 5,
		format: '{day} {month} {year}',
		era: 'Common Era',
		suffix: 'CE',
		yearZero: false,
		leapRules: [
			{ month: 2, days: 1, every: 4, offset: 0 },
			{ month: 2, days: -1, every: 100, offset: 0 },
			{ month: 2, days: 1, every: 400, offset: 0 }
		],
		seasons: [
			{ name: 'Spring', month: 3, day: 20 },
			{ name: 'Summer', month: 6, day: 21 },
			{ name: 'Autumn', month: 9, day: 22 },
			{ name: 'Winter', month: 12, day: 21 }
		],
		moons: [{ name: 'Moon', cycle: 29.530588, offset: 23.7 }],
		firstWeekday: 0,
		parentId: null,
		currentDay: null,
		autoAdvance: { enabled: false, lastAdvancedOn: null }
	};
}

/** A small fictional calendar to rename and reshape. */
export function blankTemplate(): CalendarDetail {
	return {
		months: ['First Month', 'Second Month', 'Third Month', 'Fourth Month', 'Fifth Month', 'Sixth Month', 'Seventh Month', 'Eighth Month', 'Ninth Month', 'Tenth Month'].map((name) => ({ name, days: 30 })),
		weekdays: ['Firstday', 'Secondday', 'Thirdday', 'Fourthday', 'Fifthday', 'Restday'],
		yearAtEpoch: 1,
		dayOfYearAtEpoch: 0,
		weekdayAtEpoch: 0,
		format: '{day} {month} {year}',
		era: '',
		suffix: '',
		yearZero: true,
		leapRules: [],
		seasons: [],
		moons: [],
		firstWeekday: 0,
		parentId: null,
		currentDay: null,
		autoAdvance: { enabled: false, lastAdvancedOn: null }
	};
}

export function relativeDays(delta: number): string {
	if (delta === 0) return 'today';
	if (delta === 1) return 'tomorrow';
	if (delta === -1) return 'yesterday';
	return delta > 0 ? `in ${delta.toLocaleString('en')} days` : `${(-delta).toLocaleString('en')} days ago`;
}
