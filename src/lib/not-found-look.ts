// The campaign's 404 page (Campaign Settings → Appearance → 404 Page Builder).
// It shares the login page's scene settings (background, focal point, overlay,
// card position; see #lib/login-look) and adds the words and one button.
import { defaultScene, normalizeScene, oneOf, type SceneSettings } from './login-look';

/** Where the primary button goes: existing app routes only. */
export type NotFoundTarget = 'home' | 'bookmarks' | 'maps' | 'relations' | 'login';

export const NOT_FOUND_TARGETS: { id: NotFoundTarget; label: string }[] = [
	{ id: 'home', label: 'Campaign Home' },
	{ id: 'bookmarks', label: 'Bookmarks' },
	{ id: 'maps', label: 'Maps' },
	{ id: 'relations', label: 'Relations' },
	{ id: 'login', label: 'Sign In' }
];

export interface NotFoundAppearance extends SceneSettings {
	heading: string;
	message: string;
	buttonLabel: string;
	buttonTarget: NotFoundTarget;
}

/** Saved on the campaign (optional; missing means the default 404 design). */
export interface CampaignNotFoundPage {
	appearance: NotFoundAppearance;
	savedAt: string;
	savedBy: string;
}

/** What NotFoundScene draws. */
export interface NotFoundLook {
	appearance: NotFoundAppearance;
	imageUrl: string | null;
	/** the button's address, already checked against what the visitor may open */
	href: string;
}

export const HEADING_MAX = 80;
export const MESSAGE_MAX = 300;
export const BUTTON_MAX = 40;

export function defaultNotFoundAppearance(): NotFoundAppearance {
	return {
		...defaultScene(),
		heading: 'Page not found',
		message: 'This page doesn’t exist, has moved, or isn’t shared with you.',
		buttonLabel: 'Back to campaign home',
		buttonTarget: 'home'
	};
}

function text(v: unknown, max: number, d: string): string {
	const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
	return t || d;
}

export function normalizeNotFoundAppearance(input: unknown): NotFoundAppearance {
	const d = defaultNotFoundAppearance();
	const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
	return {
		...normalizeScene(o),
		heading: text(o.heading, HEADING_MAX, d.heading),
		message: text(o.message, MESSAGE_MAX, d.message),
		buttonLabel: text(o.buttonLabel, BUTTON_MAX, d.buttonLabel),
		buttonTarget: oneOf(o.buttonTarget, NOT_FOUND_TARGETS.map((t) => t.id), d.buttonTarget)
	};
}

/**
 * The button's address. Campaign pages need a signed-in member: anyone else
 * gets Sign In (which returns to the campaign afterwards). Sign In for a
 * signed-in member goes to /login, which sends them straight on to the campaign.
 */
export function notFoundHref(target: NotFoundTarget, slug: string, member: boolean): string {
	const home = `/c/${slug}`;
	if (target === 'login' || !member) return `/login?next=${encodeURIComponent(home)}`;
	return target === 'home' ? home : `${home}/${target}`;
}
