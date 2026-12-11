import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mapsIn } from '#lib/server/maps';
import { createSeed } from '#lib/server/seed';
import type { LedgerData } from '#lib/types';

let tmpDir: string;
let __setData: typeof import('#lib/server/store').__setData;
let load: typeof import('./+page.server').load;

let seed: LedgerData;
const user = (id: string) => seed.users.find((u) => u.id === id)!;
const camp = (slug: string) => seed.campaigns.find((c) => c.slug === slug)!;

beforeAll(async () => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-ledger-maps-'));
	process.env.LEDGER_DATA = path.join(tmpDir, 'ledger.json');
	({ __setData } = await import('#lib/server/store'));
	({ load } = await import('./+page.server'));
});

beforeEach(() => {
	seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(seed);
});

afterAll(() => {
	__setData?.(null);
	if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('maps page server load', () => {
	it('focuses a visible pin requested via ?map and ?pin', () => {
		const c = camp('ninefold-tide');
		const map = mapsIn(seed, c)[0];
		const quayPin = map.pins.find((p) => p.entryId === 'nt-quay')!;

		const res = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-dana') },
			url: new URL(`http://localhost/c/ninefold-tide/maps?map=${map.id}&pin=${quayPin.id}`)
		} as Parameters<typeof load>[0]);

		expect(res.map?.id).toBe(map.id);
		expect(res.focusPin).toBe(quayPin.id);
	});

	it('ignores ?pin when the pin is hidden from the viewer or does not exist', () => {
		const c = camp('ninefold-tide');
		const map = mapsIn(seed, c)[0];
		const vaultPin = map.pins.find((p) => p.entryId === 'nt-vault')!;

		const asPlayer = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-dana') },
			url: new URL(`http://localhost/c/ninefold-tide/maps?map=${map.id}&pin=${vaultPin.id}`)
		} as Parameters<typeof load>[0]);
		expect(asPlayer.focusPin).toBeNull();

		const asGm = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL(`http://localhost/c/ninefold-tide/maps?map=${map.id}&pin=${vaultPin.id}`)
		} as Parameters<typeof load>[0]);
		expect(asGm.focusPin).toBe(vaultPin.id);

		const unknown = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL(`http://localhost/c/ninefold-tide/maps?map=${map.id}&pin=missing-pin`)
		} as Parameters<typeof load>[0]);
		expect(unknown.focusPin).toBeNull();
	});

	it('passes ?pinEntry to GMs for valid campaign entries and ignores it for players or invalid entries', () => {
		const asGm = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL('http://localhost/c/ninefold-tide/maps?pinEntry=nt-quay')
		} as Parameters<typeof load>[0]);
		expect(asGm.pinEntry).toBe('nt-quay');

		const asGmSecret = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL('http://localhost/c/ninefold-tide/maps?pinEntry=nt-vault')
		} as Parameters<typeof load>[0]);
		expect(asGmSecret.pinEntry).toBe('nt-vault');

		const asPlayer = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-dana') },
			url: new URL('http://localhost/c/ninefold-tide/maps?pinEntry=nt-quay')
		} as Parameters<typeof load>[0]);
		expect(asPlayer.pinEntry).toBeNull();

		const unknownEntry = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL('http://localhost/c/ninefold-tide/maps?pinEntry=does-not-exist')
		} as Parameters<typeof load>[0]);
		expect(unknownEntry.pinEntry).toBeNull();

		const otherCampaignEntry = seed.entries.find((e) => e.campaignId !== camp('ninefold-tide').id)!;
		const crossCampaign = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL(`http://localhost/c/ninefold-tide/maps?pinEntry=${otherCampaignEntry.id}`)
		} as Parameters<typeof load>[0]);
		expect(crossCampaign.pinEntry).toBeNull();

		seed.maps = seed.maps.filter((m) => m.campaignId !== camp('ninefold-tide').id);
		const noMaps = load({
			params: { campaign: 'ninefold-tide' },
			locals: { viewer: user('u-ines') },
			url: new URL('http://localhost/c/ninefold-tide/maps?pinEntry=nt-quay')
		} as Parameters<typeof load>[0]);
		expect(noMaps.pinEntry).toBeNull();
	});
});
