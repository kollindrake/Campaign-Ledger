import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { doc, toSource } from '#lib/richtext';
import { gmNoteFor } from '#lib/server/access';
import { createSeed } from '#lib/server/seed';
import { activity, entryDetail, listByKind, navFor, search } from '#lib/server/views';
import type { LedgerData } from '#lib/types';

let tmpDir: string;
let __setData: typeof import('#lib/server/store').__setData;
let db: typeof import('#lib/server/store').db;
let createEntry: typeof import('#lib/server/entries').createEntry;
let updateEntry: typeof import('#lib/server/entries').updateEntry;
let parseEntryForm: typeof import('#lib/server/entries').parseEntryForm;
let newRoute: typeof import('../../routes/c/[campaign]/e/new/+page.server');
let editRoute: typeof import('../../routes/c/[campaign]/e/[id]/edit/+page.server');

let seed: LedgerData;
const user = (id: string) => seed.users.find((u) => u.id === id)!;
const camp = (slug: string) => db().campaigns.find((c) => c.slug === slug)!;

function formData(fields: Record<string, string>): FormData {
	const fd = new FormData();
	for (const [k, v] of Object.entries(fields)) fd.set(k, v);
	return fd;
}

function postRequest(url: string, fields: Record<string, string>): Request {
	return new Request(url, { method: 'POST', body: formData(fields) });
}

beforeAll(async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-ledger-entries-'));
	process.env.LEDGER_DATA = path.join(tmpDir, 'ledger.json');
	({ __setData, db } = await import('#lib/server/store'));
	({ createEntry, updateEntry, parseEntryForm } = await import('#lib/server/entries'));
	newRoute = await import('../../routes/c/[campaign]/e/new/+page.server');
	editRoute = await import('../../routes/c/[campaign]/e/[id]/edit/+page.server');
});

beforeEach(() => {
	seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(seed);
});

