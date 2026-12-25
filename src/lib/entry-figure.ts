import type { EntryFigure, EntryKind, FigureAspect, FigureFocus, FigureLayout, FigureSize } from './types';

// The featured picture of an entry: its description (alt text, caption,
// artist, source) and how the entry page shows it. Pure helpers shared by the
// server, the browser and tests. Stored data may hold any subset of the
// fields (or none, for pictures added before these settings existed), so
// everything reads through normalizeFigure.

export const FIGURE_LAYOUTS: { id: FigureLayout; label: string; hint: string }[] = [
	{ id: 'left', label: 'Left', hint: 'Picture on the left, summary and details beside it' },
	{ id: 'right', label: 'Right', hint: 'Picture on the right, summary and details beside it' },
	{ id: 'center', label: 'Center', hint: 'Centered above the text' },
	{ id: 'full', label: 'Full width', hint: 'Spans the page above the text' },
	{ id: 'hidden', label: 'Hidden', hint: 'Not shown on the page; still used for cards, search and links' }
];
export const FIGURE_SIZES: { id: FigureSize; label: string }[] = [
	{ id: 'small', label: 'Small' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'large', label: 'Large' }
];
export const FIGURE_ASPECTS: { id: FigureAspect; label: string }[] = [
	{ id: 'original', label: 'Original' },
	{ id: 'square', label: 'Square' },
	{ id: 'portrait', label: 'Portrait' },
	{ id: 'landscape', label: 'Landscape' }
];
export const FIGURE_FOCUS: { id: FigureFocus; label: string }[] = [
	{ id: 'top', label: 'Top' },
	{ id: 'center', label: 'Middle' },
	{ id: 'bottom', label: 'Bottom' }
];

export const ALT_MAX = 300;
export const CAPTION_MAX = 300;
export const CREDIT_MAX = 120;
export const URL_MAX = 500;

/** Places read best as a wide picture; everything else as an infobox picture on the left. */
export function defaultLayout(kind: EntryKind): FigureLayout {
	return kind === 'location' ? 'full' : 'left';
}

export function defaultFigure(kind: EntryKind): EntryFigure {
	const wide = defaultLayout(kind) === 'full';
	return {
		layout: defaultLayout(kind),
		size: 'medium',
		aspect: wide ? 'landscape' : 'original',
		fit: 'cover',
		focus: 'center',
		border: true,
		radius: 'theme',
		alt: '',
		caption: '',
		credit: '',
		sourceUrl: '',
		showCaption: true,
		showCredit: true
	};
}

const pick = <T extends string>(list: { id: T }[], v: unknown, fallback: T): T => (list.some((x) => x.id === v) ? (v as T) : fallback);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Only http(s) links are kept, so a stored source can never run script. */
export function safeSourceUrl(v: unknown): string {
	const s = text(v, URL_MAX);
	if (!s) return '';
	try {
		const u = new URL(s);
		return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
	} catch {
		return '';
	}
}

/** Fill in defaults and drop anything unknown. */
export function normalizeFigure(raw: unknown, kind: EntryKind): EntryFigure {
	const d = defaultFigure(kind);
	const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof EntryFigure, unknown>>;
	return {
		layout: pick(FIGURE_LAYOUTS, r.layout, d.layout),
		size: pick(FIGURE_SIZES, r.size, d.size),
		aspect: pick(FIGURE_ASPECTS, r.aspect, d.aspect),
		fit: r.fit === 'contain' || r.fit === 'cover' ? r.fit : d.fit,
		focus: pick(FIGURE_FOCUS, r.focus, d.focus),
		border: bool(r.border, d.border),
		radius: r.radius === 'none' || r.radius === 'theme' || r.radius === 'round' ? r.radius : d.radius,
		alt: text(r.alt, ALT_MAX),
		caption: text(r.caption, CAPTION_MAX),
		credit: text(r.credit, CREDIT_MAX),
		sourceUrl: safeSourceUrl(r.sourceUrl),
		showCaption: bool(r.showCaption, d.showCaption),
		showCredit: bool(r.showCredit, d.showCredit)
	};
}

/** Read the figure settings from a submitted form (checkboxes are on/absent). */
export function figureFromForm(form: FormData, kind: EntryKind): EntryFigure | { error: string } {
	const get = (k: string) => form.get(k);
	const url = String(get('sourceUrl') ?? '').trim();
	const sourceUrl = safeSourceUrl(url);
	if (url && !sourceUrl) return { error: 'The source link must start with http:// or https://.' };
	if (String(get('alt') ?? '').length > ALT_MAX) return { error: `Keep the description under ${ALT_MAX} characters.` };
	if (String(get('caption') ?? '').length > CAPTION_MAX) return { error: `Keep the caption under ${CAPTION_MAX} characters.` };
	if (String(get('credit') ?? '').length > CREDIT_MAX) return { error: `Keep the artist under ${CREDIT_MAX} characters.` };
	return normalizeFigure(
		{
			layout: get('layout'),
			size: get('size'),
			aspect: get('aspect'),
			fit: get('fit'),
			focus: get('focus'),
			radius: get('radius'),
			border: get('border') === 'on',
			showCaption: get('showCaption') === 'on',
			showCredit: get('showCredit') === 'on',
			alt: get('alt'),
			caption: get('caption'),
			credit: get('credit'),
			sourceUrl
		},
		kind
	);
}

/** What is stored: only the fields that differ from the defaults (nothing at all when every field is default). */
export function compactFigure(f: EntryFigure, kind: EntryKind): Partial<EntryFigure> | null {
	const d = defaultFigure(kind);
	const out: Partial<EntryFigure> = {};
	for (const k of Object.keys(d) as (keyof EntryFigure)[]) if (f[k] !== d[k]) (out as Record<string, unknown>)[k] = f[k];
	return Object.keys(out).length ? out : null;
}

// ---------- sized copies ----------

/** Widths the server makes WebP copies at (see theme-assets ?w=). */
export const THUMB_WIDTHS = [96, 160, 320, 480, 640, 960, 1280, 1600] as const;

/** The smallest stored width at least `px` wide (the largest one past that). */
export function thumbWidth(px: number): number {
	return THUMB_WIDTHS.find((w) => w >= px) ?? THUMB_WIDTHS[THUMB_WIDTHS.length - 1];
}

/** Address of an uploaded image, optionally a WebP copy about `px` CSS pixels wide. */
export function uploadUrl(slug: string, file: string, px?: number): string {
	// no slug = the public site, which serves only what it shows (see #lib/server/public-site)
	const base = slug ? `/c/${slug}/theme-assets/${file}` : `/media/${file}`;
	return px ? `${base}?w=${thumbWidth(px)}` : base;
}

/** src and a 1x/2x srcset for an image shown about `px` CSS pixels wide. */
export function sizedSources(slug: string, file: string, px: number): { src: string; srcset: string } {
	const one = thumbWidth(px);
	const two = thumbWidth(px * 2);
	return { src: uploadUrl(slug, file, one), srcset: one === two ? '' : `${uploadUrl(slug, file, one)} 1x, ${uploadUrl(slug, file, two)} 2x` };
}

/** Rendered width (CSS px) of the picture for a layout and size, used to choose the copy to load. */
export function figureWidth(f: Pick<EntryFigure, 'layout' | 'size'>): number {
	if (f.layout === 'full') return 1200;
	const side = { small: 220, medium: 300, large: 400 };
	const center = { small: 360, medium: 520, large: 720 };
	return (f.layout === 'center' ? center : side)[f.size];
}
