// Shared by the browser (the adjustment preview) and the server (the real
// ICO conversion), so what the GM sees in the dialog is what gets written.

/** The resolutions written into every generated ICO file. */
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;

/** Sizes shown in the adjustment dialog's previews. */
export const PREVIEW_SIZES = [16, 32, 48, 128] as const;

/** Source images can be this big (the generated ICO must stay under 1 MB). */
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

/** Below this the dialog warns that the icon may look soft. */
export const RECOMMENDED_SIDE = 256;

export const ZOOM_MIN = 0.2;
export const ZOOM_MAX = 8;

export type IconLayout = {
	/** fit: the whole image shows, padded to a square; fill: the image covers the square, cropping the long side */
	mode: 'fit' | 'fill';
	/** extra scale on top of fit/fill, 1 = none */
	zoom: number;
	/** offset of the image centre from the square's centre, as a fraction of the square's side */
	x: number;
	y: number;
	/** null = transparent, otherwise #rrggbb */
	background: string | null;
};

export const defaultIconLayout = (): IconLayout => ({ mode: 'fit', zoom: 1, x: 0, y: 0, background: null });

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Anything from a form or JSON becomes a valid layout. */
export function normalizeIconLayout(raw: unknown): IconLayout {
	const d = defaultIconLayout();
	if (!raw || typeof raw !== 'object') return d;
	const r = raw as Record<string, unknown>;
	const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
	return {
		mode: r.mode === 'fill' ? 'fill' : 'fit',
		zoom: num(r.zoom, ZOOM_MIN, ZOOM_MAX, 1),
		x: num(r.x, -1, 1, 0),
		y: num(r.y, -1, 1, 0),
		background: typeof r.background === 'string' && /^#[0-9a-f]{6}$/i.test(r.background) ? r.background.toLowerCase() : null
	};
}

/** Where a width×height image lands on a size×size square (fractional pixels). */
export function iconRect(width: number, height: number, size: number, layout: IconLayout) {
	const base = layout.mode === 'fill' ? size / Math.min(width, height) : size / Math.max(width, height);
	const scale = base * layout.zoom;
	const w = width * scale;
	const h = height * scale;
	return { x: (size - w) / 2 + layout.x * size, y: (size - h) / 2 + layout.y * size, w, h, scale };
}

/** What the uploader accepts, for the file picker and the formats tooltip. */
export const SITE_ICON_FORMATS = [
	{ label: 'ICO', ext: ['.ico'], mime: ['image/x-icon', 'image/vnd.microsoft.icon'] },
	{ label: 'PNG', ext: ['.png'], mime: ['image/png'] },
	{ label: 'JPEG', ext: ['.jpg', '.jpeg'], mime: ['image/jpeg'] },
	{ label: 'WebP', ext: ['.webp'], mime: ['image/webp'] },
	{ label: 'GIF', ext: ['.gif'], mime: ['image/gif'] },
	{ label: 'SVG', ext: ['.svg'], mime: ['image/svg+xml'] },
	{ label: 'BMP', ext: ['.bmp'], mime: ['image/bmp'] },
	{ label: 'TIFF', ext: ['.tif', '.tiff'], mime: ['image/tiff'] },
	{ label: 'AVIF', ext: ['.avif'], mime: ['image/avif'] },
	{ label: 'HEIC/HEIF', ext: ['.heic', '.heif'], mime: ['image/heic', 'image/heif'] }
] as const;

export const SITE_ICON_ACCEPT = SITE_ICON_FORMATS.flatMap((f) => [...f.ext, ...f.mime]).join(',');
