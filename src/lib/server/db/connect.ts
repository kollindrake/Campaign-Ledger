import { Kysely, PostgresDialect } from 'kysely';
import { Migrator, type MigrationProvider } from 'kysely/migration';
import pg from 'pg';
import { sql } from 'kysely';
import { schemaMigrations } from './migrations';
import { TABLES } from './tables';

// Database connections. Production uses `pg` (pure JavaScript; the optional
// native binding is never installed, see .npmrc). Tests pass their own
// dialect (PGlite, a WebAssembly build of PostgreSQL) through openDb.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = Kysely<any>;

export interface DbOptions {
	/** connections in the pool */
	max?: number;
	applicationName?: string;
}

export function connect(url: string, opts: DbOptions = {}): Db {
	const pool = new pg.Pool({
		connectionString: url,
		max: opts.max ?? 10,
		application_name: opts.applicationName ?? 'campaign-ledger',
		connectionTimeoutMillis: 10_000,
		idleTimeoutMillis: 30_000
	});
	// An idle client losing its connection (database restart) must not crash
	// the process; the pool replaces it on next use.
	pool.on('error', (e) => console.error('[db] idle connection error:', redact(e.message)));
	return new Kysely({ dialect: new PostgresDialect({ pool }) });
}

const provider: MigrationProvider = { getMigrations: async () => schemaMigrations };

export function migrator(db: Db) {
	return new Migrator({ db, provider, migrationTableName: 'ledger_schema_migrations', migrationLockTableName: 'ledger_schema_migrations_lock' });
}

/** Apply pending schema migrations. Safe to run from several containers at once (Kysely locks). */
export async function migrateSchema(db: Db): Promise<string[]> {
	const { error, results } = await migrator(db).migrateToLatest();
	if (error) throw error instanceof Error ? error : new Error(String(error));
	return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
}

/** Names of schema migrations not yet applied. */
export async function pendingMigrations(db: Db): Promise<string[]> {
	const all = await migrator(db).getMigrations();
	return all.filter((m) => !m.executedAt).map((m) => m.name);
}

/** Throw unless every table the app reads and writes exists (after migrations, a sanity check). */
export async function verifySchema(db: Db): Promise<void> {
	const want = ['ledger_meta', ...TABLES.map((t) => t.table)];
	const r = await sql<{ name: string }>`select table_name as name from information_schema.tables where table_schema = current_schema() and table_name = any(${want})`.execute(db);
	const have = new Set(r.rows.map((x) => x.name));
	const missing = want.filter((t) => !have.has(t));
	if (missing.length) throw new Error(`Database schema is incomplete (missing tables: ${missing.join(', ')}).`);
}

/** Wait for the database to accept connections, with capped backoff. */
export async function waitForDb(db: Db, { attempts = 30, log = console.log } = {}): Promise<void> {
	let delay = 500;
	for (let i = 1; ; i++) {
		try {
			await db.selectNoFrom((eb) => eb.lit(1).as('ok')).execute();
			return;
		} catch (e) {
			if (i >= attempts) throw e;
			log(`[db] not ready (${redact((e as Error).message)}); retry ${i}/${attempts - 1} in ${delay} ms`);
			await new Promise((r) => setTimeout(r, delay));
			delay = Math.min(delay * 2, 10_000);
		}
	}
}

/** Strip anything that looks like a connection string's password from a message. */
export function redact(msg: string): string {
	return msg.replace(/(postgres(?:ql)?:\/\/[^:/@\s]+:)[^@\s]+@/gi, '$1***@');
}
