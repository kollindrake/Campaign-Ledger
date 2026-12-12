import { pick, type Env } from '../env';

// Data import limits, configurable per deployment (see .env.example):
//   IMPORT_MAX_FILE_MB     largest file the wizard reads             (default 50, 1-1024)
//   IMPORT_MAX_RECORDS     records in one import                     (default 50000, 100-500000)
//   IMPORT_ZIP_MAX_MB      a ZIP archive's total uncompressed size   (default 200, 1-4096)
//   IMPORT_ZIP_MAX_FILES   files in a ZIP archive                    (default 2000, 1-100000)
//   IMPORT_ZIP_MAX_RATIO   how many times one file may expand        (default 200, 10-10000)
// Files are read in the browser; the server enforces the record limit and
// re-checks every record before committing.

function num(env: Env, name: string, def: number, min: number, max: number) {
	const v = pick(env, name);
	const n = v === undefined ? NaN : Number(v);
	return Number.isFinite(n) && n >= min && n <= max ? Math.floor(n) : def;
}

export function importLimitSettings(env: Env = process.env) {
	return {
		maxFileBytes: num(env, 'IMPORT_MAX_FILE_MB', 50, 1, 1024) * 1024 * 1024,
		maxRecords: num(env, 'IMPORT_MAX_RECORDS', 50_000, 100, 500_000),
		zipMaxBytes: num(env, 'IMPORT_ZIP_MAX_MB', 200, 1, 4096) * 1024 * 1024,
		zipMaxEntries: num(env, 'IMPORT_ZIP_MAX_FILES', 2000, 1, 100_000),
		zipMaxRatio: num(env, 'IMPORT_ZIP_MAX_RATIO', 200, 10, 10_000)
	};
}
