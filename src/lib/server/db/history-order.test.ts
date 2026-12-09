import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import type { AuditEvent, LedgerData } from '#lib/types';
import { audit, AUDIT_KEEP } from '../auth/accounts';
import { recordRevision, REVISIONS_KEPT, revisionsOf } from '../revisions';
import { createSeed } from '../seed';
import type { Db } from './connect';
import { applyChanges, diff, emptySnapshot, loadLedger, renumberHistory, setDataVersion, stablePositions, type ChangeSet, type Snapshot } from './ledger';
import { testDb } from './pglite.test-helper';

// Phase 2 of the performance plan: the audit log and page history keep a
// stable position per row, so appending one and pruning the oldest writes
// two rows instead of renumbering every survivor. Order must survive saves,
// restarts, the upgrade from index positions and the rollback command.

let db: Db;
let close: () => Promise<void>;
beforeEach(async () => ({ db, close } = await testDb()));
afterEach(async () => close());

const T = Date.parse('2026-11-30T12:00:00Z');
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const touched = (c: ChangeSet, table: string) => {
	const t = c.tables.find((x) => x.table === table);
	return { upserts: t?.upserts.length ?? 0, deletes: t?.deletes.length ?? 0 };
};
async function save(data: LedgerData, prev: Snapshot) {
	const c = diff(data, prev);
	await db.transaction().execute(async (trx) => {
		await applyChanges(trx, c);
		await setDataVersion(trx, data.version);
	});
	return c;
}
const event = (i: number, at = T + i * 1000): AuditEvent => ({ id: `a-${String(i).padStart(6, '0')}`, at: new Date(at).toISOString(), actorId: null, action: 'test', targetId: null, detail: '', ip: null });
const positions = async (table: string) => (await sql<{ id: string; position: number }>`select id, position from ${sql.table(table)} order by position`.execute(db)).rows;

describe('stablePositions', () => {
	const prev = (pairs: [string, number][]) => new Map(pairs);
	it('numbers a first save 0, 1, 2…', () => {
		expect(stablePositions(['a', 'b', 'c'], undefined)).toEqual([0, 1, 2]);
		expect(stablePositions([], prev([['a', 3]]))).toEqual([]);
	});
	it('keeps positions when the oldest rows go and new rows are appended', () => {
		expect(stablePositions(['c', 'd', 'e'], prev([['a', 0], ['b', 1], ['c', 2], ['d', 3]]))).toEqual([2, 3, 4]);
		expect(stablePositions(['a', 'c'], prev([['a', 0], ['b', 1], ['c', 2]]))).toEqual([0, 2]);
	});
	it('fits new rows into a gap, or renumbers when there is none', () => {
		expect(stablePositions(['a', 'x', 'c'], prev([['a', 0], ['c', 2]]))).toEqual([0, 1, 2]);
		expect(stablePositions(['a', 'x', 'y', 'c'], prev([['a', 0], ['c', 2]]))).toEqual([0, 1, 2, 3]);
		expect(stablePositions(['x', 'a'], prev([['a', 5]]))).toEqual([0, 5]);
	});
	it('renumbers when rows changed order', () => {
		expect(stablePositions(['b', 'a'], prev([['a', 0], ['b', 1]]))).toEqual([0, 1]);
	});
});

describe('audit log at the cap', () => {
	it('one more event writes one row and deletes one, and the order survives a restart', async () => {
		const data = createSeed(T);
		data.auditLog = Array.from({ length: AUDIT_KEEP }, (_, i) => event(i));
		const first = await save(data, emptySnapshot());
		expect(touched(first, 'audit_log').upserts).toBe(AUDIT_KEEP);

		audit(data, { actor: data.users[0], action: 'auth.signed-in' });
		expect(data.auditLog.length).toBe(AUDIT_KEEP);
		const second = await save(data, first.next);
		expect(touched(second, 'audit_log')).toEqual({ upserts: 1, deletes: 1 });

		// restart: positions come back from the database, so the next event is two rows again
		const back = (await loadLedger(db))!;
		expect(ids(back.data.auditLog)).toEqual(ids(data.auditLog));
		audit(back.data, { actor: back.data.users[0], action: 'auth.signed-in' });
		const third = await save(back.data, back.snapshot);
		expect(touched(third, 'audit_log')).toEqual({ upserts: 1, deletes: 1 });
		const again = (await loadLedger(db))!;
		expect(ids(again.data.auditLog)).toEqual(ids(back.data.auditLog));
		expect(again.data.auditLog.at(-1)!.action).toBe('auth.signed-in');
	});

	it('keeps the order of events with the same timestamp', async () => {
		const data = createSeed(T);
		data.auditLog = [event(3, T), event(1, T), event(2, T)];
		let snap = (await save(data, emptySnapshot())).next;
		data.auditLog.push(event(0, T));
		data.auditLog.shift();
		snap = (await save(data, snap)).next;
		expect(ids((await loadLedger(db))!.data.auditLog)).toEqual(['a-000001', 'a-000002', 'a-000000']);
		void snap;
	});

	it('handles empty, under-cap and exact-cap logs', async () => {
		for (const n of [0, 5, AUDIT_KEEP]) {
			const data = createSeed(T);
			data.auditLog = Array.from({ length: n }, (_, i) => event(i));
			await sql`delete from audit_log`.execute(db);
			const first = await save(data, emptySnapshot());
			audit(data, { actor: data.users[0], action: 'x' });
			const c = await save(data, first.next);
			expect(touched(c, 'audit_log')).toEqual({ upserts: 1, deletes: n === AUDIT_KEEP ? 1 : 0 });
			expect(ids((await loadLedger(db))!.data.auditLog)).toEqual(ids(data.auditLog));
		}
	});
});

