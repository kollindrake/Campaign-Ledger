import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accentVars } from '#lib/color';
import { COVER_PRESETS } from '#lib/covers';
import { defaultTheme, effectiveAccent, themeStylesheet } from '#lib/theme';
import type { LedgerData } from '#lib/types';
import { createSeed } from './seed';
import { __setData } from './store';
import { actions, load, saveCover } from './campaign-settings';
import { primaryCampaign } from './instance';

let data: LedgerData;
const camp = () => primaryCampaign(data)!;
const gm = () => data.users.find((u) => u.handle === 'ines')!;

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	Object.assign(gm(), { systemRole: 'campaign_owner', status: 'active' });
	__setData(data);
});
afterEach(() => __setData(null));

function post(fields: Record<string, string>) {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	const request = new Request('http://x/?/save', { method: 'POST', body });
	return actions.save({ params: { campaign: camp().slug }, locals: { viewer: gm() } as App.Locals, request });
}

describe('Campaign Details', () => {
	it('loads text fields only', () => {
		const d = load({ params: { campaign: camp().slug }, locals: { viewer: gm() } as App.Locals });
		expect(d.settings).not.toHaveProperty('accent');
		expect(d.settings).not.toHaveProperty('coverPreset');
		expect(d).not.toHaveProperty('covers');
		expect(d.limits).toEqual({ name: 120, tagline: 200, intro: 4000 });
	});

	it('saves name, tagline and introduction without touching appearance', async () => {
		const before = { accent: camp().accent, coverPreset: camp().coverPreset, cover: structuredClone(camp().cover) };
		const other = Object.keys(COVER_PRESETS).find((k) => k !== before.coverPreset)!;
		// an older form that still posts accent and cover: both are ignored
		const out = await post({ part: 'campaign', name: '  The   Long Spring ', tagline: 'Rain', intro: 'Hello', accent: '#ff0000', cover: other });
		expect(out).toMatchObject({ saved: true });
		expect(camp()).toMatchObject({ name: 'The Long Spring', tagline: 'Rain', intro: 'Hello', ...before });
	});

	it('a form without part (older clients) does not change accent or cover either', async () => {
		const before = { accent: camp().accent, coverPreset: camp().coverPreset };
		await post({ name: 'X', tagline: '', intro: '', accent: '#ff0000', cover: 'nope', layout: camp().layout });
		expect(camp()).toMatchObject({ name: 'X', ...before });
	});

	it('names the field that failed', async () => {
		const out = await post({ part: 'campaign', name: '   ' });
		expect(out).toMatchObject({ status: 400, data: { field: 'name' } });
	});
});

describe('cover image (Appearance → Theme → Branding)', () => {
	it('saves a preset and rejects unknown ones', () => {
		const key = Object.keys(COVER_PRESETS).find((k) => k !== camp().coverPreset)!;
		expect(saveCover(camp().id, key)).toBeNull();
		expect(camp().coverPreset).toBe(key);
		expect(camp().cover).toEqual(COVER_PRESETS[key].art);
		expect(saveCover(camp().id, 'nope')).toEqual({ error: 'Pick a cover image.' });
		expect(camp().coverPreset).toBe(key);
	});
});

describe('accent colour', () => {
	it('is the theme accent, falling back to the stored campaign accent', () => {
		const t = defaultTheme();
		expect(effectiveAccent(t, '#2f6a85')).toBe('#2f6a85');
		expect(effectiveAccent(null, '#2f6a85')).toBe('#2f6a85');
		// the old built-in blue was a default nobody chose, so it follows the new default
		expect(effectiveAccent(null, '#1f6a85')).toBe('#af2e1a');
		t.colors.accent = '#aa3300';
		expect(effectiveAccent(t, '#1f6a85')).toBe('#aa3300');
	});
	it('the stylesheet derives --on-accent from the accent in use', () => {
		const t = defaultTheme();
		t.colors.accent = '#f5d76e'; // light yellow: needs dark text on top
		const css = themeStylesheet('c-x', '#1f6a85', t, '');
		expect(css).toContain(accentVars('#f5d76e').match(/--on-accent:[^;]+;/)![0]);
		expect(css).toContain('--accent-l:#f5d76e');
	});
});
