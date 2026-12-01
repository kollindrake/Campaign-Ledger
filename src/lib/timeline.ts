import type { TimelineElement, TimelineEra } from './types';

// Timeline ordering. Content-based: elements are placed one after another in
// order, never spaced by elapsed years, so a thousand quiet years take no room.

/** Eras by their stored order, then by starting year. */
export function sortEras<T extends Pick<TimelineEra, 'order' | 'startYear' | 'name'>>(eras: T[]): T[] {
	return [...eras].sort((a, b) => a.order - b.order || (a.startYear ?? Infinity) - (b.startYear ?? Infinity) || a.name.localeCompare(b.name));
}

/**
 * Automatic chronological order (by year, undated last, ties by their stored
 * order), unless the era was arranged by hand, then the stored order wins.
 */
export function sortElements<T extends Pick<TimelineElement, 'order' | 'year'>>(elements: T[], sort: TimelineEra['sort'] = 'auto'): T[] {
	if (sort === 'manual') return [...elements].sort((a, b) => a.order - b.order);
	return [...elements].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.order - b.order);
}

/** The era whose year range contains `year` (open-ended bounds allowed), first by order. */
export function eraForYear<T extends Pick<TimelineEra, 'order' | 'startYear' | 'endYear' | 'name'>>(eras: T[], year: number): T | null {
	return sortEras(eras).find((e) => (e.startYear === null || e.startYear <= year) && (e.endYear === null || year <= e.endYear)) ?? null;
}

/** Move `id` to `index` within `ids` (used by drag and drop and the move buttons). */
export function moveId(ids: string[], id: string, index: number): string[] {
	const rest = ids.filter((x) => x !== id);
	const i = Math.max(0, Math.min(rest.length, index));
	return [...rest.slice(0, i), id, ...rest.slice(i)];
}
