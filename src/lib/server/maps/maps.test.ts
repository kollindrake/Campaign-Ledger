import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign, LedgerData, User } from '#lib/types';
import { createBlank } from '../instance';
import { createSeed } from '../seed';
import { migrate, CURRENT_VERSION } from '../migrations';
import { AGM_ROLE_ID, GM_ROLE_ID } from '../auth/roles-upgrade';
import * as store from '../store';
import { withPlayerPreview } from '../view-mode';
import { validateLedger } from '../db/validate';
import { applyChanges, diff, loadLedger, setDataVersion } from '../db/ledger';
import { testDb } from '../db/pglite.test-helper';
import { canManageMaps, canViewAsset, canViewMap, canViewMarker, visibleMaps } from './access';
import { imageInfo, readMapAsset, saveMapAsset } from './assets';
import { DEFAULT_BOUNDS, defaultGrid, mapKindChoices, mapsUpgrade } from './defaults';
import {
	createFolder,
	createMap,
	createMarker,
	deleteCategory,
	deleteFolder,
	deleteMap,
	duplicateMap,
	moveMarker,
	readMapForm,
	readMarkerInput,
	setDefaultMap,
	setMapArchived,
	updateFolder,
	type MapInput,
	type MarkerInput
} from './maps';
import { mapSummaries, markerViews, folderViews } from './views';

// World maps: the data upgrade, image checks, the permission rules (who may
// see and change maps, markers, linked entries and image files) and the
// PostgreSQL tables.

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-maps-'));
process.env.LEDGER_UPLOADS = uploads;
afterAll(() => fs.rmSync(uploads, { recursive: true, force: true }));

let data: LedgerData;
let campaign: Campaign;
const gm: User = { id: 'u-gm', name: 'Game Master', handle: 'gm', accountType: 'standard_user', roleIds: [GM_ROLE_ID], status: 'active' };
const agm: User = { id: 'u-agm', name: 'Assistant', handle: 'agm', accountType: 'standard_user', roleIds: [AGM_ROLE_ID], status: 'active' };
const player: User = { id: 'u-pat', name: 'Pat', handle: 'pat', accountType: 'standard_user', status: 'active' };
const stranger: User = { id: 'u-x', name: 'Stranger', handle: 'x', accountType: 'standard_user', status: 'active' };

const input = (o: Partial<MapInput> = {}): MapInput => ({
	name: 'The Reach',
	summary: '',
	kind: 'world',
	folderId: null,
	visibility: 'members',
	scale: { across: 600, unit: 'miles' },
	bounds: DEFAULT_BOUNDS,
	grid: defaultGrid('world'),
	...o
});
const image = (file = 'a'.repeat(32) + '.png') => ({ file, width: 4000, height: 2800, bytes: 1000, thumb: null });
const marker = (o: Partial<MarkerInput> = {}): MarkerInput => ({
	x: 0.5,
	y: 0.5,
	name: 'Saltmarsh',
	description: '',
	icon: null,
	color: null,
	image: null,
	entryId: null,
	categoryId: null,
	tags: [],
	properties: [],
	visibility: 'members',
	...o
});
const entry = (id: string, visibility: 'members' | 'gm' = 'members') => {
	const now = new Date().toISOString();
	data.entries.push({ id, worldId: campaign.worldId, campaignId: null, slug: id, directoryId: null, parentId: null, kind: 'location', name: id.toUpperCase(), summary: `About ${id}`, body: { type: 'doc', content: [] } as never, visibility, createdAt: now, updatedAt: now, updatedBy: gm.id });
};

beforeEach(() => {
	data = createBlank({ campaignName: 'The Hollow Coast', now: Date.parse('2026-12-04T00:00:00Z') });
	campaign = data.campaigns[0];
	data.users.push(gm, agm, player, stranger);
	campaign.members.push({ userId: gm.id, role: 'player' }, { userId: agm.id, role: 'player' }, { userId: player.id, role: 'player' });
	store.__setData(data);
});