describe('page history at the cap', () => {
	it('a save past 30 versions inserts one and deletes the oldest; other pages keep their rows', async () => {
		const data = createSeed(T);
		const page = data.entries[0];
		const other = data.entries[1];
		const mk = (entryId: string, n: number, at: number) => ({ id: `rev-${entryId}-${n}`, worldId: page.worldId, entryId, number: n, name: 'x', summary: `v${n}`, body: page.body, createdAt: new Date(at).toISOString(), createdBy: 'u-mira' });
		// interleaved histories of two pages, the newest of the first equal to its current text
		data.revisions = [];
		for (let n = 1; n <= REVISIONS_KEPT; n++) data.revisions.push(mk(page.id, n, T - 1e9 + n), mk(other.id, n, T - 1e9 + n));
		Object.assign(data.revisions.at(-2)!, { name: page.name, summary: page.summary, body: page.body });
		const first = await save(data, emptySnapshot());

		const before = { name: page.name, summary: page.summary, body: page.body, updatedAt: page.updatedAt, updatedBy: page.updatedBy };
		page.summary = 'edited';
		recordRevision(data, before, page, 'u-ines', { now: new Date(T) });
		expect(revisionsOf(data, page.id).length).toBe(REVISIONS_KEPT);
		const c = await save(data, first.next);
		expect(touched(c, 'revisions')).toEqual({ upserts: 1, deletes: 1 });

		const back = (await loadLedger(db))!;
		expect(ids(back.data.revisions)).toEqual(ids(data.revisions));
		expect(revisionsOf(back.data, page.id).map((r) => r.number)).toEqual(revisionsOf(data, page.id).map((r) => r.number));
	});
});

describe('upgrade and rollback', () => {
	it('reads positions written by the previous version (0, 1, 2…) and writes only new rows', async () => {
		const data = createSeed(T);
		data.auditLog = Array.from({ length: 50 }, (_, i) => event(i));
		await save(data, emptySnapshot());
		const back = (await loadLedger(db))!;
		back.data.auditLog.push(event(50));
		back.data.auditLog.splice(0, 1);
		expect(touched(await save(back.data, back.snapshot), 'audit_log')).toEqual({ upserts: 1, deletes: 1 });
	});

	it('renumbers ties left by older data on the next save, in their loaded order', async () => {
		const data = createSeed(T);
		data.auditLog = Array.from({ length: 5 }, (_, i) => event(i));
		await save(data, emptySnapshot());
		await sql`update audit_log set position = 0`.execute(db);
		const back = (await loadLedger(db))!;
		expect(ids(back.data.auditLog)).toEqual(ids(data.auditLog)); // ties broken by id
		back.data.auditLog.push(event(9));
		const c = await save(back.data, back.snapshot);
		expect(touched(c, 'audit_log').upserts).toBe(6);
		expect((await positions('audit_log')).map((r) => r.position)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it('renumber-history restores index positions for an older build without changing the order', async () => {
		const data = createSeed(T);
		data.auditLog = Array.from({ length: 10 }, (_, i) => event(i));
		let snap = (await save(data, emptySnapshot())).next;
		data.auditLog.splice(0, 4);
		data.auditLog.push(event(10), event(11));
		snap = (await save(data, snap)).next;
		expect((await positions('audit_log')).map((r) => r.position)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
		const n = await db.transaction().execute((trx) => renumberHistory(trx));
		expect(n.audit_log).toBe(8);
		const rows = await positions('audit_log');
		expect(rows.map((r) => r.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(rows.map((r) => r.id)).toEqual(ids(data.auditLog));
		// an older build's view: positions = array index, which now matches the table
		const old = diff((await loadLedger(db))!.data);
		const pos = old.next.positions.get('audit_log')!;
		expect(rows.every((r) => pos.get(r.id) === r.position)).toBe(true);
		void snap;
	});
});
