import { defaultTheme, normalizeTheme } from './theme';
import type { Theme } from './types';

// Original theme presets for the Appearance → Theme editor. Each is a set of
// standard settings applied on top of the Ledger default; the GM's banner
// image, logo, background image and custom CSS are kept when one is applied.

export interface ThemePreset {
	id: string;
	label: string;
	description: string;
	/** swatches for the picker: page, panel, text, accent */
	swatch: [string, string, string, string];
	theme: DeepPartial<Theme>;
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export const THEME_PRESETS: ThemePreset[] = [
	{
		id: 'parchment',
		label: 'Medieval Parchment',
		description: 'Warm vellum, ink-brown text and a carved serif.',
		swatch: ['#efe2c4', '#f8f0dc', '#33261a', '#8c2f1c'],
		theme: {
			type: { headingFont: 'cinzel', bodyFont: 'eb-garamond', uiFont: 'ledger', headingScale: 1.05, headingWeight: 600, bodySize: 18, headingTracking: 0.02 },
			colors: { background: '#efe2c4', panel: '#f8f0dc', sidebar: '#e6d5b0', heading: '#3d2a17', text: '#33261a', muted: '#6e5a40', link: '#8c2f1c', accent: '#8c2f1c', primary: '#7a5a2a', secondary: '#8a6d3b', border: '#cdb88f' },
			shape: { radius: 4, borderWidth: 2, shadow: 'subtle', navStyle: 'underline', buttonStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'double', gradientStrength: 70 }
		}
	},
	{
		id: 'dark-fantasy',
		label: 'Dark Fantasy',
		description: 'Charcoal and ember, with a gilt accent.',
		swatch: ['#15120f', '#211c17', '#ece0cc', '#d99a3b'],
		theme: {
			type: { headingFont: 'eb-garamond', bodyFont: 'lora', headingWeight: 600, headingScale: 1.1, bodySize: 17 },
			colors: { background: '#15120f', panel: '#211c17', sidebar: '#1a1612', heading: '#f1dcb2', text: '#ece0cc', muted: '#b0a28c', link: '#e6b062', accent: '#d99a3b', primary: '#a8432a', secondary: '#c9a46a', border: '#3d332a', button: '#a8432a', buttonText: '#fff7ea' },
			shape: { radius: 6, borderWidth: 1, shadow: 'raised', navStyle: 'solid', cardOpacity: 92 },
			banner: { gradient: 'bottom', border: 'frame', overlayOpacity: 30 }
		}
	},
	{
		id: 'gothic',
		label: 'Gothic',
		description: 'Cathedral black, wine red and tall capitals.',
		swatch: ['#0f0d12', '#1b1720', '#e6dfe8', '#b3263a'],
		theme: {
			type: { headingFont: 'cinzel', bodyFont: 'merriweather', headingWeight: 700, headingTracking: 0.04, bodySize: 16, bodyLineHeight: 1.7 },
			colors: { background: '#0f0d12', panel: '#1b1720', sidebar: '#141118', heading: '#efe6f2', text: '#e6dfe8', muted: '#a89cad', link: '#e0707f', accent: '#b3263a', primary: '#7d1a2c', secondary: '#9d8fb0', border: '#352c3c', button: '#8f1d31' },
			shape: { radius: 2, borderWidth: 1, shadow: 'raised', navStyle: 'underline', buttonShape: 'square' },
			banner: { gradient: 'both', border: 'double', overlayOpacity: 35 }
		}
	},
	{
		id: 'post-apocalyptic',
		label: 'Post-Apocalyptic',
		description: 'Dust, rust and stencilled headings.',
		swatch: ['#2a2620', '#36302a', '#e8dfcc', '#d4632a'],
		theme: {
			type: { headingFont: 'source-sans', bodyFont: 'source-sans', headingWeight: 800, headingTracking: 0.06, headingScale: 1.05 },
			colors: { background: '#2a2620', panel: '#36302a', sidebar: '#231f1a', heading: '#f0c98a', text: '#e8dfcc', muted: '#b3a78f', link: '#f08a4b', accent: '#d4632a', primary: '#8f4a1d', secondary: '#a39b6d', border: '#4d443a', button: '#c0571f' },
			shape: { radius: 0, borderWidth: 2, shadow: 'none', navStyle: 'solid', buttonStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'line' }
		}
	},
	{
		id: 'sci-fi',
		label: 'Science Fiction',
		description: 'Deep space blue with a cyan signal.',
		swatch: ['#0b1220', '#121c2e', '#dbe7f5', '#3fd0e0'],
		theme: {
			type: { headingFont: 'inter', bodyFont: 'inter', headingWeight: 600, headingTracking: 0.02, bodySize: 16 },
			colors: { background: '#0b1220', panel: '#121c2e', sidebar: '#0e1727', heading: '#e9f4ff', text: '#dbe7f5', muted: '#93a6bd', link: '#62dbe8', accent: '#3fd0e0', primary: '#2b6cb0', secondary: '#9f7aea', border: '#22324a', button: '#1f8a9a', buttonText: '#f2fdff' },
			shape: { radius: 14, borderWidth: 1, shadow: 'raised', navStyle: 'pill', buttonShape: 'pill', cardOpacity: 88 },
			banner: { gradient: 'radial', border: 'line' }
		}
	},
	{
		id: 'industrial',
		label: 'Industrial',
		description: 'Steel grey, brass and riveted borders.',
		swatch: ['#d9d6cf', '#ecebe6', '#22252a', '#b7862f'],
		theme: {
			type: { headingFont: 'source-sans', bodyFont: 'merriweather', uiFont: 'source-sans', headingWeight: 700, headingTracking: 0.03 },
			colors: { background: '#d9d6cf', panel: '#ecebe6', sidebar: '#c9c5bc', heading: '#1d2026', text: '#22252a', muted: '#555a61', link: '#7a5313', accent: '#b7862f', primary: '#3f4a57', secondary: '#7a5313', border: '#a9a499', button: '#3f4a57' },
			shape: { radius: 3, borderWidth: 2, shadow: 'subtle', navStyle: 'solid', buttonShape: 'square' },
			banner: { gradient: 'bottom', border: 'frame' }
		}
	},
	{
		id: 'modern',
		label: 'Modern',
		description: 'Clean white surfaces, a confident blue and generous space.',
		swatch: ['#f4f5f7', '#ffffff', '#16181d', '#2f5bea'],
		theme: {
			type: { headingFont: 'inter', bodyFont: 'inter', headingWeight: 700, headingTracking: -0.02, bodySize: 16 },
			colors: { background: '#f4f5f7', panel: '#ffffff', sidebar: '#ffffff', heading: '#0f1115', text: '#16181d', muted: '#5b6270', link: '#2f5bea', accent: '#2f5bea', primary: '#2f5bea', secondary: '#7a5af8', border: '#e2e5ea' },
			shape: { radius: 12, borderWidth: 1, shadow: 'subtle', spacing: 1.15, navStyle: 'pill', buttonShape: 'pill' },
			banner: { gradient: 'bottom', border: 'none' }
		}
	},
	{
		id: 'minimal-light',
		label: 'Minimal Light',
		description: 'Almost no decoration: white, black and one accent.',
		swatch: ['#ffffff', '#ffffff', '#111111', '#111111'],
		theme: {
			type: { headingFont: 'system-sans', bodyFont: 'system-serif', uiFont: 'system-sans', headingWeight: 600 },
			colors: { background: '#ffffff', panel: '#ffffff', sidebar: '#fafafa', heading: '#111111', text: '#1a1a1a', muted: '#5f5f5f', link: '#1a1a1a', accent: '#111111', border: '#e6e6e6', button: '#111111' },
			shape: { radius: 0, borderWidth: 1, shadow: 'none', navStyle: 'underline', buttonStyle: 'outline', buttonShape: 'square' },
			banner: { gradient: 'none', border: 'none' }
		}
	},
	{
		id: 'minimal-dark',
		label: 'Minimal Dark',
		description: 'Quiet near-black with soft grey text.',
		swatch: ['#111214', '#17181b', '#e7e7e7', '#e7e7e7'],
		theme: {
			type: { headingFont: 'system-sans', bodyFont: 'system-sans', headingWeight: 600 },
			colors: { background: '#111214', panel: '#17181b', sidebar: '#141517', heading: '#f2f2f2', text: '#e7e7e7', muted: '#a0a0a0', link: '#f2f2f2', accent: '#d0d0d0', border: '#2a2c30', button: '#e7e7e7', buttonText: '#111214' },
			shape: { radius: 8, borderWidth: 1, shadow: 'none', navStyle: 'plain', buttonStyle: 'solid' },
			banner: { gradient: 'bottom', border: 'none' }
		}
	}
];

/**
 * Apply a preset to a theme. Colours, type and shape come from the Ledger
 * default plus the preset (so presets don't inherit half of the previous
 * palette). Uploaded images, banner crop and custom CSS are kept.
 */
export function applyPreset(current: Theme, presetId: string): Theme {
	const p = THEME_PRESETS.find((x) => x.id === presetId);
	if (!p) return current;
	const d = defaultTheme();
	return normalizeTheme({
		banner: { ...current.banner, ...p.theme.banner, image: current.banner.image, logo: current.banner.logo, favicon: current.banner.favicon, source: current.banner.source },
		type: { ...d.type, ...p.theme.type },
		colors: { ...d.colors, ...p.theme.colors },
		shape: { ...d.shape, contentWidth: current.shape.contentWidth, ...p.theme.shape },
		background: current.background,
		customCss: current.customCss
	});
}

/** A theme file for export: the standard settings and custom CSS, without uploaded files (they belong to the campaign). */
export function exportTheme(theme: Theme, name: string): string {
	const t = normalizeTheme(theme);
	return JSON.stringify(
		{
			format: 'campaign-ledger-theme',
			version: 1,
			name,
			theme: { ...t, banner: { ...t.banner, image: null, logo: null, favicon: null, source: t.banner.source === 'upload' ? 'cover' : t.banner.source }, background: { ...t.background, image: null } }
		},
		null,
		2
	);
}

/** Read an exported theme file. Images in the current theme are kept, since a file never carries them. */
export function importTheme(text: string, current: Theme): { theme: Theme; name: string } | { error: string } {
	let parsed: { format?: unknown; name?: unknown; theme?: unknown };
	try {
		parsed = JSON.parse(text);
	} catch {
		return { error: 'That file is not a theme: it is not valid JSON.' };
	}
	if (parsed?.format !== 'campaign-ledger-theme' || !parsed.theme) return { error: 'That file is not a Campaign Ledger theme.' };
	const t = normalizeTheme(parsed.theme);
	t.banner.image = current.banner.image;
	t.banner.logo = current.banner.logo;
	t.banner.favicon = current.banner.favicon;
	if (t.banner.source === 'upload' && !t.banner.image) t.banner.source = 'cover';
	t.background.image = current.background.image;
	return { theme: normalizeTheme(t), name: typeof parsed.name === 'string' ? parsed.name.slice(0, 60) : 'Imported theme' };
}