describe('data version 13', () => {
	it('upgrades version 12 data: every world gets the starter marker categories', () => {
		const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		const { maps: _a, mapFolders: _b, mapMarkerCategories: _c, mapMarkers: _d, ...v12 } = seed;
		const up = migrate({ ...v12, version: 12 } as never)!;
		expect(up.from).toBe(12);
		expect(up.data.version).toBe(CURRENT_VERSION);
		expect(up.data.maps).toEqual([]);
		expect(up.data.mapMarkers).toEqual([]);
		for (const w of seed.worlds) expect(up.data.mapMarkerCategories.filter((c) => c.worldId === w.id).map((c) => c.name)).toEqual(['Settlements', 'Locations', 'Organizations', 'Encounters', 'Quests', 'Travel', 'Custom']);
		expect(validateLedger(up.data)).toEqual([]);
	});
	it('does not add the categories twice', () => {
		const once = mapsUpgrade({ version: 12, worlds: [{ id: 'w-a' }] });
		const twice = mapsUpgrade({ ...once, version: 12 });
		expect((twice.mapMarkerCategories as unknown[]).length).toBe(7);
	});
	it('new installs start with the categories and no maps', () => {
		expect(data.maps).toEqual([]);
		expect(data.mapMarkerCategories).toHaveLength(7);
		expect(validateLedger(data)).toEqual([]);
	});
});

