import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData } from '#lib/types';
import { CURRENT_VERSION, migrate } from './migrations';
import { createInitial } from './instance';
import type { Db } from './db/connect';
import type { Snapshot } from './db/ledger';

// The ledger store. The whole ledger is held in memory and read
// synchronously through db(); every change goes through mutate(). Two
// backends persist it:
//
// - PostgreSQL (when DATABASE_URL is set): the production path. initStore()
//   loads the ledger at startup; each mutate() turns the change into a change
//   set (rows that differ from the last save) and queues it. The queue writes
//   one transaction per change, in order. The request hook awaits
//   flushWrites() before sending a response, so nothing is reported saved
//   until PostgreSQL has committed it. If a write fails the process stops
//   serving (readiness turns false) and exits, so a restart reloads the last
//   committed state rather than carrying on with memory the database
//   doesn't have. An advisory lock keeps a second web process off the same
//   database. See docs/production/architecture.md.
//
// - JSON file (no DATABASE_URL): local development and the original
//   behaviour. data/ledger.json by default, rewritten after every change.
//   Older files are migrated in place after a copy is saved next to them as
//   ledger.json.v<N>.bak. A file from a newer build is never overwritten.
//
// Concurrency: one Node process owns the data. `mutate` runs its callback
// synchronously, so no other request or job can interleave with it:
// check-then-write inside one mutate is atomic.

const FILE = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');

let cache: LedgerData | null = null;

export type Backend = 'json' | 'postgres';
export const backend: Backend = process.env.DATABASE_URL ? 'postgres' : 'json';

// ---------- JSON file ----------

function load(): LedgerData {
	let text: string | null = null;
	try {
		text = fs.readFileSync(FILE, 'utf8');
	} catch {
		// missing: a new installation
	}
	if (text !== null) {
		let parsed: { version: number } | null = null;
		try {
			parsed = JSON.parse(text);
		} catch {
			// Unreadable JSON: keep it for inspection, then start from the seed.
			fs.copyFileSync(FILE, `${FILE}.unreadable-${Date.now()}.bak`);
		}
		if (parsed) {
			if (parsed.version === CURRENT_VERSION) return parsed as LedgerData;
			const result = migrate(parsed as never); // throws for newer versions
			if (result) {
				fs.copyFileSync(FILE, `${FILE}.v${result.from}.bak`);
				write(result.data);
				console.log(`[ledger] migrated ${FILE} from version ${result.from} to ${CURRENT_VERSION}`);
				return result.data;
			}
			// Demo data from before migrations existed (v1, v2): never discard
			// it silently. Keep a copy, then start a new ledger.
			const backup = `${FILE}.v${parsed.version ?? 'unknown'}.bak`;
			fs.copyFileSync(FILE, backup);
			console.warn(`[ledger] ${FILE} predates migrations; kept a copy at ${backup} and started a new ledger`);
		}
	}
	// A new installation starts blank; demo content only in demonstration mode.
	const { data: fresh, demo } = createInitial();
	write(fresh);
	console.log(demo ? `[ledger] demonstration mode: wrote the ${demo} demo campaign to ${FILE}` : `[ledger] new installation: started an empty campaign in ${FILE}`);
	return fresh;
}

