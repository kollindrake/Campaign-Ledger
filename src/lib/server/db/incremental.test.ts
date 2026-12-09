import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'kysely';
import type { Campaign, LedgerData, User } from '#lib/types';
import { audit } from '../auth/accounts';
import { startSession, resolveSession, endSession } from '../auth/sessions';
import { noteFailure } from '../auth/signin';
import { createEntry, deleteEntry, readEntryForm, restoreEntry, saveEntryText, updateEntry } from '../entries';
import { updatePagePlacement } from '../pages';
import { reorderPages } from '../directories';
import { createSeed } from '../seed';
import * as store from '../store';
import { emit } from '../webhooks';
import type { Db } from './connect';
import { compareLedgers, importLedger } from './import';
import { diff, incremental, loadLedger, sameChanges, type Touched } from './ledger';
import { TABLES } from './tables';
import { testDb } from './pglite.test-helper';

// Phase 3 of the performance plan: frequent changes declare what they edit
// and are saved without comparing the whole ledger. The database must end up
// exactly as a full import of the same in-memory ledger would leave it, and
// the save guarantees (commit before the response, retry, stop on failure,
// queued data frozen) must hold.

let db: Db;
let close: () => Promise<void>;
let ref: Db;
let closeRef: () => Promise<void>;
beforeEach(async () => {
	({ db, close } = await testDb());
	({ db: ref, close: closeRef } = await testDb());
});
afterEach(async () => {
	store.__reload();
	await close();
	await closeRef();
});

const seedText = () => JSON.stringify(createSeed(Date.parse('2026-11-30T12:00:00Z')));
async function boot(on: Db = db): Promise<LedgerData> {
	store.__reload();
	await store.initStore({ db: on, exitOnWriteFailure: false });
	return store.db();
}
const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

/** Every table's rows in position order, without the position itself (history tables keep gaps). */
async function dump(on: Db) {
	const out: Record<string, unknown[]> = {};
	for (const spec of TABLES) {
		const rows = (await sql<Record<string, unknown>>`select * from ${sql.table(spec.table)} order by position, ${sql.ref(spec.key[0])}`.execute(on)).rows;
		out[spec.table] = rows.map(({ position: _, ...r }) => r);
	}
	return out;
}

/** The database matches a fresh import of the in-memory ledger, row for row and object for object. */
async function expectSameAsFullImport() {
	await store.flushWrites();
	const data = store.db();
	const r = await importLedger(ref, JSON.stringify(data));
	expect(r.error).toBeNull();
	expect(await dump(db)).toEqual(await dump(ref));
	expect(compareLedgers(data, (await loadLedger(db))!.data)).toEqual([]);
	await sql`delete from ledger_meta`.execute(ref);
	for (const spec of [...TABLES].reverse()) await sql`delete from ${sql.table(spec.table)}`.execute(ref);
}

let campaign: Campaign;
let gm: User;
async function start() {
	await importLedger(db, seedText());
	const data = await boot();
	campaign = data.campaigns.find((c) => c.slug === 'ninefold-tide')!;
	gm = data.users.find((u) => u.id === 'u-ines')!;
	return data;
}

