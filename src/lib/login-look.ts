// The sign-in page's appearance (Campaign Settings → Appearance → Login Page
// Builder). Shared by the server (normalising saved settings, choosing which
// images may be served before sign-in) and the browser (the builder and the
// LoginScene component that draws both /login and the builder's previews).

export type LoginBackground = 'theme' | 'banner' | 'custom';
export type LoginOverlay = 'none' | 'solid' | 'linear' | 'radial';
export type LoginCardAlign = 'left' | 'center' | 'right';
export type LoginSurface = 'solid' | 'translucent' | 'paper';

/**
 * A full-page scene: background artwork, its crop and overlay, and where the
 * card sits. Shared by the sign-in page and the campaign 404 page.
 */
export interface SceneSettings {
	/** theme = the plain Ledger background; banner = the campaign banner, whatever it is now; custom = an uploaded image */
	background: LoginBackground;
	/** uploaded image (content-hash file name), used when background = custom */
	image: string | null;
	focusX: number; // 0..100 (%)
	focusY: number; // 0..100 (%)
	overlay: LoginOverlay;
	overlayColor: string; // #rrggbb
	overlayOpacity: number; // 0..95 (%)
	/** direction of a linear overlay, in degrees (180 = top to bottom) */
	overlayAngle: number;
	/** card position on wide screens; phones always centre it */
	cardAlign: LoginCardAlign;
}

export interface LoginAppearance extends SceneSettings {
	surface: LoginSurface;
	showName: boolean;
	showLogo: boolean;
}

/** Saved on the campaign (optional; missing means the built-in sign-in page). */
export interface CampaignLoginPage {
	appearance: LoginAppearance;
	savedAt: string;
	savedBy: string;
}

/** What LoginScene draws: settings plus the URLs it may load. */
export interface LoginLook {
	appearance: LoginAppearance;
	/** artwork behind the page, or null for the theme background */
	imageUrl: string | null;
	/** campaign logo, or null for the Campaign Ledger mark */
	logoUrl: string | null;
	name: string;
}

export const LINEAR_DIRECTIONS: { angle: number; label: string }[] = [
	{ angle: 180, label: 'Top to bottom' },
	{ angle: 0, label: 'Bottom to top' },
	{ angle: 90, label: 'Left to right' },
	{ angle: 270, label: 'Right to left' },
	{ angle: 135, label: 'Top left to bottom right' },
	{ angle: 225, label: 'Top right to bottom left' },
	{ angle: 45, label: 'Bottom left to top right' },
	{ angle: 315, label: 'Bottom right to top left' }
];

/**
 * Defaults. With no image the page looks exactly like the built-in sign-in
 * page; once artwork is chosen, a dark top-to-bottom gradient and the solid
 * card keep the form readable over bright pictures.
 */
export function defaultScene(): SceneSettings {
	return {
		background: 'theme',
		image: null,
		focusX: 50,
		focusY: 50,
		overlay: 'linear',
		overlayColor: '#0b0d12',
		overlayOpacity: 45,
		overlayAngle: 180,
		cardAlign: 'center'
	};
}

export function defaultLoginAppearance(): LoginAppearance {
	return { ...defaultScene(), surface: 'solid', showName: true, showLogo: true };
}

export const LOGIN_IMAGE_FILE = /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/;

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], d: T): T {
	return allowed.includes(v as T) ? (v as T) : d;
}
export function num(v: unknown, min: number, max: number, d: number): number {
	const n = typeof v === 'number' ? v : Number(v);
	return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : d;
}

/** The scene fields of anything (a form post, stored data), complete and safe. */
export function normalizeScene(input: unknown): SceneSettings {
	const d = defaultScene();
	const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
	const image = typeof o.image === 'string' && LOGIN_IMAGE_FILE.test(o.image) ? o.image : null;
	let background = oneOf(o.background, ['theme', 'banner', 'custom'] as const, d.background);
	if (background === 'custom' && !image) background = 'theme';
	const angle = num(o.overlayAngle, 0, 359, d.overlayAngle);
	return {
		background,
		image,
		focusX: num(o.focusX, 0, 100, d.focusX),
		focusY: num(o.focusY, 0, 100, d.focusY),
		overlay: oneOf(o.overlay, ['none', 'solid', 'linear', 'radial'] as const, d.overlay),
		overlayColor: typeof o.overlayColor === 'string' && /^#[0-9a-f]{6}$/i.test(o.overlayColor) ? o.overlayColor.toLowerCase() : d.overlayColor,
		overlayOpacity: num(o.overlayOpacity, 0, 95, d.overlayOpacity),
		overlayAngle: LINEAR_DIRECTIONS.some((x) => x.angle === angle) ? angle : d.overlayAngle,
		cardAlign: oneOf(o.cardAlign, ['left', 'center', 'right'] as const, d.cardAlign)
	};
}

/** Anything (a form post, stored data) to a complete, safe LoginAppearance. */
export function normalizeLoginAppearance(input: unknown): LoginAppearance {
	const d = defaultLoginAppearance();
	const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
	return {
		...normalizeScene(o),
		surface: oneOf(o.surface, ['solid', 'translucent', 'paper'] as const, d.surface),
		showName: typeof o.showName === 'boolean' ? o.showName : d.showName,
		showLogo: typeof o.showLogo === 'boolean' ? o.showLogo : d.showLogo
	};
}

function rgba(hex: string, alpha: number): string {
	const n = parseInt(hex.slice(1), 16);
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(alpha * 1000) / 1000})`;
}

/** CSS background for the overlay over the artwork ('none' when there is none). */
export function overlayCss(a: Pick<LoginAppearance, 'overlay' | 'overlayColor' | 'overlayOpacity' | 'overlayAngle'>): string {
	const op = a.overlayOpacity / 100;
	switch (a.overlay) {
		case 'solid':
			return rgba(a.overlayColor, op);
		case 'linear':
			return `linear-gradient(${a.overlayAngle}deg, ${rgba(a.overlayColor, op * 0.35)}, ${rgba(a.overlayColor, op)})`;
		case 'radial':
			return `radial-gradient(ellipse at center, ${rgba(a.overlayColor, op * 0.3)} 0%, ${rgba(a.overlayColor, op)} 100%)`;
		default:
			return 'none';
	}
}

/** Generated cover art (an SVG string) as an image URL, so it crops exactly like an uploaded picture. */
export function svgDataUrl(svg: string): string {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
