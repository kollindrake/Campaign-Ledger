import { sql } from 'kysely';
import type { LedgerData } from '#lib/types';
import type { Db } from './connect';
import { keyOf, TABLES, type Row, type TableSpec } from './tables';

// Reading and writing the whole ledger in PostgreSQL.
//
// The app keeps the ledger in memory (see #lib/server/store). Each change is
// turned into a change set by comparing every table's rows with the last
// saved state (`Snapshot`), and the change set is written in one transaction.

/** table -> row key -> serialized row, as last written */
export type Snapshot = Map<string, Map<string, string>>;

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
export function diff(data: LedgerData, prev: Snapshot = new Map()): ChangeSet {
	const next: Snapshot = new Map();
	const tables: TableChanges[] = [];
	let count = 0;
	for (const spec of TABLES) {
		const before = prev.get(spec.table) ?? new Map<string, string>();
		const after = new Map<string, string>();
		const upserts: Row[] = [];
		for (const row of spec.rows(data)) {
			const k = keyOf(spec, row);
			const json = JSON.stringify(row);
			after.set(k, json);
			if (before.get(k) !== json) upserts.push('doc' in row ? { ...row, doc: JSON.stringify(row.doc) } : row);
		}
		const deletes: Row[] = [];
		for (const k of before.keys()) if (!after.has(k)) deletes.push(Object.fromEntries(spec.key.map((c, i) => [c, k.split('\u0000')[i]])));
		next.set(spec.table, after);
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
	for (const spec of TABLES) {
		if (!spec.field) continue;
		const rows = await db.selectFrom(spec.table).select('doc').orderBy('position').execute();
		data[spec.field] = rows.map((r) => parseJson(r.doc));
	}
	const ledger = data as unknown as LedgerData;
	// Rebuild the snapshot from what was read, so the first change after a
	// load writes only what actually changed.
	return { data: ledger, snapshot: diff(ledger).next };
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
