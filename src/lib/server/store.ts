import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData } from '#lib/types';
import { CURRENT_VERSION, migrate } from './migrations';
import { createSeed } from './seed';

// Persistent local store. The engineering brief targets PostgreSQL; until
// that exists, the whole ledger lives in one JSON file on the server
// (data/ledger.json by default). It is created from the seed on first run and
// rewritten after every change.
//
// Older files are migrated in place (see ./migrations), after a copy is saved
// next to them as ledger.json.v<N>.bak. A file from a newer build is never
// overwritten.
//
// Concurrency: one Node process owns the file. `mutate` runs its callback and
// writes synchronously, so no other request or job can interleave with it:
// check-then-write inside one mutate is atomic (claims, link switches,
// snapshot replacement all rely on this).

const FILE = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');

let cache: LedgerData | null = null;

function load(): LedgerData {
	let text: string | null = null;
	try {
		text = fs.readFileSync(FILE, 'utf8');
	} catch {
		// missing: fall through to a fresh seed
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
			// it silently. Keep a copy, then start from the current seed.
			const backup = `${FILE}.v${parsed.version ?? 'unknown'}.bak`;
			fs.copyFileSync(FILE, backup);
			console.warn(`[ledger] ${FILE} predates migrations; kept a copy at ${backup} and started fresh demo data`);
		}
	}
	const fresh = createSeed();
	write(fresh);
	return fresh;
}

function write(data: LedgerData) {
	fs.mkdirSync(path.dirname(FILE), { recursive: true });
	const tmp = `${FILE}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(data, null, '\t'));
	fs.renameSync(tmp, FILE);
}

export function db(): LedgerData {
	if (!cache) cache = load();
	return cache;
}

let persist = true;

/** Apply a change and persist it. Synchronous on purpose: see the note above. */
export function mutate<T>(fn: (data: LedgerData) => T): T {
	const data = db();
	const result = fn(data);
	if (persist) write(data);
	return result;
}

/** Directory for uploaded files (banner images), next to the data file. */
export function uploadsDir(): string {
	return process.env.LEDGER_UPLOADS ?? path.join(path.dirname(FILE), 'uploads');
}

/** Tests only: forget the cached data so the next db() reads the file again (simulates a restart). */
export function __reload() {
	cache = null;
	persist = true;
}

/** Tests only: swap in an in-memory dataset (and stop writing to disk). */
export function __setData(data: LedgerData | null) {
	cache = data;
	persist = data === null;
}