function write(data: LedgerData) {
	fs.mkdirSync(path.dirname(FILE), { recursive: true });
	const tmp = `${FILE}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(data, null, '\t'));
	fs.renameSync(tmp, FILE);
}

// ---------- PostgreSQL ----------

interface PgState {
	db: Db;
	snapshot: Snapshot;
	/** tail of the write queue */
	tail: Promise<void>;
	failed: Error | null;
	diff: typeof import('./db/ledger').diff;
	apply: typeof import('./db/ledger').applyChanges;
}

let pgState: PgState | null = null;
let initPromise: Promise<void> | null = null;

/** Advisory lock key held by the one web process that owns the ledger ("LEDGER" in ASCII). */
export const WRITER_LOCK = 0x4c4544474552;

/**
 * Load the ledger before serving. With PostgreSQL this connects (with
 * retries), refuses to run on an unmigrated schema, takes the writer lock and
 * reads everything into memory. With the JSON file it just loads it.
 */
export function initStore(opts: { db?: Db; exitOnWriteFailure?: boolean } = {}): Promise<void> {
	initPromise ??= (async () => {
		if (backend === 'json' && !opts.db) {
			db();
			return;
		}
		const { connect, waitForDb, pendingMigrations } = await import('./db/connect');
		const ledger = await import('./db/ledger');
		const { upgradeStoredData, writeFresh } = await import('./db/import');
		const conn = opts.db ?? connect(process.env.DATABASE_URL!, { applicationName: 'campaign-ledger-web' });
		await waitForDb(conn);
		const pending = await pendingMigrations(conn);
		if (pending.length) throw new Error(`Database schema is not up to date (pending: ${pending.join(', ')}). Run the migrate command first.`);
		if (!opts.db) await holdWriterLock();
		const from = await upgradeStoredData(conn);
		if (from !== null) console.log(`[ledger] upgraded stored data from version ${from} to ${CURRENT_VERSION}`);
		let loaded = await ledger.loadLedger(conn);
		if (!loaded) {
			// An empty database is a new installation: start blank (or the demo in demonstration mode).
			const { data: fresh, demo } = createInitial();
			await writeFresh(conn, fresh);
			console.log(demo ? `[ledger] demonstration mode: wrote the ${demo} demo campaign to an empty database` : '[ledger] new installation: started an empty campaign');
			loaded = (await ledger.loadLedger(conn))!;
		}
		cache = loaded.data;
		gen++;
		pgState = { db: conn, snapshot: loaded.snapshot, tail: Promise.resolve(), failed: null, diff: ledger.diff, apply: ledger.applyChanges };
		exitOnFailure = opts.exitOnWriteFailure ?? !opts.db;
		if (!opts.db) process.once('sveltekit:shutdown', () => void closeStore());
	})();
	return initPromise;
}

let exitOnFailure = true;
let lockClient: import('pg').Client | null = null;
let closing = false;

/** Graceful shutdown (adapter-node emits sveltekit:shutdown after the last request): commit queued changes, then disconnect. */
export async function closeStore(): Promise<void> {
	if (!pgState || closing) return;
	closing = true;
	try {
		await pgState.tail;
	} finally {
		await pgState.db.destroy().catch(() => {});
		await lockClient?.end().catch(() => {});
		console.log('[ledger] saved and disconnected');
	}
}

/** A dedicated connection holding a session-level advisory lock for the life of the process. */
async function holdWriterLock() {
	const pg = (await import('pg')).default;
	const client = new pg.Client({ connectionString: process.env.DATABASE_URL, application_name: 'campaign-ledger-writer-lock' });
	await client.connect();
	const r = await client.query('select pg_try_advisory_lock($1) as ok', [WRITER_LOCK]);
	if (!r.rows[0].ok) {
		await client.end();
		throw new Error('Another Campaign Ledger web process already owns this database. Run one web container per database.');
	}
	// Losing this connection means another process could take over: stop.
	client.on('error', (e) => !closing && fail(new Error(`writer lock connection lost: ${e.message}`)));
	client.on('end', () => !closing && pgState && !pgState.failed && fail(new Error('writer lock connection closed')));
	lockClient = client;
}

function fail(e: Error) {
	if (!pgState || pgState.failed) return;
	pgState.failed = e;
	console.error('[ledger] could not save to PostgreSQL; stopping so a restart reloads committed data:', e.message);
	if (exitOnFailure) setTimeout(() => process.exit(1), 250).unref();
}

function queueWrite(data: LedgerData) {
	const s = pgState!;
	if (s.failed) throw new Error('The ledger is not accepting changes (an earlier save failed).');
	const changes = s.diff(data, s.snapshot);
	if (!changes.count) return;
	s.snapshot = changes.next;
	s.tail = s.tail.then(async () => {
		if (s.failed) return;
		try {
			await s.db.transaction().execute((trx) => s.apply(trx, changes));
		} catch (e) {
			fail(e as Error);
		}
	});
}

/** Wait until every queued change is committed. Throws if a save failed. */
export async function flushWrites(): Promise<void> {
	if (!pgState) return;
	await pgState.tail;
	if (pgState.failed) throw pgState.failed;
}

/** For the health check. */
export async function storeHealth(): Promise<{ ok: boolean; backend: Backend; detail: string }> {
	if (backend === 'json' && !pgState) return { ok: !!cache, backend, detail: cache ? 'loaded' : 'not loaded' };
	if (!pgState) return { ok: false, backend: 'postgres', detail: 'starting' };
	if (pgState.failed) return { ok: false, backend: 'postgres', detail: 'a save failed' };
	try {
		await pgState.db.selectNoFrom((eb) => eb.lit(1).as('ok')).execute();
		return { ok: true, backend: 'postgres', detail: 'ready' };
	} catch {
		return { ok: false, backend: 'postgres', detail: 'database unreachable' };
	}
}

// ---------- shared ----------

export function db(): LedgerData {
	if (!cache) {
		if (backend === 'postgres' || pgState) throw new Error('The ledger store has not finished loading (initStore).');
		cache = load();
	}
	return cache;
}

let persist = true;
let gen = 0;

/** Bumped by every change; lets readers cache values derived from the whole ledger. */
export function generation(): number {
	return gen;
}

/** Apply a change and persist it. Synchronous on purpose: see the note above. */
export function mutate<T>(fn: (data: LedgerData) => T): T {
	const data = db();
	if (pgState?.failed) throw new Error('The ledger is not accepting changes (an earlier save failed).');
	const result = fn(data);
	gen++;
	if (pgState) queueWrite(data);
	else if (persist) write(data);
	return result;
}

/** Directory for uploaded files (banner images), next to the data file. */
export function uploadsDir(): string {
	return process.env.LEDGER_UPLOADS ?? path.join(path.dirname(FILE), 'uploads');
}

/** Tests only: forget the cached data so the next db() reads the file again (simulates a restart). */
export function __reload() {
	gen++;
	cache = null;
	persist = true;
	pgState = null;
	initPromise = null;
}

/** Tests only: swap in an in-memory dataset (and stop writing to disk). */
export function __setData(data: LedgerData | null) {
	gen++;
	cache = data;
	persist = data === null;
}
