import { describe, expect, it } from 'vitest';
import { defaultTheme, normalizeTheme } from '#lib/theme';
import type { Theme } from '#lib/types';
import { builtInLook, FORMER_PRESETS } from './former-presets';
import { CURRENT_VERSION, migrate, presetsUpgrade } from './migrations';
import { createSeed } from './seed';

// Data version 20: the theme presets are gone, and themes saved from one go
// back to the built-in look with their custom CSS.

const CSS = '.ledger-card { border-style: dashed; }';
function fromPreset(id: string, change: (t: Theme) => void = () => {}): Theme {
	const t = defaultTheme() as unknown as Record<string, Record<string, unknown>>;
	const p = FORMER_PRESETS.find((x) => x.id === id)!;
	for (const [part, values] of Object.entries(p.theme)) Object.assign(t[part], values);
	const theme = normalizeTheme({ ...t, customCss: CSS });
	change(theme);
	return theme;
}

describe('default font upgrade', () => {
	it('updates active default headings and keeps custom settings and saved copies', () => {
		const d = createSeed();
		const theme = { ...defaultTheme(), customCss: CSS };
		theme.type.headingFont = 'chakra-petch';
		theme.type.headingWeight = 600;
		const custom = { ...theme, type: { ...theme.type, uiFont: 'atkinson' } };
		const previous = { theme, publishedAt: '', publishedBy: '' };
		const saved = { id: 's', name: 'Old theme', theme, savedAt: '', savedBy: '' };
		d.themes = [{
			campaignId: d.campaigns[0].id, published: previous, history: [previous],
			drafts: [{ userId: 'u', theme: custom, updatedAt: '' }], library: [saved]
		}];
		const up = migrate({ ...d, version: 20 } as never)!.data.themes[0];
		expect(up.published!.theme).toEqual({ ...defaultTheme(), customCss: CSS });
		expect(up.drafts[0].theme).toEqual(custom);
		expect(up.history).toEqual([previous]);
		expect(up.library).toEqual([saved]);
	});
});

describe('themes saved from a preset', () => {
	it.each(FORMER_PRESETS.map((p) => p.id))('%s goes back to the built-in look and keeps its custom CSS', (id) => {
		expect(builtInLook(fromPreset(id))).toEqual({ ...defaultTheme(), customCss: CSS });
	});
	it('keeps images, the page background, layout and what was changed on top', () => {
		const set = (t: Theme) => {
			t.banner.source = 'upload';
			t.banner.image = 'abcdef0123456789.webp';
			t.banner.logo = 'abcdef0123456780.webp';
			t.banner.favicon = 'abcdef0123456781.ico';
			t.background.image = 'abcdef0123456782.webp';
			t.shape.contentWidth = 1100;
			t.shape.radius = 13;
			t.colors.accent = '#ffcc00';
		};
		const expected = { ...defaultTheme(), customCss: CSS };
		set(expected);
		expect(builtInLook(fromPreset('gothic', set))).toEqual(expected);
	});
	it('drops a heading colour that only worked on a light preset', () => {
		expect(builtInLook(fromPreset('parchment', (t) => (t.colors.heading = '#200000'))).colors.heading).toBeNull();
	});
	it('leaves a palette someone chose themselves alone', () => {
		const mine = fromPreset('modern', (t) => (t.colors.background = '#101820'));
		expect(builtInLook(mine)).toBe(mine);
		const plain = defaultTheme();
		expect(builtInLook(plain)).toBe(plain);
	});
	it('updates the published theme and drafts, and keeps the old version in the history', () => {
		const old = { theme: fromPreset('industrial'), publishedAt: '2026-01-01T00:00:00.000Z', publishedBy: 'Inés' };
		const saved = { id: 's', name: 'Mine', theme: fromPreset('gothic'), savedAt: '', savedBy: '' };
		const row = { campaignId: 'c', published: old, history: [], drafts: [{ userId: 'u', theme: fromPreset('sci-fi'), updatedAt: '' }], library: [saved] };
		const [next] = presetsUpgrade([row]);
		expect(next.published).toEqual({ ...old, theme: { ...defaultTheme(), customCss: CSS } });
		expect(next.drafts[0].theme).toEqual({ ...defaultTheme(), customCss: CSS });
		expect(next.history).toEqual([old]);
		expect(next.library).toEqual([saved]);
		expect(presetsUpgrade([next])).toEqual([next]);
	});
	it('runs when a version 19 ledger is opened', () => {
		const d = createSeed();
		const campaignId = d.campaigns[0].id;
		d.themes = [{ campaignId, published: { theme: fromPreset('modern'), publishedAt: '', publishedBy: '' }, history: [], drafts: [] }];
		const up = migrate({ ...d, version: 19 } as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		expect(up.themes[0].published!.theme).toEqual({ ...defaultTheme(), customCss: CSS });
	});
});
