import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData } from '#lib/types';
import { CURRENT_VERSION, migrate } from './migrations';
import { createInitial } from './instance';
import type { Db } from './db/connect';
import { diff as fullDiff, incremental, sameChanges, type ChangeSet, type Snapshot, type Touched } from './db/ledger';
import { databaseUrl, isProduction, truthy, uploadDirSetting, verifyWritesSetting, writeStatsSetting } from './env';

// The ledger store. The whole ledger is held in memory and read
// synchronously through db(); every change goes through mutate(). Two
// backends persist it:
//
// - PostgreSQL (DATABASE_URL, or POSTGRES_HOST and friends; see ./env): the
//   only store in production (NODE_ENV=production refuses to start without
//   it, and never falls back to the file). initStore() runs the start-up
//   sequence (wait for the database, take the writer lock, apply pending
//   migrations, verify the schema, check the encryption key) and loads the
//   ledger; each mutate() turns the change into a change
//   set (rows that differ from the last save) and queues it. The queue writes
//   one transaction per change, in order. The request hook awaits
//   flushWrites() before sending a response, so nothing is reported saved
//   until PostgreSQL has committed it. If a write fails the process stops
//   serving (readiness turns false) and exits, so a restart reloads the last
//   committed state rather than carrying on with memory the database
//   doesn't have. An advisory lock keeps a second web process off the same
//   database. See docs/production/architecture.md.
//
// - JSON file (no database configured, not production): local development
//   only (`npm run dev`). data/ledger.json by default, rewritten after every change.
//   Older files are migrated in place after a copy is saved next to them as
//   ledger.json.v<N>.bak. A file from a newer build is never overwritten.
//
// Concurrency: one Node process owns the data. `mutate` runs its callback
// synchronously, so no other request or job can interleave with it:
// check-then-write inside one mutate is atomic.

const FILE = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');

let cache: LedgerData | null = null;

export type Backend = 'json' | 'postgres';
export const backend: Backend = databaseUrl() ? 'postgres' : 'json';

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
	apply: typeof import('./db/ledger').applyChanges;
}

let pgState: PgState | null = null;
let initPromise: Promise<void> | null = null;

/** Advisory lock key held by the one web process that owns the ledger ("LEDGER" in ASCII). */
export const WRITER_LOCK = 0x4c4544474552;

/** Startup steps, for logs and the readiness endpoint. */
export type StartupStep = 'idle' | 'connecting' | 'locking' | 'migrating' | 'verifying' | 'loading' | 'ready' | 'failed';
let step: StartupStep = 'idle';
export const startupStep = () => step;

const log = (msg: string) => console.log(`[startup] ${msg}`);

/**
 * Load the ledger before serving. With PostgreSQL this is the start-up
 * sequence: wait for the database (bounded exponential backoff), take the
 * writer lock (waiting for a container that is still shutting down), apply
 * pending schema migrations (MIGRATE_ON_START, default on; Kysely holds its
 * own migration lock), verify the schema, bring stored data up to this
 * build's data version, check the encryption key and read everything into
 * memory. With the JSON file (development only) it just loads it.
 */
export function initStore(opts: { db?: Db; exitOnWriteFailure?: boolean; migrate?: boolean; checkKey?: boolean } = {}): Promise<void> {
	initPromise ??= (async () => {
		if (backend === 'json' && !opts.db) {
			if (isProduction()) throw new Error('No database configured. Production never uses the JSON file store (see DEPLOYMENT.md).');
			db();
			step = 'ready';
			return;
		}
		try {
			await startPostgres(opts);
			step = 'ready';
		} catch (e) {
			step = 'failed';
			throw e;
		}
	})();
	return initPromise;
}