afterAll(() => {
	__setData?.(null);
	if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('richtext round-trip', () => {
	it('preserves paragraphs, marks, and entry references', () => {
		const src = 'See **important** notes about [[ls-rail]] and _quiet_ [[ls-kessler|Kessler]].\n\nSecond paragraph.';
		expect(toSource(doc(src))).toBe(src);
		expect(toSource(doc('   '))).toBe('');
	});
});

describe('entry creation, editing, and visibility controls', () => {
	it('creates a members entry visible to both GM and players, while keeping its GM note private', () => {
		const c = camp('long-spring');
		const created = createEntry(c.id, c.slug, 'u-ines', {
			kind: 'location',
			name: 'Lantern Pier',
			summary: 'Fogbound customs dock on the lower river.',
			body: 'Cargo barges moor here before dawn.',
			visibility: 'members',
			gmNote: 'Smugglers bribe the night clerk.',
			characterRole: 'npc',
			characterTitle: ''
		});

		const gm = user('u-ines');
		const player = user('u-mira');

		expect(listByKind(db(), gm, c, 'location').some((r) => r.ref.id === created.id)).toBe(true);
		expect(listByKind(db(), player, c, 'location').some((r) => r.ref.id === created.id)).toBe(true);
		expect(search(db(), player, c, 'lantern pier')).toHaveLength(1);
		expect(activity(db(), player, c)[0].ref.id).toBe(created.id);

		const gmView = entryDetail(db(), gm, c, created.id)!;
		const playerView = entryDetail(db(), player, c, created.id)!;
		expect(gmView.gmNote).toBe('Smugglers bribe the night clerk.');
		expect(playerView.gmNote).toBeNull();
		expect(search(db(), player, c, 'smugglers')).toEqual([]);
	});

	it('hides newly created GM-only entries from players across lists, search, nav counts, activity, and detail', () => {
		const c = camp('long-spring');
		const gm = user('u-ines');
		const player = user('u-mira');

		const beforePlayerCount = navFor(db(), player, c)
			.flatMap((g) => g.items)
			.find((i) => i.kind === 'faction')?.count ?? 0;

		const created = createEntry(c.id, c.slug, gm.id, {
			kind: 'faction',
			name: 'Obsidian Directorate',
			summary: 'Secret railway oversight committee.',
			body: 'Operates behind shell charters.',
			visibility: 'gm',
			gmNote: 'Reports directly to the minister.',
			characterRole: 'npc',
			characterTitle: ''
		});

		const afterPlayerCount = navFor(db(), player, c)
			.flatMap((g) => g.items)
			.find((i) => i.kind === 'faction')?.count ?? 0;

		expect(afterPlayerCount).toBe(beforePlayerCount);
		expect(listByKind(db(), gm, c, 'faction').some((r) => r.ref.id === created.id)).toBe(true);
		expect(listByKind(db(), player, c, 'faction').some((r) => r.ref.id === created.id)).toBe(false);
		expect(search(db(), gm, c, 'obsidian directorate')).toHaveLength(1);
		expect(search(db(), player, c, 'obsidian directorate')).toEqual([]);
		expect(activity(db(), player, c).some((a) => a.ref.id === created.id)).toBe(false);
		expect(entryDetail(db(), player, c, created.id)).toBeNull();
		expect(gmNoteFor(db(), player, c, created)).toBeNull();
	});

	it('updates entry content, toggles visibility to GM-only, and updates or clears GM notes', () => {
		const c = camp('long-spring');
		const gm = user('u-ines');
		const player = user('u-mira');

		expect(entryDetail(db(), player, c, 'ls-rail')).not.toBeNull();

		updateEntry(c.id, 'ls-rail', gm.id, {
			kind: 'location',
			name: 'Central Railhead (Sealed)',
			summary: 'Closed after the courier incident.',
			body: 'Guards check every satchel.',
			visibility: 'gm',
			gmNote: 'The missing manifest is in locker 4.',
			characterRole: 'npc',
			characterTitle: ''
		});

		expect(entryDetail(db(), player, c, 'ls-rail')).toBeNull();
		const gmView = entryDetail(db(), gm, c, 'ls-rail')!;
		expect(gmView.ref.name).toBe('Central Railhead (Sealed)');
		expect(gmView.ref.visibility).toBe('gm');
		expect(gmView.gmNote).toBe('The missing manifest is in locker 4.');

		updateEntry(c.id, 'ls-rail', gm.id, {
			kind: 'location',
			name: 'Central Railhead',
			summary: 'Reopened to travellers.',
			body: 'Trains run on schedule.',
			visibility: 'members',
			gmNote: '',
			characterRole: 'npc',
			characterTitle: ''
		});

		expect(entryDetail(db(), gm, c, 'ls-rail')!.gmNote).toBeNull();
		expect(entryDetail(db(), player, c, 'ls-rail')!.ref.name).toBe('Central Railhead');
	});

	it('blocks non-GM players from new and edit entry routes and actions', async () => {
		const player = user('u-mira');
		expect(() =>
			newRoute.load({
				params: { campaign: 'long-spring' },
				locals: { viewer: player },
				url: new URL('http://localhost/c/long-spring/e/new?kind=location')
			} as Parameters<typeof newRoute.load>[0])
		).toThrow();

		await expect(
			newRoute.actions.create({
				params: { campaign: 'long-spring' },
				locals: { viewer: player },
				request: postRequest('http://localhost/c/long-spring/e/new?/create', {
					kind: 'location',
					name: 'Unauthorized Dock',
					visibility: 'members'
				})
			} as Parameters<typeof newRoute.actions.create>[0])
		).rejects.toThrow();

		expect(() =>
			editRoute.load({
				params: { campaign: 'long-spring', id: 'ls-rail' },
				locals: { viewer: player }
			} as Parameters<typeof editRoute.load>[0])
		).toThrow();

		await expect(
			editRoute.actions.save({
				params: { campaign: 'long-spring', id: 'ls-rail' },
				locals: { viewer: player },
				request: postRequest('http://localhost/c/long-spring/e/ls-rail/edit?/save', {
					kind: 'location',
					name: 'Hacked',
					visibility: 'members'
				})
			} as Parameters<typeof editRoute.actions.save>[0])
		).rejects.toThrow();
	});

	it('returns 400 and retains submitted values when validation fails', async () => {
		const parsed = parseEntryForm(
			formData({
				kind: 'article',
				name: '   ',
				summary: 'Kept summary',
				body: 'Kept body text',
				visibility: 'gm',
				gmNote: 'Kept note'
			})
		);
		expect(parsed.ok).toBe(false);
		if (!parsed.ok) {
			expect(parsed.message).toBe('Entry name is required.');
			expect(parsed.values.summary).toBe('Kept summary');
			expect(parsed.values.body).toBe('Kept body text');
			expect(parsed.values.visibility).toBe('gm');
			expect(parsed.values.gmNote).toBe('Kept note');
		}

		const badAction = await newRoute.actions.create({
			params: { campaign: 'long-spring' },
			locals: { viewer: user('u-ines') },
			request: postRequest('http://localhost/c/long-spring/e/new?/create', {
				kind: 'article',
				name: '',
				summary: 'Draft summary',
				visibility: 'members'
			})
		} as Parameters<typeof newRoute.actions.create>[0]);
		expect(badAction).toMatchObject({
			status: 400,
			data: {
				message: 'Entry name is required.',
				values: { summary: 'Draft summary' }
			}
		});
	});
});
