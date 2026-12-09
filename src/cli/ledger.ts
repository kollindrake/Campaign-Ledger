import fs from 'node:fs';
import path from 'node:path';
import { connect, migrateSchema, pendingMigrations, redact, waitForDb, type Db } from '#lib/server/db/connect';
import { importLedger, prepare, upgradeStoredData, type ImportReport } from '#lib/server/db/import';
import { getMeta, loadLedger, renumberHistory, tableCounts, DATA_VERSION_KEY } from '#lib/server/db/ledger';
import { CURRENT_VERSION } from '#lib/server/migrations';
import { WRITER_LOCK } from '#lib/server/store';
import { keepOneCampaign } from '#lib/server/instance';
import { sql } from 'kysely';
import { databaseUrl } from '#lib/server/env';

// Operations command line, bundled to build-cli/ledger.js (npm run build).
//
//   node build-cli/ledger.js migrate                  schema + data migrations (the web app also runs them on start)
//   node build-cli/ledger.js status                   schema, data version and row counts
//   node build-cli/ledger.js import-json FILE [--dry-run]
//   node build-cli/ledger.js export-json FILE         database -> JSON data file (rollback path)
//   node build-cli/ledger.js renumber-history         before rolling back to a build without stable history positions:
//                                                     audit log and page history positions back to 0, 1, 2…
//   node build-cli/ledger.js split-campaign FILE SLUG OUT
//                                                     JSON data file -> one campaign's own JSON data file
//                                                     (no database needed; import OUT into that campaign's stack)
//
// DATABASE_URL (or POSTGRES_HOST and friends) selects the database. Nothing here prints it.

const USAGE = `Usage: ledger <migrate|status|import-json FILE [--dry-run]|export-json FILE|renumber-history|split-campaign FILE SLUG OUT>`;

function database(): Db {
	const url = databaseUrl();
	if (!url) throw new Error('No database configured: set DATABASE_URL, or POSTGRES_HOST with POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB.');
	return connect(url, { max: 2, applicationName: 'campaign-ledger-cli' });
}

/** Hold the web process's writer lock for the duration, so the data can't change underneath. */
async function withWriterLock<T>(db: Db, fn: () => Promise<T>): Promise<T> {
	return db.connection().execute(async (conn) => {
		const r = await sql<{ ok: boolean }>`select pg_try_advisory_lock(${WRITER_LOCK}) as ok`.execute(conn);
		if (!r.rows[0].ok) throw new Error('A Campaign Ledger web process is running against this database. Stop the app first (in a codespace: bash scripts/codespace.sh stop; its ledger command starts only the database).');
		try {
			return await fn();
		} finally {
			await sql`select pg_advisory_unlock(${WRITER_LOCK})`.execute(conn);
		}
	});
}

function printReport(r: ImportReport) {
	console.log(`Source data version: ${r.sourceVersion ?? 'unknown'} -> ${r.dataVersion}`);
	console.log(`Source SHA-256:      ${r.sha256}`);
	console.log('Rows:');
	for (const [t, n] of Object.entries(r.counts)) console.log(`  ${t.padEnd(20)} ${String(n).padStart(6)}${r.verified ? `  (in database: ${r.verified.counts[t]})` : ''}`);
	if (r.issues.length) {
		console.log(`Problems (${r.issues.length}):`);
		for (const i of r.issues.slice(0, 200)) console.log(`  ${i.table} ${i.id}: ${i.problem}`);
		if (r.issues.length > 200) console.log(`  … and ${r.issues.length - 200} more`);
	}
	if (r.verified?.mismatches.length) for (const m of r.verified.mismatches) console.log(`  mismatch: ${m}`);
	if (r.replacedBlank) console.log('Replaced the empty starter campaign the app created on its first start.');
	console.log(r.ok ? (r.dryRun ? 'Dry run OK: nothing was written.' : 'Import OK: every row read back identically.') : `Import FAILED: ${r.error}`);
}