async function startPostgres(opts: { db?: Db; exitOnWriteFailure?: boolean; migrate?: boolean; checkKey?: boolean }) {
	const { connect, waitForDb, pendingMigrations, migrateSchema, verifySchema } = await import('./db/connect');
	const ledger = await import('./db/ledger');
	const { upgradeStoredData, writeFresh } = await import('./db/import');
	const url = databaseUrl();
	step = 'connecting';
	const conn = opts.db ?? connect(url!, { applicationName: 'campaign-ledger-web', max: Number(process.env.DATABASE_POOL_MAX) || 10 });
	await waitForDb(conn, { attempts: Number(process.env.DATABASE_CONNECT_RETRIES) || 30 });
	if (!opts.db) {
		step = 'locking';
		await holdWriterLock(url!);
	}
	const migrate = opts.migrate ?? (!opts.db && (!process.env.MIGRATE_ON_START?.trim() || truthy(process.env.MIGRATE_ON_START)));
	if (migrate) {
		step = 'migrating';
		const applied = await migrateSchema(conn);
		log(applied.length ? `applied schema migrations: ${applied.join(', ')}` : 'schema is up to date');
	}
	step = 'verifying';
	const pending = await pendingMigrations(conn);
	if (pending.length) throw new Error(`Database schema is not up to date (pending: ${pending.join(', ')}). Run the migrate command, or leave MIGRATE_ON_START on.`);
	await verifySchema(conn);
	step = 'loading';
	const from = await upgradeStoredData(conn);
	if (from !== null) log(`upgraded stored data from version ${from} to ${CURRENT_VERSION}`);
	let loaded = await ledger.loadLedger(conn);
	if (!loaded) {
		// An empty database is a new installation: start blank (or the demo in demonstration mode).
		const { data: fresh, demo } = createInitial();
		await writeFresh(conn, fresh);
		log(demo ? `demonstration mode: wrote the ${demo} demo campaign to an empty database` : 'new installation: started an empty campaign');
		loaded = (await ledger.loadLedger(conn))!;
	}
	if (opts.checkKey ?? !opts.db) await checkEncryptionKey(conn, ledger);
	cache = loaded.data;
	gen++;
	pgState = { db: conn, snapshot: loaded.snapshot, tail: Promise.resolve(), failed: null, apply: ledger.applyChanges };
	exitOnFailure = opts.exitOnWriteFailure ?? !opts.db;
	if (!opts.db) process.once('sveltekit:shutdown', () => void closeStore());
}

/**
 * The first start stores a value sealed with the encryption key; later
 * starts refuse to run with a key that can't open it. Two-factor secrets
 * sealed with the old key would otherwise stop working without warning.
 */