describe('map images', () => {
	const png = (w: number, h: number) => {
		const b = Buffer.alloc(33);
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
		b.writeUInt32BE(13, 8);
		b.write('IHDR', 12, 'latin1');
		b.writeUInt32BE(w, 16);
		b.writeUInt32BE(h, 20);
		return b;
	};
	it('reads the size of PNG, JPEG, GIF and WebP images from their bytes', () => {
		expect(imageInfo(png(4000, 2800))).toEqual({ ext: 'png', width: 4000, height: 2800 });
		const gif = Buffer.alloc(24);
		gif.write('GIF89a', 0, 'latin1');
		gif.writeUInt16LE(640, 6);
		gif.writeUInt16LE(480, 8);
		expect(imageInfo(gif)).toEqual({ ext: 'gif', width: 640, height: 480 });
		// JPEG: SOI, an APP0 segment, then SOF0 with height 300 and width 500
		const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0xf4, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
		expect(imageInfo(jpg)).toEqual({ ext: 'jpg', width: 500, height: 300 });
		const webp = Buffer.alloc(30);
		webp.write('RIFF', 0, 'latin1');
		webp.write('WEBPVP8X', 8, 'latin1');
		webp.writeUIntLE(1999, 24, 3);
		webp.writeUIntLE(999, 27, 3);
		expect(imageInfo(webp)).toEqual({ ext: 'webp', width: 2000, height: 1000 });
	});
	it('refuses SVG and other files, whatever they are called', () => {
		expect(imageInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
		expect(saveMapAsset('w-a', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>   '))).toEqual({ error: 'Use a PNG, JPEG, WebP or GIF image.' });
	});
	it('stores files by content hash per world and reads only well-formed names', () => {
		const r = saveMapAsset(campaign.worldId, png(10, 10));
		if ('error' in r) throw new Error(r.error);
		expect(r.file).toMatch(/^[a-f0-9]{32}\.png$/);
		expect(readMapAsset(campaign.worldId, r.file)?.type).toBe('image/png');
		expect(readMapAsset('w-other', r.file)).toBeNull();
		expect(readMapAsset(campaign.worldId, `../${r.file}`)).toBeNull();
	});
});

describe('who may manage maps', () => {
	it('whoever has Manage Maps, and no one else', () => {
		expect(canManageMaps(gm, campaign)).toBe(true);
		expect(canManageMaps(agm, campaign)).toBe(true);
		expect(canManageMaps(player, campaign)).toBe(false);
		expect(canManageMaps(stranger, campaign)).toBe(false);
		store.mutate((d) => (d.roles.find((r) => r.id === AGM_ROLE_ID)!.permissions = ['view_directory', 'view_hidden']));
		expect(canManageMaps(agm, campaign)).toBe(false);
		expect(canManageMaps(gm, campaign)).toBe(true);
	});
	it('a Game Master previewing as a player manages nothing', () => {
		withPlayerPreview([campaign.id], () => expect(canManageMaps(gm, campaign)).toBe(false));
	});
});

describe('map visibility', () => {
	it('players see shared, unarchived maps; GMs see everything; non-members nothing', () => {
		const shared = createMap(campaign, gm, input(), image());
		const secret = createMap(campaign, gm, input({ name: 'War room', visibility: 'gm' }), image('b'.repeat(32) + '.png'));
		const old = createMap(campaign, gm, input({ name: 'Old' }), null);
		setMapArchived(campaign, gm, old, true);
		expect(visibleMaps(data, gm, campaign).map((m) => m.id).sort()).toEqual([shared, secret, old].sort());
		expect(visibleMaps(data, player, campaign).map((m) => m.id)).toEqual([shared]);
		expect(visibleMaps(data, stranger, campaign)).toEqual([]);
		withPlayerPreview([campaign.id], () => expect(visibleMaps(data, gm, campaign).map((m) => m.id)).toEqual([shared]));
	});
	it('map images are served only to viewers who can see a map that uses them', () => {
		createMap(campaign, gm, input(), image());
		createMap(campaign, gm, input({ visibility: 'gm' }), image('b'.repeat(32) + '.png'));
		expect(canViewAsset(data, player, campaign, 'a'.repeat(32) + '.png')).toBe(true);
		expect(canViewAsset(data, player, campaign, 'b'.repeat(32) + '.png')).toBe(false);
		expect(canViewAsset(data, gm, campaign, 'b'.repeat(32) + '.png')).toBe(true);
		expect(canViewAsset(data, stranger, campaign, 'a'.repeat(32) + '.png')).toBe(false);
		expect(canViewAsset(data, gm, campaign, 'c'.repeat(32) + '.png')).toBe(false);
	});
	it('players only see the map categories that lead to a map they can see', () => {
		const a = createFolder(campaign, 'Continents', null);
		const b = createFolder(campaign, 'Secret', null);
		if ('error' in a || 'error' in b) throw new Error('folder');
		createMap(campaign, gm, input({ folderId: a.id }), null);
		createMap(campaign, gm, input({ folderId: b.id, visibility: 'gm' }), null);
		expect(folderViews(data, campaign, mapSummaries(data, player, campaign)).map((f) => f.name)).toEqual(['Continents']);
		expect(folderViews(data, campaign, null).map((f) => f.name)).toEqual(['Continents', 'Secret']);
	});
});

describe('markers', () => {
	it('players see shared markers on maps they can see; GMs see all', () => {
		const m = createMap(campaign, gm, input(), image());
		const pub = createMarker(campaign, gm, m, marker())!;
		const hid = createMarker(campaign, gm, m, marker({ name: 'Cache', visibility: 'gm' }))!;
		const map = data.maps.find((x) => x.id === m)!;
		expect(markerViews(data, player, campaign, map).map((x) => x.id)).toEqual([pub]);
		expect(markerViews(data, gm, campaign, map).map((x) => x.id)).toEqual([pub, hid]);
		// a shared marker on a GM-only map stays hidden
		map.visibility = 'gm';
		expect(canViewMarker(data, player, campaign, data.mapMarkers.find((x) => x.id === pub)!)).toBe(false);
	});
	it('a shared marker can point at a GM-only entry without revealing it', () => {
		entry('e-vault', 'gm');
		entry('e-quay');
		const m = createMap(campaign, gm, input(), image());
		createMarker(campaign, gm, m, marker({ name: '', entryId: 'e-vault' }));
		createMarker(campaign, gm, m, marker({ name: 'Drowned stair', entryId: 'e-vault' }));
		createMarker(campaign, gm, m, marker({ name: '', entryId: 'e-quay' }));
		const map = data.maps.find((x) => x.id === m)!;
		const seen = markerViews(data, player, campaign, map);
		expect(seen.map((x) => x.label)).toEqual(['Unnamed place', 'Drowned stair', 'E-QUAY']);
		expect(seen.map((x) => x.entry?.id ?? null)).toEqual([null, null, 'e-quay']);
		expect(JSON.stringify(seen)).not.toContain('e-vault');
		expect(JSON.stringify(seen)).not.toContain('E-VAULT');
		expect(markerViews(data, gm, campaign, map)[0]).toMatchObject({ label: 'E-VAULT', entry: { id: 'e-vault', gmOnly: true } });
	});
	it('checks what a marker links to', () => {
		entry('e-quay');
		const bad = (o: Record<string, unknown>) => readMarkerInput(data, gm, campaign, { x: 0.5, y: 0.5, name: 'x', ...o });
		expect(bad({ entryId: 'e-missing' })).toEqual({ error: 'The linked entry no longer exists.' });
		expect(bad({ categoryId: 'mc-other-world' })).toEqual({ error: 'That marker category no longer exists.' });
		expect(bad({ image: '../../etc/passwd' })).toEqual({ error: 'The marker image could not be found. Upload it again.' });
		expect(readMarkerInput(data, gm, campaign, { x: 0.5, y: 0.5 })).toEqual({ error: 'Give the marker a name or link it to an entry.' });
		const ok = readMarkerInput(data, gm, campaign, { x: 3, y: -1, entryId: 'e-quay', tags: 'Port, port, Lamps', icon: 'not-an-icon', color: 'red', visibility: 'gm' });
		expect(ok).toMatchObject({ x: 1, y: 0, entryId: 'e-quay', tags: ['port', 'lamps'], icon: null, color: null, visibility: 'gm' });
	});
	it('positions stay normalized when moved', () => {
		const m = createMap(campaign, gm, input(), image());
		const id = createMarker(campaign, gm, m, marker())!;
		expect(moveMarker(campaign, gm, m, id, 1.4, 0.25)).toBe(true);
		expect(data.mapMarkers.find((x) => x.id === id)).toMatchObject({ x: 1, y: 0.25 });
		expect(moveMarker(campaign, gm, 'map-nope', id, 0.1, 0.1)).toBe(false);
	});
	it('deleting a category leaves its markers uncategorised', () => {
		const m = createMap(campaign, gm, input(), image());
		const cat = data.mapMarkerCategories[0].id;
		const id = createMarker(campaign, gm, m, marker({ categoryId: cat }))!;
		deleteCategory(campaign, cat);
		expect(data.mapMarkers.find((x) => x.id === id)!.categoryId).toBeNull();
		expect(validateLedger(data)).toEqual([]);
	});
});

describe('managing maps', () => {
	it('the first map becomes the default; archiving or deleting it clears the default', () => {
		const a = createMap(campaign, gm, input(), image());
		const b = createMap(campaign, gm, input({ name: 'B' }), image());
		expect(campaign.maps?.defaultMapId).toBe(a);
		setMapArchived(campaign, gm, a, true);
		expect(campaign.maps?.defaultMapId).toBeNull();
		expect(setDefaultMap(campaign, a)).toBe(false);
		expect(setDefaultMap(campaign, b)).toBe(true);
		deleteMap(campaign, b);
		expect(campaign.maps?.defaultMapId).toBeNull();
	});
	it('duplicating copies the markers; deleting removes them', () => {
		const a = createMap(campaign, gm, input(), image());
		createMarker(campaign, gm, a, marker());
		createMarker(campaign, gm, a, marker({ name: 'Two' }));
		const copy = duplicateMap(campaign, gm, a)!;
		expect(data.maps.find((m) => m.id === copy)!.name).toBe('The Reach (copy)');
		expect(data.mapMarkers.filter((m) => m.mapId === copy)).toHaveLength(2);
		deleteMap(campaign, a);
		expect(data.mapMarkers.filter((m) => m.mapId === a)).toEqual([]);
		expect(data.mapMarkers).toHaveLength(2);
		expect(validateLedger(data)).toEqual([]);
	});
	it('map categories nest, never loop, and hand their maps up when deleted', () => {
		const top = createFolder(campaign, 'World', null);
		if ('error' in top) throw new Error(top.error);
		const mid = createFolder(campaign, 'Region', top.id);
		if ('error' in mid) throw new Error(mid.error);
		expect(updateFolder(campaign, top.id, 'World', mid.id)).toEqual({ error: 'A category can’t go inside itself.' });
		const m = createMap(campaign, gm, input({ folderId: mid.id }), null);
		deleteFolder(campaign, mid.id);
		expect(data.maps.find((x) => x.id === m)!.folderId).toBe(top.id);
	});
	it('reads the map form, ignoring a category from another world', () => {
		const f = new FormData();
		f.set('name', '  Undercity  ');
		f.set('kind', 'settlement');
		f.set('folderId', 'mf-elsewhere');
		f.set('visibility', 'gm');
		f.set('scaleAcross', '1200');
		f.set('scaleUnit', 'feet');
		f.set('gridType', 'square');
		f.set('gridSize', '5');
		f.set('gridOpacity', '40');
		f.set('gridVisible', 'on');
		const r = readMapForm(data, campaign, f);
		expect(r).toMatchObject({ name: 'Undercity', kind: 'settlement', folderId: null, visibility: 'gm', scale: { across: 1200, unit: 'feet' }, grid: { type: 'square', size: 0.05, opacity: 0.4, visible: true } });
		f.set('kind', 'galaxy');
		expect(readMapForm(data, campaign, f)).toEqual({ error: 'Choose what kind of map this is.' });
	});
	it('no longer offers interior and dungeon maps, but maps that are one keep their type', () => {
		expect(mapKindChoices().map((k) => k.id)).toEqual(['world', 'region', 'settlement', 'hex']);
		expect(mapKindChoices('dungeon').map((k) => k.id)).toEqual(['world', 'region', 'settlement', 'dungeon', 'hex']);
		const f = new FormData();
		f.set('name', 'Undercity');
		f.set('kind', 'dungeon');
		expect(readMapForm(data, campaign, f)).toEqual({ error: 'Choose what kind of map this is.' });
		const id = createMap(campaign, gm, input({ kind: 'dungeon' }), null);
		const map = data.maps.find((m) => m.id === id)!;
		expect(readMapForm(data, campaign, f, map)).toMatchObject({ kind: 'dungeon' });
		f.set('kind', 'interior');
		expect(readMapForm(data, campaign, f, map)).toEqual({ error: 'Choose what kind of map this is.' });
	});
});

describe('PostgreSQL', () => {
	it('stores maps, categories and markers, and enforces their references', async () => {
		entry('e-quay');
		const folder = createFolder(campaign, 'World', null);
		if ('error' in folder) throw new Error(folder.error);
		const m = createMap(campaign, gm, input({ folderId: folder.id }), image());
		createMarker(campaign, gm, m, marker({ entryId: 'e-quay', categoryId: data.mapMarkerCategories[0].id }));
		const { db, close } = await testDb();
		try {
			await db.transaction().execute(async (trx) => {
				await applyChanges(trx, diff(data));
				await setDataVersion(trx, CURRENT_VERSION);
			});
			const back = (await loadLedger(db))!.data;
			expect(back.maps).toEqual(data.maps);
			expect(back.mapMarkers).toEqual(data.mapMarkers);
			expect(back.mapFolders).toEqual(data.mapFolders);
			expect(back.mapMarkerCategories).toEqual(data.mapMarkerCategories);
			// a marker pointing at an entry that doesn't exist is refused
			const broken = structuredClone(data);
			broken.mapMarkers[0].entryId = 'e-missing';
			const snapshot = (await loadLedger(db))!.snapshot;
			await expect(db.transaction().execute((trx) => applyChanges(trx, diff(broken, snapshot)))).rejects.toThrow();
		} finally {
			await close();
		}
	});
});
