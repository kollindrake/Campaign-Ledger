import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import type { LedgerData } from '#lib/types';
import { createSeed } from '../seed';
import { createBlank, DEMO_CAMPAIGNS, keepOneCampaign } from '../instance';
import { CURRENT_VERSION } from '../migrations';
import * as store from '../store';
import type { Db } from './connect';
import { compareLedgers, importLedger } from './import';
import { applyChanges, diff, loadLedger, tableCounts } from './ledger';
import { testDb } from './pglite.test-helper';
import { validateLedger } from './validate';
import { toV7 } from '../legacy.test-helper';

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
	({ db, close } = await testDb());
});
afterEach(async () => {
	store.__reload();
	await close();
});

const seedText = () => JSON.stringify(createSeed(Date.parse('2026-11-30T12:00:00Z')));

describe('JSON -> PostgreSQL import', () => {
	it('imports the demo ledger and reads every object back unchanged', async () => {
		const text = seedText();
		const r = await importLedger(db, text);
		expect(r.error).toBeNull();
		expect(r.ok).toBe(true);
		expect(r.verified?.mismatches).toEqual([]);
		const back = await loadLedger(db);
		expect(compareLedgers(JSON.parse(text), back!.data)).toEqual([]);
		const counts = await tableCounts(db);
		expect(counts.entries).toBe(JSON.parse(text).entries.length);
		expect(counts.campaign_members).toBeGreaterThan(0);
	});

	it('dry run validates and writes nothing', async () => {
		const r = await importLedger(db, seedText(), { dryRun: true });
		expect(r.ok).toBe(true);
		expect(Object.values(await tableCounts(db)).every((n) => n === 0)).toBe(true);
	});

	it('refuses to import over an existing ledger', async () => {
		await importLedger(db, seedText());
		const again = await importLedger(db, seedText());
		expect(again.ok).toBe(false);
		expect(again.error).toMatch(/already holds an imported ledger/);
	});

	it('replaces the untouched blank ledger a first start wrote, but nothing with accounts or content', async () => {
		await store.initStore({ db, exitOnWriteFailure: false }); // writes the blank starter campaign
		store.__reload();
		const r = await importLedger(db, seedText());
		expect(r.error).toBeNull();
		expect(r.replacedBlank).toBe(true);
		expect(r.verified?.mismatches).toEqual([]);
		expect((await loadLedger(db))!.data.campaigns.length).toBe(createSeed().campaigns.length);

		// a blank ledger someone already started using is kept
		const { db: db2, close: close2 } = await testDb();
		try {
			await store.initStore({ db: db2, exitOnWriteFailure: false });
			store.mutate((d) => d.users.push({ id: 'u-x', name: 'X', handle: 'x' } as never));
			await store.flushWrites();
			store.__reload();
			const refused = await importLedger(db2, seedText());
			expect(refused.ok).toBe(false);
			expect(refused.error).toMatch(/accounts or content/);
		} finally {
			await close2();
		}
	});

	it('migrates an older data file in memory before importing', async () => {
		const v6 = toV7(createSeed());
		for (const k of ['properties', 'propertyKits', 'reminders', 'timelineEras', 'timelineElements', 'webhooks', 'webhookDeliveries']) delete v6[k];
		v6.version = 6;
		const r = await importLedger(db, JSON.stringify(v6));
		expect(r.sourceVersion).toBe(6);
		expect(r.ok).toBe(true);
		expect((await loadLedger(db))!.data.version).toBe(CURRENT_VERSION);
	});

	it('reports broken references and cross-world or cross-campaign links instead of importing them', async () => {
		const d = createSeed();
		const [w0, w1] = [d.worlds[0].id, d.worlds[1].id];
		const a = d.entries.find((e) => e.worldId === w0 && e.campaignId === null)!;
		const b = d.entries.find((e) => e.worldId === w1)!;
		const session = d.entries.find((e) => e.worldId === w0 && e.campaignId !== null)!;
		d.relations.push({ ...d.relations[0], id: 'rel-cross', worldId: w0, campaignId: null, fromId: a.id, toId: b.id });
		// a world-level relation may not point at one campaign's session
		d.relations.push({ ...d.relations[0], id: 'rel-into-campaign', worldId: w0, campaignId: null, fromId: a.id, toId: session.id });
		d.bookmarks.push({ userId: 'u-nobody', campaignId: d.campaigns[0].id, entryId: 'missing', createdAt: '' });
		const r = await importLedger(db, JSON.stringify(d));
		expect(r.ok).toBe(false);
		const problems = r.issues.map((i) => `${i.id}: ${i.problem}`).join('\n');
		expect(problems).toMatch(/rel-cross: toId points at entry .* in another world/);
		expect(problems).toMatch(/rel-into-campaign: toId points at entry .* of another campaign/);
		expect(r.issues.some((i) => i.table === 'bookmarks' && /unknown user/.test(i.problem))).toBe(true);
		expect(Object.values(await tableCounts(db)).every((n) => n === 0)).toBe(true);
	});

	it('rejects files that are not ledger data', async () => {
		expect((await importLedger(db, '{nope')).error).toMatch(/Not valid JSON/);
		expect((await importLedger(db, '{"a":1}')).error).toMatch(/version/);
		expect((await importLedger(db, JSON.stringify({ version: CURRENT_VERSION + 1 }))).error).toMatch(/newer than this build/);
	});
});

