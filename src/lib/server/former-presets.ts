import { contrast } from '#lib/color';
import { defaultTheme } from '#lib/theme';
import type { Theme } from '#lib/types';

// The theme presets Appearance offered up to data version 19. A theme saved
// from one holds the preset's values, not its name, so they are kept here to
// recognise those themes (see builtInLook). Nothing offers them any more: don't
// add to this list or change it.

type Settings = Partial<Record<'type' | 'colors' | 'shape' | 'banner', Record<string, unknown>>>;

export const FORMER_PRESETS: { id: string; theme: Settings }[] = [
	{
		id: 'parchment',
		theme: {
			type: { headingFont: 'cinzel', bodyFont: 'eb-garamond', uiFont: 'ledger', headingScale: 1.05, headingWeight: 600, bodySize: 18, headingTracking: 0.02 },
			colors: { background: '#efe2c4', panel: '#f8f0dc', sidebar: '#e6d5b0', heading: '#3d2a17', text: '#33261a', muted: '#6e5a40', link: '#8c2f1c', accent: '#8c2f1c', primary: '#7a5a2a', secondary: '#8a6d3b', border: '#cdb88f' },
			shape: { radius: 4, borderWidth: 2, shadow: 'subtle', navStyle: 'underline', buttonStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'double', gradientStrength: 70 }
		}
	},
	{
		id: 'dark-fantasy',
		theme: {
			type: { headingFont: 'eb-garamond', bodyFont: 'lora', headingWeight: 600, headingScale: 1.1, bodySize: 17 },
			colors: { background: '#15120f', panel: '#211c17', sidebar: '#1a1612', heading: '#f1dcb2', text: '#ece0cc', muted: '#b0a28c', link: '#e6b062', accent: '#d99a3b', primary: '#a8432a', secondary: '#c9a46a', border: '#3d332a', button: '#a8432a', buttonText: '#fff7ea' },
			shape: { radius: 6, borderWidth: 1, shadow: 'raised', navStyle: 'solid', cardOpacity: 92 },
			banner: { gradient: 'bottom', border: 'frame', overlayOpacity: 30 }
		}
	},
	{
		id: 'gothic',
		theme: {
			type: { headingFont: 'cinzel', bodyFont: 'merriweather', headingWeight: 700, headingTracking: 0.04, bodySize: 16, bodyLineHeight: 1.7 },
			colors: { background: '#0f0d12', panel: '#1b1720', sidebar: '#141118', heading: '#efe6f2', text: '#e6dfe8', muted: '#a89cad', link: '#e0707f', accent: '#b3263a', primary: '#7d1a2c', secondary: '#9d8fb0', border: '#352c3c', button: '#8f1d31' },
			shape: { radius: 2, borderWidth: 1, shadow: 'raised', navStyle: 'underline', buttonShape: 'square' },
			banner: { gradient: 'both', border: 'double', overlayOpacity: 35 }
		}
	},
	{
		id: 'post-apocalyptic',
		theme: {
			type: { headingFont: 'source-sans', bodyFont: 'source-sans', headingWeight: 800, headingTracking: 0.06, headingScale: 1.05 },
			colors: { background: '#2a2620', panel: '#36302a', sidebar: '#231f1a', heading: '#f0c98a', text: '#e8dfcc', muted: '#b3a78f', link: '#f08a4b', accent: '#d4632a', primary: '#8f4a1d', secondary: '#a39b6d', border: '#4d443a', button: '#c0571f' },
			shape: { radius: 0, borderWidth: 2, shadow: 'none', navStyle: 'solid', buttonStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'line' }
		}
	},
	{
		id: 'sci-fi',
		theme: {
			type: { headingFont: 'inter', bodyFont: 'inter', headingWeight: 600, headingTracking: 0.02, bodySize: 16 },
			colors: { background: '#0b1220', panel: '#121c2e', sidebar: '#0e1727', heading: '#e9f4ff', text: '#dbe7f5', muted: '#93a6bd', link: '#62dbe8', accent: '#3fd0e0', primary: '#2b6cb0', secondary: '#9f7aea', border: '#22324a', button: '#1f8a9a', buttonText: '#f2fdff' },
			shape: { radius: 14, borderWidth: 1, shadow: 'raised', navStyle: 'pill', buttonShape: 'pill', cardOpacity: 88 },
			banner: { gradient: 'radial', border: 'line' }
		}
	},
	{
		id: 'industrial',
		theme: {
			type: { headingFont: 'source-sans', bodyFont: 'merriweather', uiFont: 'source-sans', headingWeight: 700, headingTracking: 0.03 },
			colors: { background: '#d9d6cf', panel: '#ecebe6', sidebar: '#c9c5bc', heading: '#1d2026', text: '#22252a', muted: '#555a61', link: '#7a5313', accent: '#b7862f', primary: '#3f4a57', secondary: '#7a5313', border: '#a9a499', button: '#3f4a57' },
			shape: { radius: 3, borderWidth: 2, shadow: 'subtle', navStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'frame' }
		}
	},
	{
		id: 'modern',
		theme: {
			type: { headingFont: 'inter', bodyFont: 'inter', headingWeight: 700, headingTracking: -0.02, bodySize: 16 },
			colors: { background: '#f4f5f7', panel: '#ffffff', sidebar: '#ffffff', heading: '#0f1115', text: '#16181d', muted: '#5b6270', link: '#2f5bea', accent: '#2f5bea', primary: '#2f5bea', secondary: '#7a5af8', border: '#e2e5ea' },
			shape: { radius: 12, borderWidth: 1, shadow: 'subtle', spacing: 1.15, navStyle: 'pill', buttonShape: 'pill' },
			banner: { gradient: 'bottom', border: 'none' }
		}
	},
	{
		id: 'minimal-light',
		theme: {
			type: { headingFont: 'system-sans', bodyFont: 'system-serif', uiFont: 'system-sans', headingWeight: 600 },
			colors: { background: '#ffffff', panel: '#ffffff', sidebar: '#fafafa', heading: '#111111', text: '#1a1a1a', muted: '#5f5f5f', link: '#1a1a1a', accent: '#111111', border: '#e6e6e6', button: '#111111' },
			shape: { radius: 0, borderWidth: 1, shadow: 'none', navStyle: 'underline', buttonStyle: 'outline', buttonShape: 'square' },
			banner: { gradient: 'none', border: 'none' }
		}
	},
	{
		id: 'minimal-dark',
		theme: {
			type: { headingFont: 'system-sans', bodyFont: 'system-sans', headingWeight: 600 },
			colors: { background: '#111214', panel: '#17181b', sidebar: '#141517', heading: '#f2f2f2', text: '#e7e7e7', muted: '#a0a0a0', link: '#f2f2f2', accent: '#d0d0d0', border: '#2a2c30', button: '#e7e7e7', buttonText: '#111214' },
			shape: { radius: 8, borderWidth: 1, shadow: 'none', navStyle: 'plain', buttonStyle: 'solid' },
			banner: { gradient: 'bottom', border: 'none' }
		}
	}
];

