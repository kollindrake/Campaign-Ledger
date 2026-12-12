// Structured data (JSON, YAML, Markdown front matter) for the Data Import
// tool. Records become rows of text: nested objects are flattened to dotted
// paths ("stats.hp"), so a nested property can be mapped like any column;
// lists of plain values are joined with ", " and lists of objects are kept as
// JSON text.

export const FLATTEN_DEPTH = 6;

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const isObj = (v: unknown): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v);

function scalar(v: Json): string {
	if (v === null || v === undefined) return '';
	if (typeof v === 'string') return v;
	if (typeof v === 'number' || typeof v === 'boolean') return String(v);
	if (v instanceof Date) return (v as Date).toISOString().slice(0, 10);
	return JSON.stringify(v);
}

/** One record as path -> text. */
export function flatten(obj: Record<string, Json>, prefix = '', out: Record<string, string> = {}, depth = 0): Record<string, string> {
	for (const [k, v] of Object.entries(obj)) {
		const key = prefix ? `${prefix}.${k}` : k;
		if (isObj(v) && depth < FLATTEN_DEPTH && !(v instanceof Date)) flatten(v, key, out, depth + 1);
		else if (Array.isArray(v)) out[key] = v.every((x) => !isObj(x) && !Array.isArray(x)) ? v.map((x) => scalar(x)).filter((x) => x !== '').join(', ') : JSON.stringify(v);
		else out[key] = scalar(v);
	}
	return out;
}

/** Every list of records in a document, by path ('' = the document itself), largest first. */
export function recordLists(doc: Json, path = '', out: { path: string; count: number }[] = [], depth = 0): { path: string; count: number }[] {
	if (Array.isArray(doc)) {
		if (doc.some(isObj)) out.push({ path, count: doc.length });
	} else if (isObj(doc) && depth < 4) {
		const values = Object.values(doc);
		// a map of id -> record ({"a1": {...}, "a2": {...}})
		if (values.length > 1 && values.every(isObj)) out.push({ path: path ? `${path}.*` : '*', count: values.length });
		for (const [k, v] of Object.entries(doc)) if (Array.isArray(v) || isObj(v)) recordLists(v, path ? `${path}.${k}` : k, out, depth + 1);
	}
	return out.sort((a, b) => b.count - a.count);
}

function at(doc: Json, path: string): Json {
	if (!path) return doc;
	let cur: Json = doc;
	for (const part of path.split('.')) {
		if (part === '*') return cur;
		cur = isObj(cur) ? cur[part] : null;
	}
	return cur;
}

export interface RecordTable {
	columns: string[];
	rows: string[][];
	/** the record lists found, to choose another */
	lists: { path: string; count: number }[];
	path: string;
	warnings: string[];
}

/** The rows of one list in a parsed document (JSON or YAML). */
export function tableFromDocument(doc: Json, path?: string): RecordTable {
	const warnings: string[] = [];
	const lists = recordLists(doc);
	let chosen = path ?? lists[0]?.path ?? '';
	let records: Record<string, Json>[];
	const target = at(doc, chosen.replace(/\.?\*$/, ''));
	if (chosen.endsWith('*') && isObj(target)) {
		records = Object.entries(target).map(([k, v]) => ({ _key: k, ...(isObj(v) ? v : { value: v }) }));
	} else if (Array.isArray(target)) {
		records = target.map((v) => (isObj(v) ? v : { value: v as Json }));
		const skipped = target.filter((v) => !isObj(v)).length;
		if (skipped) warnings.push(`${skipped} item${skipped === 1 ? ' is' : 's are'} not an object; read as a single "value" column.`);
	} else if (isObj(doc)) {
		chosen = '';
		records = [doc];
		warnings.push('No list of records was found; the document is read as one record.');
	} else {
		records = [];
		warnings.push('The file holds no records.');
	}
	return { ...rowsFromRecords(records.map((r) => flatten(r))), lists, path: chosen, warnings };
}

/** Flattened records to columns (in first-seen order) and rows. */
export function rowsFromRecords(records: Record<string, string>[]): { columns: string[]; rows: string[][] } {
	const columns: string[] = [];
	const index = new Map<string, number>();
	for (const r of records)
		for (const k of Object.keys(r))
			if (!index.has(k)) {
				index.set(k, columns.length);
				columns.push(k);
			}
	const rows = records.map((r) => {
		const row = new Array<string>(columns.length).fill('');
		for (const [k, v] of Object.entries(r)) row[index.get(k)!] = v;
		return row;
	});
	return { columns, rows };
}
