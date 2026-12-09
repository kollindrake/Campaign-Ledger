import { PGlite } from '@electric-sql/pglite';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { connect, migrateSchema, migrator, type Db } from './connect';

// Tests only. A real PostgreSQL for tests without a database server or native code:
// PGlite is PostgreSQL compiled to WebAssembly, run in-process. Set
// TEST_DATABASE_URL to run the same tests against a server instead (each test
// database is created and dropped).

function pgliteDialect(pglite: PGlite) {
	// Kysely's PostgresDialect only needs a pool with connect()/end(); PGlite
	// is one connection, so hand it out to one borrower at a time.
	let queue = Promise.resolve();
	const client = {
		async query(text: string, params: unknown[] = []) {
			if (!params.length && text.includes(';')) {
				const results = await pglite.exec(text);
				const last = results[results.length - 1];
				return { rows: last?.rows ?? [], rowCount: last?.affectedRows ?? 0, command: 'SELECT' };
			}
			const r = await pglite.query(text, params);
			return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length, command: /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? 'SELECT' };
		},
		release() {}
	};
	const pool = {
		async connect() {
			let release!: () => void;
			const prev = queue;
			queue = new Promise<void>((r) => (release = r));
			await prev;
			return { ...client, release };
		},
		async end() {
			await pglite.close();
		}
	};
	return new PostgresDialect({ pool: pool as never });
}

/** A migrated test database; `upTo` stops at that schema migration (for upgrade tests). */
export async function testDb(opts: { upTo?: string } = {}): Promise<{ db: Db; close: () => Promise<void> }> {
	const migrate = async (db: Db) => {
		if (!opts.upTo) return void (await migrateSchema(db));
		const { error } = await migrator(db).migrateTo(opts.upTo);
		if (error) throw error;
	};
	const url = process.env.TEST_DATABASE_URL;
	if (url) {
		const admin = connect(url, { max: 1 });
		const name = `ledger_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
		await sql.raw(`create database ${name}`).execute(admin);
		const u = new URL(url);
		u.pathname = `/${name}`;
		const db = connect(u.toString(), { max: 4 });
		await migrate(db);
		return {
			db,
			close: async () => {
				await db.destroy();
				await sql.raw(`drop database ${name}`).execute(admin);
				await admin.destroy();
			}
		};
	}
	const db: Db = new Kysely({ dialect: pgliteDialect(new PGlite()) });
	await migrate(db);
	return { db, close: () => db.destroy() };
}