describe('tracked saves equal a full comparison', () => {
	it('create, edit, text save, rename, move, reorder, delete, restore and restart', async () => {
		const data = await start();
		const tracked0 = store.writeStats.tracked;
		const input = readEntryForm(data, gm, campaign, form({ kind: 'article', name: 'Ledger of Tides', summary: 'new', body: 'First text.', visibility: 'members' }));
		if ('error' in input) throw new Error(input.error);
		const e = createEntry(campaign, gm, input);
		await expectSameAsFullImport();

		expect(saveEntryText(store.db(), campaign, gm, e.id, 'Second text with a [[Ledger of Tides]] link.')).toBeNull();
		const edit = readEntryForm(store.db(), gm, campaign, form({ name: 'Ledger of Tides, renamed', summary: 'edited', body: 'Third text.', visibility: 'gm' }), store.db().entries.find((x) => x.id === e.id));
		if ('error' in edit) throw new Error(edit.error);
		updateEntry(campaign, gm, e.id, edit);
		await expectSameAsFullImport();

		const dir = store.db().directories.find((d) => d.worldId === campaign.worldId)!;
		updatePagePlacement(store.db(), gm.id, e.id, { directoryId: dir.id });
		reorderPages(store.db(), campaign.worldId, dir.id, store.db().entries.filter((x) => x.directoryId === dir.id).map((x) => x.id).reverse());
		deleteEntry(campaign, gm, e.id);
		restoreEntry(campaign, gm, e.id);
		await expectSameAsFullImport();

		// restart: the snapshot is rebuilt from the database, tracked saves carry on
		await boot();
		expect(saveEntryText(store.db(), campaign, gm, e.id, 'After a restart.')).toBeNull();
		await expectSameAsFullImport();
		expect(store.writeStats.tracked - tracked0).toBeGreaterThanOrEqual(4);
	});

	it('sign-ins, failures, sessions and webhooks interleaved with editor saves', async () => {
		const data = await start();
		const target = data.entries.find((x) => x.campaignId === campaign.id || x.worldId === campaign.worldId)!;
		store.mutate((d) => {
			d.webhooks.push({ id: 'wh-test', campaignId: campaign.id, name: 'Test', url: 'https://example.invalid/hook', type: 'json', secret: 's', events: ['entry.updated'], enabled: true, template: '', createdAt: '2026-11-30T12:00:00Z', updatedAt: '2026-11-30T12:00:00Z' } as never);
		});
		const tokens: string[] = [];
		for (let i = 0; i < 6; i++) {
			expect(saveEntryText(store.db(), campaign, gm, target.id, `Edit number ${i}.`)).toBeNull();
			tokens.push(startSession(gm, { ip: '10.0.0.1', userAgent: 'test', mfa: true }).token);
			store.mutate((d) => audit(d, { actor: gm, action: 'auth.signed-in', target: gm, ip: '10.0.0.1' }), { tracked: 'sign-in' });
			store.mutate((d) => noteFailure(d, { user: gm, ip: `10.0.0.${i}`, what: 'wrong password' }), { tracked: 'sign-in failure' });
			emit({ campaignId: campaign.id, event: 'entry.updated', actorId: gm.id, subject: { type: 'entry', id: target.id, name: target.name, path: `/e/${target.id}`, visibility: 'members' } as never });
			resolveSession(tokens[0], Date.now() + (i + 1) * 3_600_000);
			if (i % 2) endSession(tokens.pop());
		}
		await expectSameAsFullImport();
	});
});