async function checkEncryptionKey(conn: Db, ledger: typeof import('./db/ledger')) {
	const { keyCheckValue, keyMatches } = await import('./auth/secret-box');

	// stored as an object: a bare JSON string would come back already parsed
	const { keyAvailable, keySource } = await import('./auth/secret-box');
	const stored = await ledger.getMeta<{ sealed: string }>(conn, 'encryption_key_check');
	// Never make a new key for a database that already has one: that would
	// silently break every authenticator app. Stop and say what is missing.
	if (stored !== null && !keyAvailable())
		throw new Error('The encryption key is missing (ENCRYPTION_KEY is not set and the key file is gone). Restore the key file into the data volume, or set ENCRYPTION_KEY to the original key (see DEPLOYMENT.md, "Encryption key").');
	const existed = keyAvailable();
	const source = keySource();
	if (!existed) log(`made a new encryption key in ${source} (keep it: backups include it)`);
	if (stored === null) {
		await ledger.setMeta(conn, 'encryption_key_check', { sealed: keyCheckValue() });
		log('recorded a check value for the encryption key');
	} else if (!keyMatches(stored.sealed)) {
		throw new Error('ENCRYPTION_KEY does not match the key this database was set up with. Use the original key (see DEPLOYMENT.md, "Encryption key").');
	}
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

/**
 * A dedicated connection holding a session-level advisory lock for the life
 * of the process. While another process holds it (an old container still
 * shutting down during an update) keep trying for WRITER_LOCK_WAIT_SECONDS
 * (default 90) before giving up.
 */
async function holdWriterLock(url: string) {
	const pg = (await import('pg')).default;
	const waitMs = (Number(process.env.WRITER_LOCK_WAIT_SECONDS) || 90) * 1000;
	const until = Date.now() + waitMs;
	for (let attempt = 1; ; attempt++) {
		const client = new pg.Client({ connectionString: url, application_name: 'campaign-ledger-writer-lock' });
		await client.connect();
		const r = await client.query('select pg_try_advisory_lock($1) as ok', [WRITER_LOCK]);
		if (r.rows[0].ok) {
			// Losing this connection means another process could take over: stop.
			client.on('error', (e) => !closing && fail(new Error(`writer lock connection lost: ${e.message}`)));
			client.on('end', () => !closing && pgState && !pgState.failed && fail(new Error('writer lock connection closed')));
			lockClient = client;
			return;
		}
		await client.end();
		if (Date.now() >= until) throw new Error('Another Campaign Ledger web process already owns this database. Run one web container per database.');
		if (attempt === 1) log('another Campaign Ledger process holds the database; waiting for it to stop');
		await new Promise((r) => setTimeout(r, 3000));
	}
}

/**
 * Errors worth retrying: the connection dropped or the server is restarting
 * (SQLSTATE classes 08 and 57P, or a network error with no SQLSTATE).
 * Constraint violations and other data errors are not retried.
 */
export function isTransient(e: unknown): boolean {
	const code = (e as { code?: unknown })?.code;
	if (typeof code !== 'string') return true;
	if (/^[0-9A-Z]{5}$/.test(code)) return code.startsWith('08') || code.startsWith('57P') || code === '53300';
	return true; // ECONNREFUSED, ECONNRESET, ETIMEDOUT, ...
}

/** Delays between attempts when a save meets a transient error (about 30 s in all). */
export const SAVE_RETRY_MS = [500, 1000, 2000, 4000, 8000, 15000];

function fail(e: Error) {
	if (!pgState || pgState.failed) return;
	pgState.failed = e;
	console.error('[ledger] could not save to PostgreSQL; stopping so a restart reloads committed data:', e.message);
	if (exitOnFailure) setTimeout(() => process.exit(1), 250).unref();
}

function queueWrite(data: LedgerData, touched: Touched | null, label: string) {
	const s = pgState!;
	if (s.failed) throw new Error('The ledger is not accepting changes (an earlier save failed).');
	const changes = changeSet(data, s.snapshot, touched, label);
	if (!changes.count) return;
	s.snapshot = changes.next;
	s.tail = s.tail.then(async () => {
		if (s.failed) return;
		for (let attempt = 0; ; attempt++) {
			try {
				await s.db.transaction().execute((trx) => s.apply(trx, changes));
				if (attempt) console.log(`[ledger] saved after ${attempt} retr${attempt === 1 ? 'y' : 'ies'}`);
				return;
			} catch (e) {
				if (attempt < SAVE_RETRY_MS.length && isTransient(e)) {
					console.warn(`[ledger] save failed (${(e as Error).message}); retrying in ${SAVE_RETRY_MS[attempt]} ms`);
					await new Promise((r) => setTimeout(r, SAVE_RETRY_MS[attempt]));
					continue;
				}
				fail(e as Error);
				return;
			}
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
	if (!pgState) return { ok: false, backend: 'postgres', detail: step === 'failed' ? 'start-up failed' : 'starting' };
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

// ---------- what a change edited ----------
// Saving compares the ledger with what was last written. Comparing every
// row costs time proportional to the whole ledger (about a second at 10,000
// pages), so frequent changes declare what they edit instead: mutate(fn,
// { tracked: 'name' }), and inside it changed(field, object) for each object
// edited or added (or changed(field) for a whole collection). Removed and
// reordered rows are found without being declared. Shared helpers that run
// inside a mutate (audit, recordRevision, session and throttle helpers) call
// changed() themselves; outside a tracked change it does nothing.
//
// A change without `tracked` compares everything, as before (the fallback).
// LEDGER_VERIFY_WRITES=true, and every test run, also compute the full
// comparison for tracked changes and refuse a difference, so a declaration
// that misses an edit is caught instead of losing it.

let touching: Touched | null = null;

/** Inside a tracked mutate: this object of `field` was edited or added (no object: anything in it may have changed). */
export function changed(field: keyof LedgerData, obj?: object) {
	if (!touching) return;
	if (!obj) return void touching.set(field, 'all');
	const cur = touching.get(field);
	if (cur === 'all') return;
	if (cur) cur.add(obj);
	else touching.set(field, new Set([obj]));
}

const verifyWrites = () => verifyWritesSetting() || !!process.env.VITEST;
const statsOn = () => writeStatsSetting();

/** Writes so far by how their change set was made, for LEDGER_WRITE_STATS and tests. */
export const writeStats = { tracked: 0, full: 0, trackedMs: 0, fullMs: 0, byLabel: new Map<string, number>() };

function changeSet(data: LedgerData, prev: Snapshot, touched: Touched | null, label: string): ChangeSet {
	const t0 = performance.now();
	let changes = touched ? incremental(data, prev, touched) : fullDiff(data, prev);
	if (touched && verifyWrites()) {
		const reference = fullDiff(data, prev);
		const problem = sameChanges(changes, reference);
		if (problem) {
			const message = `[ledger] the change "${label}" did not declare everything it edited (${problem})`;
			if (process.env.VITEST) throw new Error(message);
			console.error(`${message}; saved with the full comparison`);
			changes = reference;
		}
	}
	const ms = performance.now() - t0;
	if (touched) (writeStats.tracked++, (writeStats.trackedMs += ms));
	else {
		writeStats.full++;
		writeStats.fullMs += ms;
		writeStats.byLabel.set(label, (writeStats.byLabel.get(label) ?? 0) + 1);
	}
	if (statsOn()) console.log(`[ledger] ${touched ? 'tracked' : 'full'} change ${label}: ${changes.count} rows, compared in ${ms.toFixed(1)} ms`);
	return changes;
}

/** Where an untracked mutate was called from, for the fallback statistics. */
function callerLabel(): string {
	if (!statsOn() && !verifyWrites()) return 'untracked';
	const line = new Error().stack?.split('\n')[3] ?? '';
	return line.trim().replace(/^at /, '').replace(/\(?(?:file:\/\/)?[^()]*\/(src|build)\//, '($1/').slice(0, 120) || 'untracked';
}

/** Apply a change and persist it. Synchronous on purpose: see the note above. */
export function mutate<T>(fn: (data: LedgerData) => T, opts: { tracked?: string } = {}): T {
	const data = db();
	if (pgState?.failed) throw new Error('The ledger is not accepting changes (an earlier save failed).');
	const outer = touching;
	const touched: Touched | null = opts.tracked ? new Map() : null;
	// without a database, tests still check the declaration against a full comparison
	const shadow = touched && !pgState && verifyWrites() ? fullDiff(data).next : null;
	touching = touched;
	let result: T;
	try {
		result = fn(data);
	} finally {
		touching = outer;
	}
	gen++;
	const label = opts.tracked ?? callerLabel();
	if (pgState) queueWrite(data, touched, label);
	else {
		if (shadow) changeSet(data, shadow, touched, label);
		if (persist) write(data);
	}
	// a change nested in a tracked one is saved on its own; nothing to merge
	return result;
}

/** Directory for uploaded files (UPLOAD_DIR; by default next to the JSON data file). */
export function uploadsDir(): string {
	return uploadDirSetting() ?? path.join(path.dirname(FILE), 'uploads');
}

/** Tests only: forget the cached data so the next db() reads the file again (simulates a restart). */
export function __reload() {
	gen++;
	cache = null;
	persist = true;
	pgState = null;
	initPromise = null;
	step = 'idle';
}

/** Tests only: swap in an in-memory dataset (and stop writing to disk). */
export function __setData(data: LedgerData | null) {
	gen++;
	cache = data;
	persist = data === null;
}
