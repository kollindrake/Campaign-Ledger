import { sql } from 'kysely';
import type { LedgerData } from '#lib/types';
import type { Db } from './connect';
import { keyOf, TABLES, type Row, type TableSpec } from './tables';

// Reading and writing the whole ledger in PostgreSQL.
//
// The app keeps the ledger in memory (see #lib/server/store). Each change is
// turned into a change set by comparing every table's rows with the last
// saved state (`Snapshot`), and the change set is written in one transaction.

/**
 * What was last written: table -> row key -> serialized row, and for the
 * stable-order tables (see TableSpec.stableOrder) each row's position.
 */
export interface Snapshot {
	rows: Map<string, Map<string, string>>;
	positions: Map<string, Map<string, number>>;
}

export const emptySnapshot = (): Snapshot => ({ rows: new Map(), positions: new Map() });

const MAX_POSITION = 2 ** 31 - 1; // position is an integer column

/**
 * Positions for rows in array order (`keys`) that keep each row's previous
 * position (`prev`) when the order allows it: known rows must still be in
 * increasing position order, and new rows must fit in the gaps around them
 * (in practice new rows are appended, so they go after the last one).
 * Otherwise every row is renumbered 0, 1, 2… like the other tables, which
 * rewrites them all but always preserves the order.
 */
export function stablePositions(keys: string[], prev: Map<string, number> | undefined): number[] {
	const n = keys.length;
	const index = () => keys.map((_, i) => i);
	if (!prev?.size) return index();
	const out = new Array<number>(n);
	let last = -1; // position of the previous row (rows start at 0)
	for (let i = 0; i < n; ) {
		const p = prev.get(keys[i]);
		if (p !== undefined) {
			if (p <= last) return index();
			out[i++] = last = p;
			continue;
		}
		// a run of new rows: they need room before the next known row
		let j = i;
		while (j < n && !prev.has(keys[j])) j++;
		const limit = j < n ? prev.get(keys[j])! : MAX_POSITION + 1;
		if (last + (j - i) >= limit) return index();
		for (; i < j; i++) out[i] = ++last;
	}
	return out;
}

/** Rows of one table, with stable positions where the table keeps them. */
function rowsOf(spec: TableSpec, data: LedgerData, prev: Snapshot): Row[] {
	const rows = spec.rows(data);
	if (!spec.stableOrder) return rows;
	const pos = stablePositions(rows.map((r) => keyOf(spec, r)), prev.positions.get(spec.table));
	for (let i = 0; i < rows.length; i++) rows[i].position = pos[i];
	return rows;
}

export interface TableChanges {
	table: string;
	key: string[];
	/** rows to insert or update; `doc` already serialized */
	upserts: Row[];
	/** primary key values of rows to delete */
	deletes: Row[];
}

export interface ChangeSet {
	tables: TableChanges[];
	/** the snapshot after this change set is written */
	next: Snapshot;
	count: number;
}

export const DATA_VERSION_KEY = 'data_version';

/** Serialize the ledger into rows and compare with `prev` (empty = write everything). */
export function diff(data: LedgerData, prev: Snapshot = emptySnapshot()): ChangeSet {
	const next = emptySnapshot();
	const tables: TableChanges[] = [];
	let count = 0;
	for (const spec of TABLES) {
		const before = prev.rows.get(spec.table) ?? new Map<string, string>();
		const after = new Map<string, string>();
		const positions = spec.stableOrder ? new Map<string, number>() : null;
		const upserts: Row[] = [];
		for (const row of rowsOf(spec, data, prev)) {
			const k = keyOf(spec, row);
			const json = JSON.stringify(row);
			after.set(k, json);
			positions?.set(k, row.position as number);
			if (before.get(k) !== json) upserts.push('doc' in row ? { ...row, doc: JSON.stringify(row.doc) } : row);
		}
		const deletes: Row[] = [];
		for (const k of before.keys()) if (!after.has(k)) deletes.push(Object.fromEntries(spec.key.map((c, i) => [c, k.split('\u0000')[i]])));
		next.rows.set(spec.table, after);
		if (positions) next.positions.set(spec.table, positions);
		if (upserts.length || deletes.length) {
			tables.push({ table: spec.table, key: spec.key, upserts, deletes });
			count += upserts.length + deletes.length;
		}
	}
	return { tables, next, count };
}

const CHUNK = 500;

/** Write a change set inside an open transaction. */
export async function applyChanges(trx: Db, changes: ChangeSet): Promise<void> {
	for (const t of changes.tables) {
		for (let i = 0; i < t.deletes.length; i += CHUNK) {
			const part = t.deletes.slice(i, i + CHUNK);
			await trx
				.deleteFrom(t.table)
				.where((eb) => eb.or(part.map((k) => eb.and(t.key.map((c) => eb(c, '=', k[c]))))))
				.execute();
		}
		for (let i = 0; i < t.upserts.length; i += CHUNK) {
			const part = t.upserts.slice(i, i + CHUNK);
			const cols = Object.keys(part[0]).filter((c) => !t.key.includes(c));
			await trx
				.insertInto(t.table)
				.values(part)
				.onConflict((oc) => {
					const target = oc.columns(t.key as never);
					return cols.length ? target.doUpdateSet(Object.fromEntries(cols.map((c) => [c, sql.ref(`excluded.${c}`)]))) : target.doNothing();
				})
				.execute();
		}
	}
}

