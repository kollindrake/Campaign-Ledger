import type { SceneArt } from './types';

/** Cover artwork a GM can pick for a campaign. Stored on the campaign by key and by value. */
export const COVER_PRESETS: Record<string, { label: string; art: SceneArt }> = {
	'dusk-river': {
		label: 'River city at dusk',
		art: { type: 'scene', preset: 'river-city', sky: ['#2c3c5e', '#e39a66'], far: '#5e5873', mid: '#3a3550', near: '#211e2e', sun: '#ffd79e', seed: 'cover-river' }
	},
	'night-lighthouse': {
		label: 'Harbor lighthouse at night',
		art: { type: 'scene', preset: 'lighthouse', sky: ['#0e1630', '#4a3d6e'], far: '#2a2b4a', mid: '#1d1f38', near: '#0f1124', sun: '#f3e9c6', seed: 'cover-light' }
	},
	'glass-dusk': {
		label: 'Glass plains at sunset',
		art: { type: 'scene', preset: 'prairie', sky: ['#f4b27a', '#7a4466'], far: '#a5676f', mid: '#6b4558', near: '#3a2734', sun: '#fff0c4', seed: 'cover-glass' }
	},
	'iron-rail': {
		label: 'Rail line through hills',
		art: { type: 'scene', preset: 'rail', sky: ['#5a6e8e', '#e9c08f'], far: '#7d7f96', mid: '#565973', near: '#2c2d3d', sun: '#fff1cc', seed: 'cover-rail' }
	},
	'star-dome': {
		label: 'Observatory under stars',
		art: { type: 'scene', preset: 'observatory', sky: ['#0b1026', '#2e3c6c'], far: '#232c50', mid: '#18203d', near: '#0c1024', sun: '#dfe8ff', seed: 'cover-dome' }
	},
	'red-canyon': {
		label: 'Canyon at first light',
		art: { type: 'scene', preset: 'canyon', sky: ['#f0b98a', '#9a4e4e'], far: '#b06a5e', mid: '#874848', near: '#4a2629', sun: '#fff1d0', seed: 'cover-canyon' }
	}
};
