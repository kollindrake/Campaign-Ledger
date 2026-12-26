// Page layouts of the rules reader: which PDF pages share a row.

/** `spread` pairs 1–2, 3–4…; `cover` leaves page 1 alone, then 2–3, 4–5… */
export type PageLayout = 'single' | 'spread' | 'cover';

export const PAGE_LAYOUTS: { value: PageLayout; label: string }[] = [
	{ value: 'single', label: 'Single page' },
	{ value: 'spread', label: 'Two pages' },
	{ value: 'cover', label: 'Two pages with cover' }
];

/** Narrower readers show one column, whatever layout is chosen (CSS pixels). */
export const MIN_SPREAD_WIDTH = 720;

export function isPageLayout(value: unknown): value is PageLayout {
	return PAGE_LAYOUTS.some((l) => l.value === value);
}

/** The first page of the row that holds page `n`. */
export function rowStart(n: number, layout: PageLayout): number {
	if (layout === 'single' || n <= 1) return n;
	return layout === 'spread' ? n - ((n - 1) % 2) : n - (n % 2);
}

/** The first page of the row after the one that holds page `n`. */
export function nextRowStart(n: number, layout: PageLayout): number {
	const start = rowStart(n, layout);
	return layout === 'single' || (layout === 'cover' && start === 1) ? start + 1 : start + 2;
}
