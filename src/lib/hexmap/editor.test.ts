import { afterEach, describe, expect, it, vi } from 'vitest';
import { MapEditor } from './editor.svelte';
import type { HexMap } from '#lib/types';

function makeMap(overrides: Partial<HexMap> = {}): HexMap {
	return {
		id: 'map-1',
		campaignId: 'c-1',
		name: 'Harbor',
		cols: 6,
		rows: 6,
		defaultTile: 'ocean',
		cells: {},
		icons: {},
		borders: [],
		pins: [],
		createdAt: '2026-12-01T00:00:00.000Z',
		updatedAt: '2026-12-01T00:00:00.000Z',
		updatedBy: 'u-gm',
		...overrides
	};
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('MapEditor save concurrency', () => {
	it('sends updatedAt and updates it from the server response for subsequent saves', async () => {
		const sentBodies: Record<string, unknown>[] = [];
		const responses = ['2026-12-01T00:01:00.000Z', '2026-12-01T00:02:00.000Z'];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (_url: string, init?: RequestInit) => {
				sentBodies.push(JSON.parse(String(init?.body)));
				const nextUpdatedAt = responses.shift()!;
				return new Response(JSON.stringify({ map: { updatedAt: nextUpdatedAt, updatedBy: 'u-gm' } }), {
					status: 200,
					headers: { 'content-type': 'application/json' }
				});
			})
		);

		const ed = new MapEditor(makeMap(), [], [], true, 'ninefold-tide');
		ed.dab({ c: 1, r: 1 }, false);
		await ed.save();

		expect(ed.status).toBe('saved');
		expect(sentBodies[0].updatedAt).toBe('2026-12-01T00:00:00.000Z');
		expect(ed.map.updatedAt).toBe('2026-12-01T00:01:00.000Z');

		ed.dab({ c: 2, r: 2 }, false);
		await ed.save();

		expect(ed.status).toBe('saved');
		expect(sentBodies[1].updatedAt).toBe('2026-12-01T00:01:00.000Z');
		expect(ed.map.updatedAt).toBe('2026-12-01T00:02:00.000Z');
	});

	it('enters conflict state on 409 and refuses further saves instead of overwriting', async () => {
		const fetchMock = vi.fn(async () => {
			return new Response(JSON.stringify({ message: 'This map changed elsewhere — reload' }), {
				status: 409,
				headers: { 'content-type': 'application/json' }
			});
		});
		vi.stubGlobal('fetch', fetchMock);

		const ed = new MapEditor(makeMap(), [], [], true, 'ninefold-tide');
		ed.dab({ c: 1, r: 1 }, false);
		await ed.save();

		expect(ed.status).toBe('conflict');
		expect(ed.saveError).toBe('This map changed elsewhere — reload');
		expect(fetchMock).toHaveBeenCalledTimes(1);

		// Painting again should not clear the conflict or trigger another save
		ed.dab({ c: 2, r: 2 }, false);
		expect(ed.status).toBe('conflict');
		await ed.save();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('does not start a second concurrent save while one is already in flight', async () => {
		let resolveFirst!: (res: Response) => void;
		const fetchMock = vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					resolveFirst = resolve;
				})
		);
		vi.stubGlobal('fetch', fetchMock);

		const ed = new MapEditor(makeMap(), [], [], true, 'ninefold-tide');
		ed.dab({ c: 1, r: 1 }, false);
		const firstSave = ed.save();
		expect(ed.status).toBe('saving');

		// Paint while first save is in flight and try to save again
		ed.dab({ c: 2, r: 2 }, false);
		expect(ed.status).toBe('saving');
		await ed.save();
		expect(fetchMock).toHaveBeenCalledTimes(1);

		resolveFirst(
			new Response(JSON.stringify({ map: { updatedAt: '2026-12-01T00:01:00.000Z', updatedBy: 'u-gm' } }), {
				status: 200,
				headers: { 'content-type': 'application/json' }
			})
		);
		await firstSave;

		expect(ed.status).toBe('dirty');
		expect(ed.map.updatedAt).toBe('2026-12-01T00:01:00.000Z');
	});
});