/**
 * Delete every ledger row (inside a transaction; used only to replace an
 * untouched blank ledger). Also forgets the encryption key check, since the
 * blank ledger encrypted nothing: the next start records the key in use then
 * (the imported ledger's original key, if its two-factor secrets should keep working).
 */
export async function clearLedger(trx: Db): Promise<void> {
	for (const spec of [...TABLES].reverse()) await trx.deleteFrom(spec.table).execute();
	await trx.deleteFrom('ledger_meta').where('key', 'in', [DATA_VERSION_KEY, 'encryption_key_check']).execute();
}

export async function setDataVersion(trx: Db, version: number): Promise<void> {
	await setMeta(trx, DATA_VERSION_KEY, version);
}

export async function setMeta(trx: Db, key: string, value: unknown): Promise<void> {
	await trx
		.insertInto('ledger_meta')
		.values({ key, value: JSON.stringify(value) })
		.onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(value), updated_at: sql`now()` }))
		.execute();
}

export async function getMeta<T>(db: Db, key: string): Promise<T | null> {
	const row = await db.selectFrom('ledger_meta').select('value').where('key', '=', key).executeTakeFirst();
	return row ? (parseJson(row.value) as T) : null;
}

/** PGlite returns jsonb already parsed, `pg` too; strings only for json stored as text. */
function parseJson(v: unknown): unknown {
	return typeof v === 'string' ? JSON.parse(v) : v;
}

/** The ledger as stored, or null for a database that has never held one. */
export async function loadLedger(db: Db): Promise<{ data: LedgerData; snapshot: Snapshot } | null> {
	const version = await getMeta<number>(db, DATA_VERSION_KEY);
	if (version === null) return null;
	const data = { version } as unknown as Record<string, unknown>;
	const stored = emptySnapshot();
	for (const spec of TABLES) {
		if (!spec.field) continue;
		if (spec.stableOrder) {
			// ties (never written by this version) keep the order they had: id breaks them
			const rows = await db.selectFrom(spec.table).select(['doc', 'position']).orderBy('position').orderBy(spec.key[0] as never).execute();
			data[spec.field] = rows.map((r) => parseJson(r.doc));
			stored.positions.set(spec.table, new Map(spec.rows({ [spec.field]: data[spec.field] } as unknown as LedgerData).map((row, i) => [keyOf(spec, row), Number(rows[i].position)])));
		} else {
			const rows = await db.selectFrom(spec.table).select('doc').orderBy('position').execute();
			data[spec.field] = rows.map((r) => parseJson(r.doc));
		}
	}
	const ledger = data as unknown as LedgerData;
	// Rebuild the snapshot from what was read, so the first change after a
	// load writes only what actually changed. History tables keep their
	// stored positions; if those can't be kept (ties from an older version),
	// the table is left out of the snapshot so the next save renumbers it.
	const snapshot = diff(ledger, stored).next;
	for (const spec of TABLES) {
		const kept = snapshot.positions.get(spec.table);
		const had = stored.positions.get(spec.table);
		if (kept && had && [...kept].some(([k, p]) => had.get(k) !== p)) {
			snapshot.rows.delete(spec.table);
			snapshot.positions.delete(spec.table);
		}
	}
	return { data: ledger, snapshot };
}

/**
 * Renumber the history tables' positions 0, 1, 2… in their current order
 * (inside a transaction, with the web process stopped). Only needed before
 * going back to a build older than stable history positions: those builds
 * assume position = array index and would misplace rows written after a
 * gap. The order itself does not change. Returns rows renumbered per table.
 */
export async function renumberHistory(trx: Db): Promise<Record<string, number>> {
	const out: Record<string, number> = {};
	for (const spec of TABLES.filter((t) => t.stableOrder)) {
		const k = spec.key[0];
		const r = await sql`
			update ${sql.table(spec.table)} t set position = o.n
			from (select ${sql.ref(k)} as k, (row_number() over (order by position, ${sql.ref(k)}) - 1)::int as n from ${sql.table(spec.table)}) o
			where t.${sql.ref(k)} = o.k and t.position <> o.n`.execute(trx);
		out[spec.table] = Number(r.numAffectedRows ?? 0);
	}
	return out;
}

/** Row counts per table, for reports and verification. */
export async function tableCounts(db: Db): Promise<Record<string, number>> {
	const out: Record<string, number> = {};
	for (const spec of TABLES) {
		const r = await db.selectFrom(spec.table).select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
		out[spec.table] = Number(r.n);
	}
	return out;
}

/** Expected row counts for a ledger, the same shape as tableCounts. */
export function expectedCounts(data: LedgerData): Record<string, number> {
	return Object.fromEntries(TABLES.map((s: TableSpec) => [s.table, s.rows(data).length]));
}

export async function isEmpty(db: Db): Promise<boolean> {
	const counts = await tableCounts(db);
	const version = await getMeta(db, DATA_VERSION_KEY);
	return version === null && Object.values(counts).every((n) => n === 0);
}
