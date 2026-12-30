import { accentVars, contrast, DEFAULT_ACCENT, lit, readableOn } from './color';
import { hexToRgb } from './art/util';
import type { Theme, ThemeColors } from './types';

// Campaign themes. Shared by the server (validation, published CSS) and the
// Appearance editor (live preview), so the preview and the published
// dashboard come from the same code.
//
// Every standard setting becomes a CSS custom property on the campaign's
// theme scope, [data-ledger-theme="<campaign id>"]. The three dashboard
// layouts and every section read those properties, so one theme drives all of
// them, and so do Campaign Settings, the profile page and the sidebar's
// account box. Sign-in and account (/account) pages sit outside the scope.
// ?appearance=plain shows a campaign page without its theme.

// ---------- fonts ----------

export interface FontChoice {
	id: string;
	label: string;
	/** full stack: the webfont first, then a readable local fallback */
	stack: string;
	fallbackLabel: string;
	kind: 'serif' | 'sans' | 'display';
}

// All self-hosted through Fontsource (imported in app.css); nothing is loaded
// from a third-party CDN. A browser downloads a face only when it is used.
export const FONTS: FontChoice[] = [
	{ id: 'share-tech', label: 'Share Tech', stack: "'Share Tech', 'Inter', system-ui, sans-serif", fallbackLabel: 'Inter / system sans', kind: 'display' },
	{ id: 'roboto', label: 'Roboto', stack: "'Roboto', system-ui, 'Segoe UI', sans-serif", fallbackLabel: 'System sans', kind: 'sans' },
	{ id: 'chakra-petch', label: 'Chakra Petch', stack: "'Chakra Petch', 'Atkinson Hyperlegible', system-ui, sans-serif", fallbackLabel: 'Atkinson Hyperlegible', kind: 'display' },
	{ id: 'fraunces', label: 'Fraunces', stack: "'Fraunces', 'Iowan Old Style', Georgia, serif", fallbackLabel: 'Georgia', kind: 'serif' },
	{ id: 'literata', label: 'Literata', stack: "'Literata', 'Iowan Old Style', Georgia, serif", fallbackLabel: 'Georgia', kind: 'serif' },
	{ id: 'eb-garamond', label: 'EB Garamond', stack: "'EB Garamond', Garamond, 'Times New Roman', serif", fallbackLabel: 'Garamond / Times', kind: 'serif' },
	{ id: 'lora', label: 'Lora', stack: "'Lora', Cambria, Georgia, serif", fallbackLabel: 'Cambria / Georgia', kind: 'serif' },
	{ id: 'merriweather', label: 'Merriweather', stack: "'Merriweather', Georgia, serif", fallbackLabel: 'Georgia', kind: 'serif' },
	{ id: 'cinzel', label: 'Cinzel (capitals)', stack: "'Cinzel', 'Trajan Pro', 'Palatino Linotype', Georgia, serif", fallbackLabel: 'Palatino / Georgia', kind: 'display' },
	{ id: 'atkinson', label: 'Atkinson Hyperlegible', stack: "'Atkinson Hyperlegible', system-ui, -apple-system, 'Segoe UI', sans-serif", fallbackLabel: 'System sans', kind: 'sans' },
	{ id: 'inter', label: 'Inter', stack: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", fallbackLabel: 'System sans', kind: 'sans' },
	{ id: 'source-sans', label: 'Source Sans 3', stack: "'Source Sans 3', system-ui, 'Segoe UI', sans-serif", fallbackLabel: 'System sans', kind: 'sans' },
	{ id: 'system-serif', label: 'System serif (no download)', stack: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif", fallbackLabel: '—', kind: 'serif' },
	{ id: 'system-sans', label: 'System sans (no download)', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", fallbackLabel: '—', kind: 'sans' }
];

/** The Ledger font defaults use Roboto for lore and Inter for the interface. */
export const BODY_DEFAULT = 'ledger';

export function fontStack(id: string): string | null {
	return FONTS.find((f) => f.id === id)?.stack ?? null;
}

// ---------- defaults ----------

export const COLOR_KEYS: { key: keyof ThemeColors; label: string; hint: string }[] = [
	{ key: 'background', label: 'Page background', hint: 'Behind everything' },
	{ key: 'panel', label: 'Panels and cards', hint: 'Cards, lists, search' },
	{ key: 'sidebar', label: 'Sidebar', hint: 'Navigation column' },
	{ key: 'heading', label: 'Headings', hint: 'Titles and section headings' },
	{ key: 'text', label: 'Body text', hint: 'Lore and lists' },
	{ key: 'muted', label: 'Muted text', hint: 'Dates, counts, hints' },
	{ key: 'link', label: 'Links', hint: 'Entry links' },
	{ key: 'accent', label: 'Accent', hint: 'Highlights, current page, selected items' },
	{ key: 'button', label: 'Buttons', hint: 'Primary button fill' },
	{ key: 'buttonText', label: 'Button text', hint: 'Text on primary buttons' },
	{ key: 'border', label: 'Borders', hint: 'Rules and outlines' },
	{ key: 'focus', label: 'Keyboard focus', hint: 'Focus ring' },
	{ key: 'primary', label: 'Primary', hint: 'Banner frames, rules, button fill when Buttons is unset' },
	{ key: 'secondary', label: 'Secondary', hint: 'Card subtitles, tags, lore callouts' }
];

export function defaultTheme(): Theme {
	return {
		banner: {
			source: 'none',
			image: null,
			focusX: 50,
			focusY: 50,
			zoom: 1,
			heightDesktop: 280,
			heightMobile: 180,
			overlayColor: '#120e0a',
			overlayOpacity: 45,
			titleAlign: 'start',
			gradient: 'none',
			gradientColor: null,
			gradientStrength: 70,
			border: 'none',
			logo: null,
			favicon: null
		},
		sidebar: { image: null, focusX: 50, focusY: 50 },
		type: {
			headingFont: 'share-tech',
			bodyFont: BODY_DEFAULT,
			headingScale: 1,
			headingWeight: 400,
			headingLineHeight: 1.15,
			bodySize: 16,
			bodyWeight: 400,
			bodyLineHeight: 1.5,
			uiFont: BODY_DEFAULT,
			headingTracking: -0.01,
			bodyTracking: 0
		},
		colors: {
			background: null,
			panel: null,
			sidebar: null,
			heading: null,
			text: null,
			muted: null,
			link: null,
			accent: null,
			button: null,
			buttonText: null,
			border: null,
			focus: null,
			primary: null,
			secondary: null
		},
		shape: {
			radius: 4,
			borderWidth: 1,
			shadow: 'hard',
			contentWidth: 0,
			spacing: 1,
			density: 'comfortable',
			cardOpacity: 100,
			navStyle: 'plain',
			buttonStyle: 'solid',
			buttonShape: 'rounded'
		},
		background: { image: null, position: 'center', repeat: 'no-repeat', size: 'cover', fixed: false, overlayColor: '#000000', overlayOpacity: 0 },
		customCss: ''
	};
}

// ---------- validation ----------

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, min: number, max: number, fallback: number, step = 0) => {
	const n = typeof v === 'number' ? v : Number(v);
	if (!Number.isFinite(n)) return fallback;
	const c = Math.min(max, Math.max(min, n));
	return step ? Number((Math.round(c / step) * step).toFixed(4)) : c;
};
const oneOf = <T extends string>(v: unknown, opts: readonly T[], fallback: T): T => (opts.includes(v as T) ? (v as T) : fallback);
const color = (v: unknown): string | null => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null);
const IMAGE_NAME = /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/;
const FAVICON_NAME = /^[a-f0-9]{16,64}\.(ico|png|jpe?g|webp|gif)$/;

/** Coerce anything (form JSON, stored data) into a valid Theme. Unknown keys are dropped. */
export function normalizeTheme(input: unknown): Theme {
	const d = defaultTheme();
	const t = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof Theme, Record<string, unknown>>> & { customCss?: unknown };
	const b = t.banner ?? {};
	const bg = t.background ?? {};
	const bgImage = typeof bg.image === 'string' && IMAGE_NAME.test(bg.image) ? bg.image : null;
	const sb = t.sidebar ?? {};
	const ty = t.type ?? {};
	const c = t.colors ?? {};
	const s = t.shape ?? {};
	const fontOk = (id: unknown, allowDefault: boolean, fb: string) =>
		typeof id === 'string' && (fontStack(id) || (allowDefault && id === BODY_DEFAULT)) ? id : fb;
	const image = typeof b.image === 'string' && IMAGE_NAME.test(b.image) ? b.image : null;
	let source = oneOf(b.source, ['none', 'cover', 'upload'] as const, d.banner.source);
	if (source === 'upload' && !image) source = 'none';
	return {
		banner: {
			source,
			image,
			focusX: num(b.focusX, 0, 100, d.banner.focusX, 1),
			focusY: num(b.focusY, 0, 100, d.banner.focusY, 1),
			zoom: num(b.zoom, 1, 3, d.banner.zoom, 0.05),
			heightDesktop: num(b.heightDesktop, 120, 560, d.banner.heightDesktop, 1),
			heightMobile: num(b.heightMobile, 100, 400, d.banner.heightMobile, 1),
			overlayColor: color(b.overlayColor) ?? d.banner.overlayColor,
			overlayOpacity: num(b.overlayOpacity, 0, 90, d.banner.overlayOpacity, 1),
			titleAlign: oneOf(b.titleAlign, ['start', 'center', 'end'] as const, d.banner.titleAlign),
			gradient: oneOf(b.gradient, ['none', 'bottom', 'top', 'both', 'radial'] as const, d.banner.gradient),
			gradientColor: color(b.gradientColor),
			gradientStrength: num(b.gradientStrength, 0, 100, d.banner.gradientStrength, 1),
			border: oneOf(b.border, ['none', 'line', 'double', 'frame'] as const, d.banner.border),
			logo: typeof b.logo === 'string' && IMAGE_NAME.test(b.logo) ? b.logo : null,
			favicon: typeof b.favicon === 'string' && FAVICON_NAME.test(b.favicon) ? b.favicon : null
		},
		sidebar: {
			image: typeof sb.image === 'string' && IMAGE_NAME.test(sb.image) ? sb.image : null,
			focusX: num(sb.focusX, 0, 100, d.sidebar.focusX, 1),
			focusY: num(sb.focusY, 0, 100, d.sidebar.focusY, 1)
		},
		type: {
			headingFont: fontOk(ty.headingFont, false, d.type.headingFont),
			bodyFont: fontOk(ty.bodyFont, true, d.type.bodyFont),
			headingScale: num(ty.headingScale, 0.8, 1.4, 1, 0.05),
			headingWeight: num(ty.headingWeight, 400, 800, 600, 100),
			headingLineHeight: num(ty.headingLineHeight, 1, 1.6, 1.15, 0.05),
			bodySize: num(ty.bodySize, 14, 22, 16, 1),
			bodyWeight: num(ty.bodyWeight, 300, 600, 400, 100),
			bodyLineHeight: num(ty.bodyLineHeight, 1.3, 2, 1.5, 0.05),
			uiFont: fontOk(ty.uiFont, true, d.type.uiFont),
			headingTracking: num(ty.headingTracking, -0.05, 0.2, d.type.headingTracking, 0.005),
			bodyTracking: num(ty.bodyTracking, -0.02, 0.1, d.type.bodyTracking, 0.005)
		},
		colors: Object.fromEntries(COLOR_KEYS.map(({ key }) => [key, color(c[key])])) as unknown as ThemeColors,
		shape: {
			radius: num(s.radius, 0, 28, d.shape.radius, 1),
			borderWidth: num(s.borderWidth, 0, 4, 1, 1),
			shadow: oneOf(s.shadow, ['none', 'subtle', 'raised', 'hard'] as const, d.shape.shadow),
			contentWidth: s.contentWidth === 0 || s.contentWidth === '0' ? 0 : num(s.contentWidth, 40, 120, 0, 1),
			spacing: num(s.spacing, 0.75, 1.5, 1, 0.05),
			density: oneOf(s.density, ['compact', 'comfortable'] as const, 'comfortable'),
			cardOpacity: num(s.cardOpacity, 40, 100, 100, 1),
			navStyle: oneOf(s.navStyle, ['plain', 'pill', 'underline', 'solid'] as const, 'plain'),
			buttonStyle: oneOf(s.buttonStyle, ['solid', 'outline', 'soft'] as const, 'solid'),
			buttonShape: oneOf(s.buttonShape, ['rounded', 'pill', 'square'] as const, 'rounded')
		},
		background: {
			image: bgImage,
			position: oneOf(bg.position, ['center', 'top', 'bottom', 'left', 'right'] as const, 'center'),
			repeat: oneOf(bg.repeat, ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'] as const, 'no-repeat'),
			size: oneOf(bg.size, ['cover', 'contain', 'auto'] as const, 'cover'),
			fixed: bg.fixed === true,
			overlayColor: color(bg.overlayColor) ?? d.background.overlayColor,
			overlayOpacity: num(bg.overlayOpacity, 0, 95, 0, 1)
		},
		customCss: typeof t.customCss === 'string' ? (t.customCss as string).slice(0, CUSTOM_CSS_MAX) : ''
	};
}

export const CUSTOM_CSS_MAX = 20000;

// ---------- palette ----------

/** Fills the gaps of a palette with a light page. */
const LIGHT = { background: '#eef5ea', panel: '#dfecd8', text: '#0b1808', muted: '#45593c', border: '#9dbb90', focus: '#2c6623' };
/** The Ledger default (app.css), which also fills the gaps of a dark palette. */
const DARK = { background: '#091106', panel: '#132710', text: '#dbebd3', muted: '#a0c791', border: '#2d5423', focus: '#92d879' };
/** Status colours for a light page; app.css has the ones for dark. */
const LIGHT_STATUS = { '--hidden': '#9c2f22', '--warn': '#6c4d06', '--info': '#2b5a56', '--tone-ally': '#455925', '--tone-neutral': '#5a5a50', '--tone-rival': '#9c2f22' };

function luminance(hex: string): number {
	const [r, g, b] = hexToRgb(hex).map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * When a GM sets any surface or text colour, the palette becomes fixed (it no
 * longer builds on the Ledger default) and every unset colour is filled to
 * match, light or dark, so a half-finished palette never
 * puts light text on a light page.
 */
export function resolvePalette(c: ThemeColors): { fixed: boolean; dark: boolean; colors: ThemeColors } {
	const fixed = !!(c.background || c.panel || c.text || c.sidebar);
	if (!fixed) return { fixed, dark: true, colors: c };
	const ref = c.background ?? c.panel ?? (c.text ? (luminance(c.text) > 0.4 ? DARK.background : LIGHT.background) : LIGHT.background);
	const dark = luminance(ref) < 0.3;
	const base = dark ? DARK : LIGHT;
	return {
		fixed,
		dark,
		colors: {
			...c,
			background: c.background ?? base.background,
			panel: c.panel ?? base.panel,
			text: c.text ?? base.text,
			muted: c.muted ?? base.muted,
			border: c.border ?? base.border,
			focus: c.focus ?? base.focus
		}
	};
}

/** Text for a button colour when none is chosen: white, or near-black where white is hard to read. */
const onButton = (button: string) => (contrast('#ffffff', button) >= 4.5 ? '#ffffff' : '#0b1808');

export interface ContrastCheck {
	label: string;
	ratio: number;
	ok: boolean;
	min: number;
}

/** Readability checks for the editor. Only pairs the GM has actually set are reported. */
export function contrastChecks(theme: Theme, accentFallback: string): ContrastCheck[] {
	const { fixed, colors: c } = resolvePalette(theme.colors);
	if (!fixed && !Object.values(theme.colors).some(Boolean)) return [];
	const bg = c.background ?? DARK.background;
	const panel = c.panel ?? DARK.panel;
	const pairs: [string, string | null, string, number][] = [
		['Body text on page', c.text, bg, 4.5],
		['Body text on panels', c.text, panel, 4.5],
		['Headings on page', c.heading ?? c.text, bg, 3],
		['Muted text on panels', c.muted, panel, 4.5],
		['Links on page', c.link ?? c.accent ?? accentFallback, bg, 4.5],
		['Button text on buttons', c.buttonText ?? onButton(c.button ?? c.primary ?? c.accent ?? accentFallback), c.button ?? c.primary ?? c.accent ?? accentFallback, 4.5],
		['Focus ring on page', c.focus, bg, 3]
	];
	return pairs
		.filter(([, fg]) => !!fg)
		.map(([label, fg, back, min]) => {
			const ratio = contrast(fg!, back);
			return { label, ratio: Math.round(ratio * 10) / 10, ok: ratio >= min, min };
		});
}

// ---------- CSS output ----------

export function scopeSelector(campaignId: string): string {
	return `[data-ledger-theme="${campaignId.replace(/[^a-z0-9_-]/gi, '')}"]`;
}

const SHADOWS = {
	none: 'none',
	subtle: '0 1px 0 rgb(0 0 0 / 0.04), 0 6px 20px -12px rgb(60 40 10 / 0.35)',
	/* the default: solid, offset, in the theme's own shade */
	hard: '4px 4px 0 var(--shade)',
	raised: '0 2px 4px rgb(0 0 0 / 0.08), 0 14px 32px -14px rgb(30 20 5 / 0.55)'
};

/** Custom properties for the standard settings. The output contains only validated values. */
export function themeVars(theme: Theme): string {
	const t = normalizeTheme(theme);
	const v: string[] = [];
	const set = (k: string, val: string | number) => v.push(`${k}:${val}`);

	set('--font-display', fontStack(t.type.headingFont)!);
	if (t.type.bodyFont !== BODY_DEFAULT) {
		set('--font-ui', fontStack(t.type.bodyFont)!);
		set('--font-lore', fontStack(t.type.bodyFont)!);
	}
	set('--heading-scale', t.type.headingScale);
	set('--heading-weight', t.type.headingWeight);
	set('--heading-lh', t.type.headingLineHeight);
	set('--text-size', `${t.type.bodySize / 16}rem`);
	set('--text-weight', t.type.bodyWeight);
	set('--text-lh', t.type.bodyLineHeight);
	if (t.type.uiFont !== BODY_DEFAULT) set('--font-ui', fontStack(t.type.uiFont)!);
	set('--heading-tracking', `${t.type.headingTracking}em`);
	set('--text-tracking', `${t.type.bodyTracking}em`);
	set('--card-opacity', `${t.shape.cardOpacity}%`);
	set('--btn-radius', t.shape.buttonShape === 'pill' ? '999px' : t.shape.buttonShape === 'square' ? '0px' : `${Math.round(t.shape.radius * 0.6)}px`);

	set('--radius', `${t.shape.radius}px`);
	set('--radius-sm', `${Math.round(t.shape.radius * 0.6)}px`);
	set('--border-w', `${t.shape.borderWidth}px`);
	set('--wall-w', `${t.shape.borderWidth ? t.shape.borderWidth + 1 : 0}px`);
	set('--shadow', SHADOWS[t.shape.shadow]);
	if (t.shape.shadow !== 'hard') {
		// soft or no shadows: buttons lie flat too
		set('--btn-shadow', 'none');
		set('--btn-shadow-hover', 'none');
		set('--press', '0px');
	}
	if (t.shape.contentWidth) set('--content-w', `${t.shape.contentWidth}rem`);
	set('--space', t.shape.spacing);
	set('--row-pad', t.shape.density === 'compact' ? '0.3rem' : '0.6rem');

	const { fixed, dark, colors: c } = resolvePalette(t.colors);
	// text colours chosen without a palette sit on the dark default: lightened only if they can't be read there
	const text = (color: string) => (fixed ? color : readableOn(color, DARK.panel));
	if (fixed) {
		set('color-scheme', dark ? 'dark' : 'light');
		set('--paper', c.background!);
		set('--surface', c.panel!);
		set('--surface-2', `color-mix(in srgb, ${c.panel} 70%, ${c.background})`);
		set('--surface-3', `color-mix(in srgb, ${c.panel} 45%, ${c.background})`);
		set('--ink', c.text!);
		set('--ink-2', `color-mix(in srgb, ${c.text} 70%, ${c.muted})`);
		set('--ink-3', c.muted!);
		set('--rule', c.border!);
		set('--rule-strong', `color-mix(in srgb, ${c.border} 75%, ${c.text})`);
		set('--wall', c.border!);
		set('--shade', `color-mix(in srgb, ${c.border} 60%, ${c.background})`);
		set('--field', c.background!);
		set('--well', 'inset 2px 2px 0 var(--surface-2)');
		// the phosphor glow belongs to the Ledger default
		set('--glow', '0%');
		set('--crt-texture', 'none');
		set('--code-bg', '#1b1d22');
		if (!dark) {
			set('--accent-d', 'var(--accent-l)');
			set('--hover-l', 'var(--accent-l)');
			for (const [k, val] of Object.entries(LIGHT_STATUS)) set(k, val);
		}
		set('--focus', c.focus!);
	} else {
		if (c.muted) set('--ink-3', text(c.muted));
		if (c.border) {
			set('--rule', c.border);
			set('--wall', c.border);
			set('--rule-strong', `color-mix(in srgb, ${c.border} 80%, currentColor)`);
		}
		if (c.focus) set('--focus', c.focus);
	}
	if (c.sidebar) set('--sidebar-bg', c.sidebar);
	if (c.heading) set('--heading', text(c.heading));
	if (c.link) set('--link', text(c.link));
	if (c.accent) {
		// used exactly as chosen with a palette of the GM's own; on the default, accentVars keeps it readable as text
		set('--accent-l', c.accent);
		if (fixed) set('--accent-d', c.accent);
	}
	if (c.primary) set('--primary', c.primary);
	if (c.secondary) set('--secondary', c.secondary);
	const button = c.button ?? c.primary;
	if (button) {
		set('--button-bg', button);
		set('--button-hover', lit(button));
		if (!c.buttonText) set('--on-button', onButton(button));
	}
	if (c.buttonText) set('--on-button', c.buttonText);
	return v.join(';');
}

/** Rules for the settings that are choices rather than values (navigation, buttons, background). */
export function themeRules(scope: string, theme: Theme, assetBase: string | null): string {
	const t = normalizeTheme(theme);
	const out: string[] = [];
	const nav = t.shape.navStyle;
	if (nav === 'pill') out.push(`${scope} .ledger-nav-link{border-radius:999px}${scope} .ledger-nav-link[aria-current="page"]{background:var(--accent-soft);color:var(--accent)}`);
	if (nav === 'underline')
		out.push(`${scope} .ledger-nav-link{border-radius:0}${scope} .ledger-nav-link[aria-current="page"]{background:transparent;box-shadow:inset 0 -2px 0 var(--accent);color:var(--ink)}`);
	if (nav === 'solid') out.push(`${scope} .ledger-nav-link[aria-current="page"]{background:var(--button-bg,var(--accent-fill));color:var(--on-button,var(--on-accent,#fff))}`);
	const b = t.shape.buttonStyle;
	out.push(`${scope} .btn{border-radius:var(--btn-radius)}`);
	if (b === 'outline') out.push(`${scope} .btn.primary{background:transparent;color:var(--button-bg,var(--accent));border-width:2px}`);
	if (b === 'soft') out.push(`${scope} .btn.primary{background:color-mix(in srgb,var(--button-bg,var(--accent)) 16%,var(--surface));color:var(--button-bg,var(--accent));border-color:transparent}`);
	if (t.shape.cardOpacity < 100) out.push(`${scope} .ledger-card,${scope} .panel{background:color-mix(in srgb,var(--surface) var(--card-opacity),transparent)}`);
	const bg = t.background;
	if (bg.image && assetBase) {
		// The file name is validated (hex hash + image extension), so it can't break out of url("...").
		const url = `${assetBase}/${bg.image}`;
		const pos = bg.position === 'center' ? 'center' : bg.position === 'top' || bg.position === 'bottom' ? `center ${bg.position}` : `${bg.position} center`;
		const overlay = bg.overlayOpacity ? `linear-gradient(color-mix(in srgb,${bg.overlayColor} ${bg.overlayOpacity}%,transparent),color-mix(in srgb,${bg.overlayColor} ${bg.overlayOpacity}%,transparent)),` : '';
		out.push(
			`${scope}.ledger-backdrop{background-color:var(--paper);background-image:${overlay}url("${url}");background-position:${bg.overlayOpacity ? 'center,' : ''}${pos};background-repeat:${bg.overlayOpacity ? 'no-repeat,' : ''}${bg.repeat};background-size:${bg.overlayOpacity ? 'cover,' : ''}${bg.size};background-attachment:${bg.fixed ? 'fixed' : 'scroll'}}`
		);
	}
	return out.join('\n');
}

export { DEFAULT_ACCENT };
/** What new campaigns used to be given. Nobody picked these, so those campaigns follow the default. */
const FORMER_DEFAULT_ACCENTS = ['#1f6a85', '#af2e1a'];

/**
 * The campaign's accent colour. Appearance → Theme → Colours → Accent is the
 * one place to set it; when the theme leaves it unset, the accent stored on the
 * campaign record (`campaign.accent`, chosen when the campaign was made or in
 * older versions' Campaign Details) is used, so existing campaigns keep their
 * colour without a data migration. The exceptions are the earlier built-in
 * accents, which were defaults rather than choices.
 */
export function effectiveAccent(theme: Pick<Theme, 'colors'> | null | undefined, campaignAccent: string): string {
	return theme?.colors.accent ?? (FORMER_DEFAULT_ACCENTS.includes(campaignAccent.toLowerCase()) ? DEFAULT_ACCENT : campaignAccent);
}

/**
 * Full stylesheet for a campaign: the accent (see effectiveAccent), then the
 * theme's standard settings, then the scoped custom CSS. campaignAccent is the
 * stored campaign accent, used when the theme has none.
 * assetBase (e.g. /c/<slug>/theme-assets) lets the background image resolve.
 */
export function themeStylesheet(campaignId: string, campaignAccent: string, theme: Theme, scopedCustomCss: string, assetBase: string | null = null): string {
	const scope = scopeSelector(campaignId);
	return `${scope}{${accentVars(effectiveAccent(theme, campaignAccent))}${themeVars(theme)}}\n${themeRules(scope, theme, assetBase)}\n${scopedCustomCss}`;
}

// ---------- documented selectors for custom CSS ----------

export const THEME_SELECTORS: { selector: string; what: string }[] = [
	{ selector: '.ledger-banner', what: 'The banner across the top of the campaign home' },
	{ selector: '.ledger-banner-image', what: 'The banner artwork (an <img> or the generated cover)' },
	{ selector: '.ledger-banner-title', what: 'Campaign name on the banner' },
	{ selector: '.ledger-banner-tagline', what: 'Tagline under the name' },
	{ selector: '.ledger-sidebar', what: 'The navigation column (desktop)' },
	{ selector: '.ledger-nav-link', what: 'Each sidebar link; [aria-current="page"] is the current one' },
	{ selector: '.ledger-dashboard', what: 'The grid that holds the dashboard sections' },
	{ selector: '.ledger-card', what: 'Every panel or card: sections, roster cards, character summary' },
	{ selector: '.ledger-section-title', what: 'Section headings on the dashboard' },
	{ selector: '.ledger-roster', what: 'The character portraits section' },
	{ selector: '.ledger-roster-card', what: 'One portrait card in the roster' },
	{ selector: '.ledger-character', what: 'My Character: summary on the home page and the full page' },
	{ selector: '.ledger-inventory', what: 'The inventory section' },
	{ selector: '.ledger-inventory-row', what: 'One inventory row; [data-equipped="true"] when equipped' },
	{ selector: '.ledger-backdrop', what: 'The page area that carries the background image (the theme scope itself)' },
	{ selector: '.ledger-home', what: 'The World Presentation homepage' },
	{ selector: '.ledger-home-row', what: 'One homepage row; [data-columns="2"] etc. and .is-bleed when full width' },
	{ selector: '.ledger-home-block', what: 'Every homepage block; [data-block="map"] etc. names its type' },
	{ selector: '.ledger-home-banner', what: 'The homepage hero banner (title, logo, buttons)' },
	{ selector: '.ledger-home-header', what: 'The campaign header block' },
	{ selector: '.ledger-entry-banner', what: 'The banner across the top of an entry; .ledger-entry-banner-name is the name on it' },
	{ selector: '.ledger-entry-card', what: 'Entry cards; [data-variant="overlay"] etc. names the card style' },
	{ selector: '.ledger-entry-card-title', what: 'Title inside an entry card' },
	{ selector: '.ledger-primer', what: 'The World Primer block' },
	{ selector: '.ledger-directory', what: 'The world directory tree (homepage block and directory pages)' },
	{ selector: '.ledger-widget', what: 'Calendar, timeline, map and statistics widgets' },
	{ selector: '.ledger-settings', what: 'Campaign Settings and your profile page (the main area beside the sidebar)' },
	{ selector: '.rich-text', what: 'Rich text; .rt-callout, .rt-spoiler, .rt-details, .rt-table, .rt-quote inside it' },
];
