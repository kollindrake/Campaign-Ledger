import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAP_CONFLICT_MESSAGE } from '#lib/server/maps';
import { createSeed } from '#lib/server/seed';
import type { HexMap, LedgerData } from '#lib/types';

let tmpDir: string;
let __setData: typeof import('#lib/server/store').__setData;
let db: typeof import('#lib/server/store').db;
let PUT: typeof import('./+server').PUT;

let seed: LedgerData;
const user = (id: string) => seed.users.find((u) => u.id === id)!;

function putRequest(body: Record<string, unknown>): Request {
	return new Request('http://localhost/c/ninefold-tide/maps/api/map-tide', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

function payloadFor(map: HexMap, overrides: Record<string, unknown> = {}) {
	return {
		name: map.name,
		cols: map.cols,
		rows: map.rows,
		defaultTile: map.defaultTile,
		cells: map.cells,
		icons: map.icons,
		borders: map.borders,
		pins: map.pins,
		updatedAt: map.updatedAt,
		...overrides
	};
}

beforeAll(async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-ledger-maps-api-'));
	process.env.LEDGER_DATA = path.join(tmpDir, 'ledger.json');
	({ __setData, db } = await import('#lib/server/store'));
	({ PUT } = await import('./+server'));
});

beforeEach(() => {
	seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(seed);
});

afterAll(() => {
	__setData?.(null);
	if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('PUT /c/[campaign]/maps/api/[id] optimistic concurrency', () => {
	it('accepts a save with matching updatedAt and advances updatedAt on consecutive saves', async () => {
		const map = db().maps.find((m) => m.campaignId === 'c-ninefold-tide')!;
		const initialUpdatedAt = map.updatedAt;

		const res1 = await PUT({
			params: { campaign: 'ninefold-tide', id: map.id },
			locals: { viewer: user('u-ines') },
			request: putRequest(payloadFor(map, { name: 'Tab A Edit 1' }))
		} as Parameters<typeof PUT>[0]);

		expect(res1.status).toBe(200);
		const body1 = (await res1.json()) as { map: HexMap };
		expect(body1.map.name).toBe('Tab A Edit 1');
		expect(body1.map.updatedAt).not.toBe(initialUpdatedAt);

		const res2 = await PUT({
			params: { campaign: 'ninefold-tide', id: map.id },
			locals: { viewer: user('u-ines') },
			request: putRequest(payloadFor(body1.map, { name: 'Tab A Edit 2' }))
		} as Parameters<typeof PUT>[0]);

		expect(res2.status).toBe(200);
		const body2 = (await res2.json()) as { map: HexMap };
		expect(body2.map.name).toBe('Tab A Edit 2');
		expect(body2.map.updatedAt).not.toBe(body1.map.updatedAt);
	});

	it('rejects a stale save from a second tab with 409 without overwriting the first tab', async () => {
		const map = db().maps.find((m) => m.campaignId === 'c-ninefold-tide')!;
		const staleSnapshot = structuredClone(map);

		const tabA = await PUT({
			params: { campaign: 'ninefold-tide', id: map.id },
			locals: { viewer: user('u-ines') },
			request: putRequest(payloadFor(staleSnapshot, { name: 'Saved by Tab A', cells: { '0,0': 'forest' } }))
		} as Parameters<typeof PUT>[0]);
		expect(tabA.status).toBe(200);

		const tabB = await PUT({
			params: { campaign: 'ninefold-tide', id: map.id },
			locals: { viewer: user('u-ines') },
			request: putRequest(payloadFor(staleSnapshot, { name: 'Stale Tab B', cells: { '0,0': 'desert' } }))
		} as Parameters<typeof PUT>[0]);

		expect(tabB.status).toBe(409);
		const bodyB = (await tabB.json()) as { message: string; updatedAt: string };
		expect(bodyB.message).toBe(MAP_CONFLICT_MESSAGE);
		expect(bodyB.updatedAt).toBe(map.updatedAt);

		// Tab A's edits remain intact
		expect(map.name).toBe('Saved by Tab A');
		expect(map.cells['0,0']).toBe('forest');
	});

	it('rejects a save with a missing updatedAt with 409', async () => {
		const map = db().maps.find((m) => m.campaignId === 'c-ninefold-tide')!;
		const originalName = map.name;
		const withoutTimestamp = payloadFor(map, { name: 'No Timestamp' });
		delete (withoutTimestamp as Record<string, unknown>).updatedAt;

		const res = await PUT({
			params: { campaign: 'ninefold-tide', id: map.id },
			locals: { viewer: user('u-ines') },
			request: putRequest(withoutTimestamp)
		} as Parameters<typeof PUT>[0]);

		expect(res.status).toBe(409);
		expect(map.name).toBe(originalName);
	});
});
