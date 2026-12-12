import { describe, expect, it } from 'vitest';
import { cloneSettings, diffSettings, safeAccent, type SettingsDraft } from './preview';

const base: SettingsDraft = {
	layout: 'explore',
	coverPreset: 'harbor',
	accent: '#286578',
	navGroups: ['world', 'time'],
	sections: [
		{ id: 's1', type: 'intro', title: 'Overview', enabled: true },
		{ id: 's2', type: 'feature', title: 'Featured', enabled: true },
		{ id: 's3', type: 'activity', title: 'Recent edits', enabled: false }
	]
};

describe('dashboard preview helpers', () => {
	it('clones settings without mutating the source store object', () => {
		const draft = cloneSettings(base);
		draft.layout = 'directory';
		draft.coverPreset = 'observatory';
		draft.accent = '#8a3a2a';
		draft.navGroups.push('sessions');
		draft.sections[0].enabled = false;
		draft.sections[0].title = 'Changed';

		expect(base.layout).toBe('explore');
		expect(base.coverPreset).toBe('harbor');
		expect(base.accent).toBe('#286578');
		expect(base.navGroups).toEqual(['world', 'time']);
		expect(base.sections[0]).toEqual({ id: 's1', type: 'intro', title: 'Overview', enabled: true });
	});

	it('reports no changes when draft matches saved settings', () => {
		const draft = cloneSettings(base);
		expect(diffSettings(base, draft)).toEqual([]);
	});

	it('detects layout, cover, accent, navigation, and section changes with readable labels', () => {
		const draft = cloneSettings(base);
		draft.layout = 'session';
		draft.coverPreset = 'observatory';
		draft.accent = '#8a3a2a';
		draft.navGroups = ['world'];
		draft.sections[2].enabled = true;

		const changes = diffSettings(base, draft, {
			layouts: { explore: 'Exploration', session: 'Session', directory: 'Directory' },
			covers: { harbor: 'Harbor', observatory: 'Observatory' }
		});

		expect(changes).toEqual([
			{ field: 'layout', label: 'Layout: Exploration → Session' },
			{ field: 'cover', label: 'Cover: Harbor → Observatory' },
			{ field: 'accent', label: 'Accent: #286578 → #8a3a2a' },
			{ field: 'nav', label: 'Navigation updated' },
			{ field: 'sections', label: 'Sections updated' }
		]);
	});

	it('ignores accent hex case differences and falls back on invalid accent values', () => {
		const draft = cloneSettings(base);
		draft.accent = '#286578'.toUpperCase();
		expect(diffSettings(base, draft)).toEqual([]);

		expect(safeAccent('#1f6a85', '#286578')).toBe('#1f6a85');
		expect(safeAccent('not-a-color', '#286578')).toBe('#286578');
	});

	it('detects campaign name and tagline changes', () => {
		const withIdentity: SettingsDraft = { ...base, name: 'The Long Spring', tagline: 'Europe, 1923.' };
		const draft = cloneSettings(withIdentity);
		draft.name = 'The Long Autumn';
		draft.tagline = 'Europe, 1924.';
		expect(diffSettings(withIdentity, draft)).toEqual([
			{ field: 'name', label: 'Campaign name updated' },
			{ field: 'tagline', label: 'Tagline updated' }
		]);
	});
});
