import fs from 'node:fs';
import path from 'node:path';
import type { LedgerData } from '#lib/types';
import { createSeed, SEED_VERSION } from './seed';

// Persistent local demo store. The engineering brief targets PostgreSQL; until
// that exists, the whole ledger lives in one JSON file on the server
// (data/ledger.json by default). It is created from the seed on first run and
// rewritten whenever a bookmark or campaign setting changes. Delete the file,
// or run `npm run reset-demo`, to start over.

const FILE = process.env.LEDGER_DATA ?? path.resolve('data/ledger.json');

let cache: LedgerData | null = null;

function load(): LedgerData {
	try {
		const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8')) as LedgerData;
		if (parsed.version === SEED_VERSION) return upgrade(parsed);
	} catch {
		// missing or unreadable: fall through to a fresh seed
	}
	const fresh = createSeed();
	write(fresh);
	return fresh;
}

/** Add collections introduced after a store was first written, without re-seeding it. */
function upgrade(data: LedgerData): LedgerData {
	let changed = false;
	if (!Array.isArray(data.maps)) {
		data.maps = createSeed().maps;
		changed = true;
	}
	if (!Array.isArray(data.customTiles)) {
		data.customTiles = [];
		changed = true;
	}
	if (!Array.isArray(data.tileGroups)) {
		data.tileGroups = [];
		changed = true;
	}
	if (changed) write(data);
	return data;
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

/** Apply a change and persist it. */
export function mutate(fn: (data: LedgerData) => void) {
	const data = db();
	fn(data);
	write(data);
}

/** Tests only: swap in an in-memory dataset. */
export function __setData(data: LedgerData | null) {
	cache = data;
}
