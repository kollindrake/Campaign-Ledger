import type { EntryBanner } from './types';

// The wide banner at the top of an entry's page. Every entry has one: its own
// image, else its generated landscape, else the campaign's banner artwork.
// Stored data holds only the settings that differ from the defaults (nothing
// for most entries), so everything reads through normalizeBanner.

export const BANNER_HEIGHTS: { id: EntryBanner['height']; label: string }[] = [
	{ id: 'short', label: 'Short' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'tall', label: 'Tall' }
];

/** An uploaded image's file name (see saveBannerUpload). */
const FILE = /^[a-f0-9]{16,64}\.(?:png|jpe?g|webp|gif)$/;

export function defaultBanner(image: string | null = null): EntryBanner {
	// shared artwork stays a strip; an image chosen for the entry gets room
	return { image, show: true, height: image ? 'medium' : 'short', focusX: 50, focusY: 50, showName: true };
}

const percent = (v: unknown) => {
	if (v === null || v === undefined || v === '') return 50;
	const n = Number(v);
	return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : 50;
};

/** Fill in defaults and drop anything unknown. */
export function normalizeBanner(raw: unknown): EntryBanner {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof EntryBanner, unknown>>;
	const d = defaultBanner(typeof r.image === 'string' && FILE.test(r.image) ? r.image : null);
	return {
		image: d.image,
		show: typeof r.show === 'boolean' ? r.show : d.show,
		height: BANNER_HEIGHTS.find((h) => h.id === r.height)?.id ?? d.height,
		focusX: percent(r.focusX),
		focusY: percent(r.focusY),
		showName: typeof r.showName === 'boolean' ? r.showName : d.showName
	};
}

/** The settings in a submitted form, for a banner showing `image` (checkboxes are on/absent). */
export function bannerFromForm(form: FormData, image: string | null): EntryBanner {
	return normalizeBanner({
		image,
		show: form.get('show') === 'on',
		height: form.get('height'),
		focusX: form.get('focusX'),
		focusY: form.get('focusY'),
		showName: form.get('showName') === 'on'
	});
}

/** What is stored: only what differs from the defaults, or null when nothing does. */
export function compactBanner(b: EntryBanner): Partial<EntryBanner> | null {
	const d = defaultBanner();
	const base = { ...defaultBanner(b.image), image: d.image };
	const out: Partial<EntryBanner> = {};
	for (const k of Object.keys(base) as (keyof EntryBanner)[]) if (b[k] !== base[k]) (out as Record<string, unknown>)[k] = b[k];
	return Object.keys(out).length ? out : null;
}
