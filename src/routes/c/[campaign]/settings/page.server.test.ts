import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COVER_PRESETS } from '#lib/covers';
import { createSeed } from '#lib/server/seed';
import type { LedgerData } from '#lib/types';

let tmpDir: string;
let __setData: typeof import('#lib/server/store').__setData;
let db: typeof import('#lib/server/store').db;
let actions: typeof import('./+page.server').actions;
let load: typeof import('./+page.server').load;

let seed: LedgerData;
const user = (id: string) => seed.users.find((u) => u.id === id)!;

function formRequest(fields: Array<[string, string]>): Request {
	const fd = new FormData();
	for (const [k, v] of fields) fd.append(k, v);
	return new Request('http://localhost/c/glass-prairie/settings?/save', {
		method: 'POST',
		body: fd
	});
}

beforeAll(async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-ledger-settings-'));
	process.env.LEDGER_DATA = path.join(tmpDir, 'ledger.json');
	({ __setData, db } = await import('#lib/server/store'));
	({ actions, load } = await import('./+page.server'));
});

beforeEach(() => {
	seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(seed);
});

afterAll(() => {
	__setData?.(null);
	if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('campaign settings server load and save', () => {
	it('loads current settings, covers, and navigation groups for the GM', () => {
		const res = load({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') }
		} as Parameters<typeof load>[0]);

		expect(res.settings.layout).toBe('directory');
		expect(res.settings.coverPreset).toBe('glass-dusk');
		expect(res.settings.accent).toBe('#9a4a1f');
		expect(res.settings.navGroups).toEqual(['world', 'sessions']);
		expect(res.settings.sections.map((s) => s.id)).toEqual(['s-intro', 's-pcs', 's-sessions', 's-allies']);
		expect(res.covers).toHaveLength(Object.keys(COVER_PRESETS).length);
		expect(res.groups.map((g) => g.id)).toEqual(['world', 'time', 'sessions']);
	});

	it('returns 404 on load and save for a non-GM player', async () => {
		expect(() =>
			load({
				params: { campaign: 'glass-prairie' },
				locals: { viewer: user('u-dana') }
			} as Parameters<typeof load>[0])
		).toThrow();

		await expect(
			actions.save({
				params: { campaign: 'glass-prairie' },
				locals: { viewer: user('u-dana') },
				request: formRequest([
					['accent', '#1f6a85'],
					['cover', 'star-dome'],
					['layout', 'explore']
				])
			} as Parameters<typeof actions.save>[0])
		).rejects.toThrow();
	});

	it('saves updated visibility, titles, section order, nav groups, layout, cover, and accent', async () => {
		const result = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['accent', '#1f6a85'],
				['cover', 'star-dome'],
				['layout', 'explore'],
				['nav', 'world'],
				['nav', 'unknown-group'],
				['enabled:s-intro', 'on'],
				['title:s-intro', '  Welcome  '],
				['enabled:s-pcs', 'on'],
				['title:s-pcs', 'Player characters'],
				['enabled:s-sessions', 'on'],
				['title:s-sessions', 'Field logs'],
				['title:s-allies', 'Allies'],
				['move', 's-sessions:up']
			])
		} as Parameters<typeof actions.save>[0]);

		expect(result).toEqual({ saved: true, moved: 's-sessions:up' });

		const saved = db().campaigns.find((c) => c.slug === 'glass-prairie')!;
		expect(saved.accent).toBe('#1f6a85');
		expect(saved.coverPreset).toBe('star-dome');
		expect(saved.cover).toEqual(COVER_PRESETS['star-dome'].art);
		expect(saved.layout).toBe('explore');
		expect(saved.navGroups).toEqual(['world']);
		expect(saved.sections.map((s) => [s.id, s.enabled, s.title])).toEqual([
			['s-intro', true, 'Welcome'],
			['s-sessions', true, 'Field logs'],
			['s-pcs', true, 'Player characters'],
			['s-allies', false, 'Allies']
		]);
	});

	it('rejects invalid accent colour, cover preset, and layout with 400', async () => {
		const badAccent = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['accent', 'blue'],
				['cover', 'glass-dusk'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(badAccent).toMatchObject({ status: 400, data: { message: 'Accent must be a colour like #1f6a85.' } });

		const badCover = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['accent', '#1f6a85'],
				['cover', 'does-not-exist'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(badCover).toMatchObject({ status: 400, data: { message: 'Pick a cover image.' } });

		const badLayout = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['accent', '#1f6a85'],
				['cover', 'glass-dusk'],
				['layout', 'grid']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(badLayout).toMatchObject({ status: 400, data: { message: 'Unknown layout.' } });
	});

	it('updates campaign name and tagline and rejects invalid identity values', async () => {
		const emptyName = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['name', '   '],
				['tagline', 'New tagline'],
				['accent', '#9a4a1f'],
				['cover', 'glass-dusk'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(emptyName).toMatchObject({ status: 400, data: { message: 'Campaign name cannot be empty.' } });

		const tooLongName = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['name', 'A'.repeat(81)],
				['tagline', 'Short'],
				['accent', '#9a4a1f'],
				['cover', 'glass-dusk'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(tooLongName).toMatchObject({ status: 400, data: { message: 'Campaign name must be 80 characters or fewer.' } });

		const tooLongTagline = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['name', 'The Glass Prairie'],
				['tagline', 'B'.repeat(161)],
				['accent', '#9a4a1f'],
				['cover', 'glass-dusk'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(tooLongTagline).toMatchObject({ status: 400, data: { message: 'Campaign tagline must be 160 characters or fewer.' } });

		const ok = await actions.save({
			params: { campaign: 'glass-prairie' },
			locals: { viewer: user('u-ines') },
			request: formRequest([
				['name', '  The Shining Prairie  '],
				['tagline', '  Freight routes across fused glass.  '],
				['accent', '#9a4a1f'],
				['cover', 'glass-dusk'],
				['layout', 'directory']
			])
		} as Parameters<typeof actions.save>[0]);
		expect(ok).toEqual({ saved: true, moved: null });

		const saved = db().campaigns.find((c) => c.slug === 'glass-prairie')!;
		expect(saved.name).toBe('The Shining Prairie');
		expect(saved.tagline).toBe('Freight routes across fused glass.');
	});
});