/** The colours that make up a palette: they only make sense together. */
const PALETTE = ['background', 'panel', 'sidebar', 'text', 'muted', 'border'];
/** The built-in panel at version 20, which text has to be readable on. */
const PANEL = '#132710';

/**
 * A theme that came from a preset, back on the built-in look; any other theme
 * as it is (the same object). A preset is recognised by its page, panel and
 * text colours. What it set is cleared, and what a Game Master changed on top
 * stays, as do images, the page background and custom CSS. Only a text colour
 * too dark for the built-in panels goes (one picked for a light preset).
 */
export function builtInLook(saved: Theme): Theme {
	const theme = saved as unknown as Settings;
	const c = theme?.colors;
	const preset = c && FORMER_PRESETS.find((p) => ['background', 'panel', 'text'].every((k) => c[k] === p.theme.colors![k]));
	if (!preset) return saved;
	const base = defaultTheme() as unknown as Required<Settings>;
	const next: Settings = { ...theme };
	for (const part of ['type', 'colors', 'shape', 'banner'] as const) {
		const mine = { ...theme[part] };
		for (const [key, value] of Object.entries(preset.theme[part] ?? {})) if (mine[key] === value) mine[key] = base[part][key];
		next[part] = mine;
	}
	for (const key of PALETTE) next.colors![key] = null;
	for (const key of ['heading', 'link', 'accent']) {
		const value = next.colors![key];
		if (typeof value === 'string' && contrast(value, PANEL) < 3) next.colors![key] = null;
	}
	// text chosen for a button that is gone
	if (!next.colors!.button && !next.colors!.primary) next.colors!.buttonText = null;
	return next as unknown as Theme;
}
