import { createHash } from 'node:crypto';
import type { LedgerData } from '#lib/types';
import { CURRENT_VERSION, migrate } from '../migrations';
import type { Db } from './connect';
import { applyChanges, clearLedger, diff, expectedCounts, isEmpty, loadLedger, setDataVersion, setMeta, tableCounts } from './ledger';
import { validateLedger, type Issue } from './validate';

// JSON file -> PostgreSQL import. Never touches the source file: the caller
// (the CLI) makes a backup copy first, and this module only reads text.
//
// Steps: parse, bring the data to CURRENT_VERSION in memory (the same data
// migrations the file store runs), validate, then, unless dry run, write
// everything in one transaction into an empty database and read it back to
// verify row counts and that every object round-trips unchanged.

export interface ImportReport {
	ok: boolean;
	dryRun: boolean;
	sourceVersion: number | null;
	dataVersion: number;
	sha256: string;
	counts: Record<string, number>;
	issues: Issue[];
	/** filled after a real import */
	verified: { counts: Record<string, number>; mismatches: string[] } | null;
	error: string | null;
	/** the database held only the app's untouched blank ledger, which the import replaced */
	replacedBlank?: boolean;
}

/** The blank ledger a first start writes, before anyone set up an account or added anything. */
export function isUntouchedBlank(d: LedgerData): boolean {
	const none = (v: unknown[] | undefined) => !v || v.length === 0;
	return none(d.users) && none(d.credentials) && none(d.entries) && none(d.directories) && none(d.maps) && none(d.templates) && none(d.relations) && d.campaigns.length <= 1;
}

async function getImported(db: Db) {
	const { getMeta } = await import('./ledger');
	return getMeta(db, 'imported_from');
}

export function sha256(text: string) {
	return createHash('sha256').update(text).digest('hex');
}

export function prepare(text: string): { data: LedgerData | null; sourceVersion: number | null; error: string | null } {
	let raw: { version?: unknown };
	try {
		raw = JSON.parse(text);
	} catch (e) {
		return { data: null, sourceVersion: null, error: `Not valid JSON: ${(e as Error).message}` };
	}
	const v = typeof raw?.version === 'number' ? raw.version : null;
	if (v === null) return { data: null, sourceVersion: null, error: 'No "version" field: this is not a Campaign Ledger data file.' };
	if (v === CURRENT_VERSION) return { data: raw as LedgerData, sourceVersion: v, error: null };
	try {
		const r = migrate(structuredClone(raw) as never);
		if (!r) return { data: null, sourceVersion: v, error: `Version ${v} predates data migrations (demo data only); nothing to import.` };
		return { data: r.data, sourceVersion: v, error: null };
	} catch (e) {
		return { data: null, sourceVersion: v, error: (e as Error).message };
	}
}

/** Compare two ledgers object by object (key order inside objects ignored). */
export function compareLedgers(a: LedgerData, b: LedgerData): string[] {
	const out: string[] = [];
	const canon = (v: unknown): unknown =>
		Array.isArray(v)
			? v.map(canon)
			: v && typeof v === 'object'
				? Object.fromEntries(
						Object.keys(v)
							.sort()
							.filter((k) => (v as Record<string, unknown>)[k] !== undefined)
							.map((k) => [k, canon((v as Record<string, unknown>)[k])])
					)
				: v;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	for (const k of keys) {
		const x = (a as unknown as Record<string, unknown>)[k];
		const y = (b as unknown as Record<string, unknown>)[k];
		if (Array.isArray(x) && Array.isArray(y)) {
			if (x.length !== y.length) out.push(`${k}: ${x.length} vs ${y.length} rows`);
			else x.forEach((row, i) => JSON.stringify(canon(row)) !== JSON.stringify(canon(y[i])) && out.push(`${k}[${i}] differs`));
		} else if (JSON.stringify(canon(x)) !== JSON.stringify(canon(y))) out.push(`${k} differs`);
	}
	return out;
}

export async function importLedger(db: Db, text: string, { dryRun = false, source = 'json' } = {}): Promise<ImportReport> {
	const p = prepare(text);
	const report: ImportReport = {
		ok: false,
		dryRun,
		sourceVersion: p.sourceVersion,
		dataVersion: CURRENT_VERSION,
		sha256: sha256(text),
		counts: {},
		issues: [],
		verified: null,
		error: p.error
	};
	if (!p.data) return report;
	report.counts = expectedCounts(p.data);
	report.issues = validateLedger(p.data);
	if (report.issues.length) {
		report.error = `${report.issues.length} problem(s) must be fixed in the source before import.`;
		return report;
	}
	// An empty database, or the untouched blank ledger the app writes on its
	// first start (no accounts, pages, folders or maps yet): that one is
	// replaced in the same transaction. Anything else is refused, so an
	// import can never run twice or overwrite real data.
	let replaceBlank = false;
	if (!(await isEmpty(db))) {
		const existing = await loadLedger(db);
		if (!existing || !isUntouchedBlank(existing.data)) {
			report.error = (await getImported(db))
				? 'This database already holds an imported ledger. Import only into a new database (restore a backup to replace data).'
				: 'The database already holds a ledger with accounts or content. Import only into a new database (restore a backup to replace data).';
			return report;
		}
		replaceBlank = true;
	}
	if (dryRun) {
		report.ok = true;
		return report;
	}
	const data = p.data;
	report.replacedBlank = replaceBlank;
	await db.transaction().execute(async (trx) => {
		if (replaceBlank) await clearLedger(trx);
		await applyChanges(trx, diff(data));
		await setDataVersion(trx, CURRENT_VERSION);
		await setMeta(trx, 'imported_from', { source, sha256: report.sha256, sourceVersion: p.sourceVersion, at: new Date().toISOString() });
	});
	const back = await loadLedger(db);
	const counts = await tableCounts(db);
	const mismatches = back ? compareLedgers(data, back.data) : ['nothing could be read back'];
	for (const [t, n] of Object.entries(report.counts)) if (counts[t] !== n) mismatches.push(`${t}: expected ${n} rows, found ${counts[t]}`);
	report.verified = { counts, mismatches };
	report.ok = mismatches.length === 0;
	if (!report.ok) report.error = 'Imported data did not read back identically; see mismatches.';
	return report;
}

/** Write a brand-new ledger (demo seed) into an empty database. */
export async function writeFresh(db: Db, data: LedgerData): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await applyChanges(trx, diff(data));
		await setDataVersion(trx, data.version);
	});
}

/**
 * Bring a stored ledger up to CURRENT_VERSION (a newer app on older data).
 * Runs the data migrations in memory and writes the result in one
 * transaction. Returns the version it started from, or null if nothing ran.
 */
export async function upgradeStoredData(db: Db): Promise<number | null> {
	const loaded = await loadLedger(db);
	if (!loaded || loaded.data.version === CURRENT_VERSION) return null;
	const from = loaded.data.version;
	const r = migrate(structuredClone(loaded.data) as never); // throws for a newer version
	if (!r) throw new Error(`Stored data version ${from} cannot be migrated.`);
	await db.transaction().execute(async (trx) => {
		await applyChanges(trx, diff(r.data, loaded.snapshot));
		await setDataVersion(trx, CURRENT_VERSION);
	});
	return from;
}