describe('database constraints', () => {
	it('keeps worlds isolated even if the app tried to cross them', async () => {
		await importLedger(db, seedText());
		const data = (await loadLedger(db))!.data;
		const other = data.entries.find((e) => e.worldId !== data.relations[0].worldId)!;
		const prev = diff(data).next;
		data.relations[0].toId = other.id;
		await expect(db.transaction().execute((trx) => applyChanges(trx, diff(data, prev)))).rejects.toThrow();
	});

	it('rejects a visibility value outside members/gm', async () => {
		await importLedger(db, seedText());
		await expect(sql`update entries set visibility = 'public' where id = (select id from entries limit 1)`.execute(db)).rejects.toThrow();
	});
});

describe('store on PostgreSQL', () => {
	async function boot(): Promise<LedgerData> {
		store.__reload();
		await store.initStore({ db, exitOnWriteFailure: false });
		return store.db();
	}

	it('writes only what changed, and a restart reads it back', async () => {
		await importLedger(db, seedText());
		const data = await boot();
		const entry = data.entries[0];
		store.mutate((d) => {
			d.entries.find((e) => e.id === entry.id)!.name = 'Renamed in a test';
			d.bookmarks.push({ userId: d.users[0].id, campaignId: d.campaigns.find((c) => c.worldId === entry.worldId)!.id, entryId: entry.id, createdAt: '2026-12-01T00:00:00.000Z' });
		});
		await store.flushWrites();
		const reloaded = await boot();
		expect(reloaded.entries.find((e) => e.id === entry.id)!.name).toBe('Renamed in a test');
		expect(reloaded.bookmarks.some((b) => b.entryId === entry.id)).toBe(true);
		// deleting rows
		store.mutate((d) => (d.bookmarks = d.bookmarks.filter((b) => b.entryId !== entry.id)));
		await store.flushWrites();
		expect((await boot()).bookmarks.some((b) => b.entryId === entry.id)).toBe(false);
	});

	it('keeps array order (display order) across a restart', async () => {
		await importLedger(db, seedText());
		const data = await boot();
		const ids = data.campaigns.map((c) => c.id);
		store.mutate((d) => d.campaigns.reverse());
		await store.flushWrites();
		expect((await boot()).campaigns.map((c) => c.id)).toEqual([...ids].reverse());
	});

	it('a failed save is reported and blocks further changes', async () => {
		await importLedger(db, seedText());
		const data = await boot();
		const other = data.entries.find((e) => e.campaignId !== data.relations[0].campaignId)!;
		store.mutate((d) => (d.relations[0].toId = other.id)); // violates isolation in the database
		await expect(store.flushWrites()).rejects.toThrow();
		expect(() => store.mutate(() => {})).toThrow(/not accepting changes/);
		expect((await store.storeHealth()).ok).toBe(false);
	});

	it('starts a new installation blank on an empty database', async () => {
		const data = await boot();
		expect(data.campaigns).toHaveLength(1);
		expect(data.entries).toHaveLength(0);
		expect(data.directories).toHaveLength(0);
		expect(data.templates).toHaveLength(0);
		expect(data.relationshipTypes).toHaveLength(0);
		// and it is stored: a restart reads the same blank ledger back
		expect((await boot()).campaigns.map((c) => c.id)).toEqual(data.campaigns.map((c) => c.id));
	});

	it('refuses to start with a different encryption key than the database was set up with', async () => {
		const { resetKeyCache } = await import('../auth/secret-box');
		const saved = process.env.ENCRYPTION_KEY;
		try {
			process.env.ENCRYPTION_KEY = 'a'.repeat(64);
			resetKeyCache();
			store.__reload();
			await store.initStore({ db, exitOnWriteFailure: false, checkKey: true }); // first start records the check
			store.__reload();
			await store.initStore({ db, exitOnWriteFailure: false, checkKey: true }); // same key: fine
			process.env.ENCRYPTION_KEY = 'b'.repeat(64);
			resetKeyCache();
			store.__reload();
			await expect(store.initStore({ db, exitOnWriteFailure: false, checkKey: true })).rejects.toThrow(/does not match/);
		} finally {
			if (saved === undefined) delete process.env.ENCRYPTION_KEY;
			else process.env.ENCRYPTION_KEY = saved;
			resetKeyCache();
		}
	});

	it('makes a key file once, and refuses to start if it disappears later', async () => {
		const fs = await import('node:fs');
		const os = await import('node:os');
		const path = await import('node:path');
		const { resetKeyCache } = await import('../auth/secret-box');
		const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'key-')), 'encryption.key');
		const saved = { key: process.env.ENCRYPTION_KEY, file: process.env.ENCRYPTION_KEY_FILE };
		try {
			delete process.env.ENCRYPTION_KEY;
			process.env.ENCRYPTION_KEY_FILE = file;
			resetKeyCache();
			store.__reload();
			await store.initStore({ db, exitOnWriteFailure: false, checkKey: true });
			const first = fs.readFileSync(file, 'utf8');
			resetKeyCache();
			store.__reload();
			await store.initStore({ db, exitOnWriteFailure: false, checkKey: true });
			expect(fs.readFileSync(file, 'utf8')).toBe(first); // not regenerated
			fs.rmSync(file);
			resetKeyCache();
			store.__reload();
			await expect(store.initStore({ db, exitOnWriteFailure: false, checkKey: true })).rejects.toThrow(/encryption key is missing/);
			expect(fs.existsSync(file)).toBe(false);
		} finally {
			for (const [k, v] of [['ENCRYPTION_KEY', saved.key], ['ENCRYPTION_KEY_FILE', saved.file]] as const) {
				if (v === undefined) delete process.env[k];
				else process.env[k] = v;
			}
			resetKeyCache();
		}
	});

	it('writes one demo campaign to an empty database in demonstration mode', async () => {
		process.env.LEDGER_DEMO = 'true';
		try {
			const data = await boot();
			expect(data.campaigns.map((c) => c.slug)).toEqual(['long-spring']);
			expect(data.entries.length).toBeGreaterThan(0);
		} finally {
			delete process.env.LEDGER_DEMO;
		}
	});
});

describe('validation', () => {
	it('the demo seed is valid', () => {
		expect(validateLedger(createSeed())).toEqual([]);
	});
	it('a blank ledger and a single demo campaign are valid', () => {
		expect(validateLedger(createBlank())).toEqual([]);
		for (const slug of DEMO_CAMPAIGNS) expect(validateLedger(keepOneCampaign(createSeed(), slug)!)).toEqual([]);
	});
});