async function main(argv: string[]) {
	const [cmd, ...rest] = argv;
	const flags = new Set(rest.filter((a) => a.startsWith('--')));
	const args = rest.filter((a) => !a.startsWith('--'));
	if (!cmd || cmd === 'help' || cmd === '--help') {
		console.log(USAGE);
		return 0;
	}
	if (cmd === 'split-campaign') {
		// One deployment is one campaign. A ledger from before that may hold
		// several: write one of them, with its world and accounts, to its own
		// file for its own stack. The source file is only read.
		const [file, slug, out] = args;
		if (!file || !slug || !out) throw new Error(USAGE);
		if (fs.existsSync(out)) throw new Error(`${out} exists; choose a new file name.`);
		const prepared = prepare(fs.readFileSync(file, 'utf8'));
		if (!prepared.data) throw new Error(prepared.error ?? 'Could not read the data file.');
		const one = keepOneCampaign(prepared.data, slug);
		if (!one) throw new Error(`No campaign “${slug}” in ${file}. It has: ${prepared.data.campaigns.map((c) => c.slug).join(', ')}.`);
		fs.writeFileSync(out, JSON.stringify(one, null, '\t'), { flag: 'wx', mode: 0o600 });
		console.log(`Wrote ${one.campaigns[0].name}: ${one.entries.length} entries, ${one.directories.length} directories, ${one.users.length} accounts, to ${out}`);
		return 0;
	}
	const db = database();
	try {
		await waitForDb(db);
		switch (cmd) {
			case 'migrate': {
				// Nothing to do: succeed without the lock, so a plain restart
				// works while the web app is still up.
				if (!(await pendingMigrations(db)).length) {
					const version = await getMeta<number>(db, DATA_VERSION_KEY);
					if (version === null || version === CURRENT_VERSION) {
						console.log(`Schema is up to date. Data version: ${version ?? 'no ledger yet'}.`);
						return 0;
					}
				}
				return await withWriterLock(db, async () => {
					const applied = await migrateSchema(db);
					console.log(applied.length ? `Applied schema migrations: ${applied.join(', ')}` : 'Schema is up to date.');
					const from = await upgradeStoredData(db);
					console.log(from === null ? `Data version: ${(await getMeta(db, DATA_VERSION_KEY)) ?? 'no ledger yet'}` : `Upgraded stored data from version ${from} to ${CURRENT_VERSION}.`);
					return 0;
				});
			}
			case 'status': {
				const pending = await pendingMigrations(db);
				console.log(`Schema: ${pending.length ? `PENDING ${pending.join(', ')}` : 'up to date'}`);
				if (pending.length) return 1;
				console.log(`Data version: ${(await getMeta(db, DATA_VERSION_KEY)) ?? 'no ledger yet'} (this build: ${CURRENT_VERSION})`);
				const imported = await getMeta(db, 'imported_from');
				if (imported) console.log(`Imported from: ${JSON.stringify(imported)}`);
				for (const [t, n] of Object.entries(await tableCounts(db))) console.log(`  ${t.padEnd(20)} ${n}`);
				return 0;
			}
			case 'import-json': {
				const file = args[0];
				if (!file) throw new Error(USAGE);
				const text = fs.readFileSync(file, 'utf8');
				const dryRun = flags.has('--dry-run');
				if ((await pendingMigrations(db)).length) throw new Error('Run "migrate" before importing.');
				if (!dryRun) {
					// Keep an untouched copy before anything else; the source is never modified.
					// (best effort: the source may sit on a read-only mount, and is only ever read)
					const dir = process.env.LEDGER_BACKUP_DIR ?? path.dirname(path.resolve(file));
					const copy = path.join(dir, `${path.basename(file)}.pre-postgres-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`);
					try {
						fs.mkdirSync(dir, { recursive: true });
						fs.writeFileSync(copy, text, { flag: 'wx', mode: 0o600 });
						console.log(`Backed up the source to ${copy}`);
					} catch (e) {
						console.log(`Could not write a backup copy to ${dir} (${(e as NodeJS.ErrnoException).code}); the source file is left untouched.`);
					}
				}
				const report = await withWriterLock(db, () => importLedger(db, text, { dryRun, source: path.basename(file) }));
				printReport(report);
				return report.ok ? 0 : 1;
			}
			case 'export-json': {
				const file = args[0];
				if (!file) throw new Error(USAGE);
				if (fs.existsSync(file)) throw new Error(`${file} exists; choose a new file name.`);
				const loaded = await loadLedger(db);
				if (!loaded) throw new Error('The database holds no ledger.');
				fs.writeFileSync(file, JSON.stringify(loaded.data, null, '\t'), { flag: 'wx', mode: 0o600 });
				console.log(`Wrote data version ${loaded.data.version} to ${file}`);
				return 0;
			}
			case 'renumber-history': {
				const n = await withWriterLock(db, () => db.transaction().execute((trx) => renumberHistory(trx)));
				for (const [t, c] of Object.entries(n)) console.log(`  ${t.padEnd(20)} ${c} rows renumbered`);
				console.log('History positions are 0, 1, 2… again; the order is unchanged. An older build can now run on this database.');
				return 0;
			}
			default:
				console.error(USAGE);
				return 2;
		}
	} finally {
		await db.destroy();
	}
}

main(process.argv.slice(2)).then(
	(code) => process.exit(code),
	(e) => {
		console.error(`Error: ${redact((e as Error).message)}`);
		process.exit(1);
	}
);