describe('save guarantees', () => {
	it('freezes queued data: an edit after the change is not written with it', async () => {
		const data = await start();
		const e = data.entries.find((x) => x.worldId === campaign.worldId)!;
		expect(saveEntryText(data, campaign, gm, e.id, 'Queued text.')).toBeNull();
		// edited in memory without a change (a bug elsewhere): must not reach the database with the queued save
		store.db().entries.find((x) => x.id === e.id)!.summary = 'never saved';
		await store.flushWrites();
		const back = (await loadLedger(db))!.data.entries.find((x) => x.id === e.id)!;
		expect(back.summary).not.toBe('never saved');
		expect(JSON.stringify(back.body)).toContain('Queued text.');
	});

	it('retries a transient failure and reports success only after the commit', async () => {
		const data = await start();
		// the next commit meets a dropped connection, then the database answers again
		let failures = 0;
		const real = db.transaction.bind(db);
		(db as unknown as { transaction: unknown }).transaction = () =>
			failures > 0
				? {
						execute: async () => {
							failures--;
							throw Object.assign(new Error('connection reset'), { code: '08006' });
						}
					}
				: real();
		const e = data.entries.find((x) => x.worldId === campaign.worldId)!;
		failures = 1; // the next commit meets a dropped connection
		expect(saveEntryText(data, campaign, gm, e.id, 'Saved after a retry.')).toBeNull();
		await store.flushWrites();
		expect(failures).toBe(0);
		expect(JSON.stringify((await loadLedger(db))!.data.entries.find((x) => x.id === e.id)!.body)).toContain('Saved after a retry.');
	}, 20_000);

	it('a permanent failure fails the save, stops later changes, and a restart has only committed data', async () => {
		const data = await start();
		const e = data.entries.find((x) => x.worldId === campaign.worldId)!;
		expect(saveEntryText(data, campaign, gm, e.id, 'Committed text.')).toBeNull();
		await store.flushWrites();
		// a tracked change the database refuses (a visibility outside members/gm)
		store.mutate(
			(d) => {
				const x = d.entries.find((y) => y.id === e.id)!;
				x.visibility = 'nobody' as never;
				store.changed('entries', x);
			},
			{ tracked: 'bad change' }
		);
		await expect(store.flushWrites()).rejects.toThrow();
		expect(() => saveEntryText(store.db(), campaign, gm, e.id, 'Never saved.')).toThrow(/not accepting changes/);
		const back = await boot();
		const x = back.entries.find((y) => y.id === e.id)!;
		expect(x.visibility).not.toBe('nobody');
		expect(JSON.stringify(x.body)).toContain('Committed text.');
	});
});

describe('rows that did not move (fast path)', () => {
	const fresh = () => JSON.parse(seedText()) as LedgerData;
	const only = (field: keyof LedgerData, ...objects: object[]) => new Map([[field, new Set(objects)]]) as Touched;

	it('writes only the named row, as a full comparison would', () => {
		const d = fresh();
		const snap = diff(d).next;
		const e = d.entries[3];
		e.summary = 'Changed in place';
		const rows = vi.spyOn(TABLES.find((t) => t.table === 'entries')!, 'rows');
		const inc = incremental(d, snap, only('entries', e));
		expect(rows).not.toHaveBeenCalled(); // the rest of the table was not read
		rows.mockRestore();
		expect(sameChanges(inc, diff(d, snap))).toBeNull();
		expect(inc.count).toBe(1);
		// and the snapshot it leaves behind is the full comparison's
		expect(diff(d, inc.next).count).toBe(0);
	});

	it('falls back to reading the table when named rows swapped places', () => {
		const d = fresh();
		const snap = diff(d).next;
		const [a, b] = [d.entries[2], d.entries[3]];
		d.entries[2] = b;
		d.entries[3] = a;
		const inc = incremental(d, snap, only('entries', a, b));
		expect(sameChanges(inc, diff(d, snap))).toBeNull();
		expect(inc.count).toBe(2);
	});

	it('keeps a history row at its stable position when edited, and notices a prune plus append', () => {
		const d = fresh();
		const row = (i: number) => ({ id: `a-${i}`, at: `2026-11-30T12:00:${String(i).padStart(2, '0')}Z`, actorId: null, action: 'test', targetId: null });
		d.auditLog = Array.from({ length: 6 }, (_, i) => row(i)) as unknown as LedgerData['auditLog'];
		let snap = diff(d).next;
		d.auditLog.shift(); // prune: positions are kept, so this is a gap, not a renumbering
		snap = incremental(d, snap, new Map()).next;
		const mid = d.auditLog[2] as unknown as Record<string, unknown>;
		mid.action = 'edited';
		const inc = incremental(d, snap, only('auditLog', mid));
		expect(sameChanges(inc, diff(d, snap))).toBeNull();
		expect(inc.count).toBe(1);
		d.auditLog.shift();
		d.auditLog.push(row(9) as never);
		const capped = incremental(d, inc.next, only('auditLog', d.auditLog.at(-1)!));
		expect(sameChanges(capped, diff(d, inc.next))).toBeNull();
		expect(capped.count).toBe(2);
	});
});
