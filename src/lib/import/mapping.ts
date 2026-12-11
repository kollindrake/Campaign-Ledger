import type { ImportField } from './schema';
import { normKey, similarity } from './values';

// Field mapping: which imported column fills which Campaign Ledger field.
// A column goes to one field, is ignored, or is split into several fields;
// several columns going to one field are combined with that field's joiner;
// a field left empty takes its default. Mappings are plain data so they can
// be saved as presets and reused on the next file with the same columns.

export interface ColumnRule {
	/** null = ignore the column */
	field: string | null;
	/** split the value on `separator`; part i goes to fields[i] (null = drop that part) */
	split?: { separator: string; fields: (string | null)[] };
}

export interface Mapping {
	columns: Record<string, ColumnRule>;
	/** how combined columns are joined, by field */
	joiners: Record<string, string>;
	/** value for a field when the mapped columns are empty (or nothing is mapped) */
	defaults: Record<string, string>;
}

export const emptyMapping = (): Mapping => ({ columns: {}, joiners: {}, defaults: {} });

/** The joiner a field uses when none was chosen. */
export function defaultJoiner(f: Pick<ImportField, 'type'>): string {
	if (f.type === 'markdown') return '\n\n';
	if (f.type === 'tags' || f.type === 'references') return ', ';
	if (f.type === 'directory') return ' / ';
	return ' ';
}

const lastSegment = (column: string) => column.split('.').pop() ?? column;

/** How well a column name fits a field: 0 (not at all) to 4 (its own name). */
export function matchScore(column: string, f: ImportField): number {
	const c = normKey(column);
	const tail = normKey(lastSegment(column));
	const names = [f.key.replace(/^prop:/, ''), f.label, ...f.aliases].map(normKey).filter(Boolean);
	if (names.includes(c)) return 4;
	if (tail !== c && names.includes(tail)) return 3;
	let best = 0;
	for (const n of names) {
		if (n.length >= 4 && (c.startsWith(n) || c.endsWith(n))) best = Math.max(best, 2);
		else if (n.length >= 5 && similarity(n, c) >= 0.8) best = Math.max(best, 1.5);
	}
	return best;
}

const COMBINABLE = new Set(['markdown', 'tags', 'references']);

/** Match columns to fields by name: exact names and aliases first, then close ones. Case is ignored. */
export function autoMap(columns: string[], fields: ImportField[]): Mapping {
	const candidates: { column: string; field: ImportField; score: number }[] = [];
	for (const column of columns)
		for (const f of fields) {
			const score = matchScore(column, f);
			if (score > 0) candidates.push({ column, field: f, score });
		}
	candidates.sort((a, b) => b.score - a.score || columns.indexOf(a.column) - columns.indexOf(b.column));
	const mapping = emptyMapping();
	const taken = new Set<string>();
	for (const c of candidates) {
		if (mapping.columns[c.column]) continue;
		if (taken.has(c.field.key) && !(COMBINABLE.has(c.field.type) && c.score >= 3)) continue;
		mapping.columns[c.column] = { field: c.field.key };
		taken.add(c.field.key);
	}
	for (const column of columns) mapping.columns[column] ??= { field: null };
	return mapping;
}

/** Fields that get a value from the mapping (a column, a split part or a default). */
export function mappedFields(m: Mapping): Set<string> {
	const out = new Set<string>();
	for (const r of Object.values(m.columns)) {
		if (r.split) for (const f of r.split.fields) f && out.add(f);
		else if (r.field) out.add(r.field);
	}
	for (const [k, v] of Object.entries(m.defaults)) if ((v ?? '').trim()) out.add(k);
	return out;
}

/** Required fields that nothing fills. */
export function unmappedRequired(m: Mapping, fields: ImportField[]): ImportField[] {
	const got = mappedFields(m);
	return fields.filter((f) => f.required && !got.has(f.key));
}

/** The values of one row, by field key. */
export function mapRow(columns: string[], row: string[], m: Mapping, fields: Map<string, ImportField>): Record<string, string> {
	const parts = new Map<string, string[]>();
	const add = (field: string, v: string) => {
		const t = v.trim() === '' ? '' : v;
		if (!t) return;
		const list = parts.get(field);
		if (list) list.push(t);
		else parts.set(field, [t]);
	};
	columns.forEach((c, i) => {
		const r = m.columns[c];
		if (!r) return;
		const v = row[i] ?? '';
		if (r.split) {
			const sep = r.split.separator || ',';
			const bits = v.split(sep).map((x) => x.trim());
			r.split.fields.forEach((f, j) => {
				if (!f) return;
				// the last field takes the rest
				const bit = j === r.split!.fields.length - 1 ? bits.slice(j).join(sep) : bits[j];
				add(f, bit ?? '');
			});
		} else if (r.field) add(r.field, v);
	});
	const out: Record<string, string> = {};
	for (const [k, list] of parts) {
		const f = fields.get(k);
		out[k] = list.join(m.joiners[k] ?? (f ? defaultJoiner(f) : ' '));
	}
	for (const [k, v] of Object.entries(m.defaults)) if (!out[k] && (v ?? '').trim()) out[k] = v;
	return out;
}

/** Share of a saved mapping's columns that this file has (to suggest presets). */
export function presetFit(m: Mapping, columns: string[]): number {
	const keys = Object.keys(m.columns).filter((k) => m.columns[k].field || m.columns[k].split);
	if (!keys.length) return 0;
	const have = new Set(columns.map(normKey));
	return keys.filter((k) => have.has(normKey(k))).length / keys.length;
}

/** A saved mapping laid onto this file's columns (names compared loosely); unknown columns are ignored. */
export function adaptMapping(saved: Mapping, columns: string[], fields: ImportField[]): Mapping {
	const byNorm = new Map(Object.entries(saved.columns).map(([k, v]) => [normKey(k), v]));
	const known = new Set(fields.map((f) => f.key));
	const keep = (f: string | null) => (f && known.has(f) ? f : null);
	const out = emptyMapping();
	for (const c of columns) {
		const r = byNorm.get(normKey(c));
		out.columns[c] = r ? (r.split ? { field: null, split: { separator: r.split.separator, fields: r.split.fields.map(keep) } } : { field: keep(r.field) }) : { field: null };
	}
	for (const [k, v] of Object.entries(saved.joiners)) if (known.has(k)) out.joiners[k] = v;
	for (const [k, v] of Object.entries(saved.defaults)) if (known.has(k)) out.defaults[k] = v;
	return out;
}

/** A mapping read from untrusted input (a request or a stored preset). */
export function readMapping(raw: unknown): Mapping | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const out = emptyMapping();
	const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
	const cols = r.columns && typeof r.columns === 'object' ? Object.entries(r.columns as Record<string, unknown>) : [];
	for (const [k, v] of cols.slice(0, 1000)) {
		if (!v || typeof v !== 'object') continue;
		const rule = v as Record<string, unknown>;
		const split = rule.split as Record<string, unknown> | undefined;
		out.columns[k.slice(0, 200)] =
			split && Array.isArray(split.fields)
				? { field: null, split: { separator: str(split.separator, 10) ?? ',', fields: split.fields.slice(0, 20).map((f) => str(f)) } }
				: { field: str(rule.field) };
	}
	for (const key of ['joiners', 'defaults'] as const) {
		const o = r[key];
		if (o && typeof o === 'object') for (const [k, v] of Object.entries(o as Record<string, unknown>).slice(0, 500)) if (typeof v === 'string') out[key][k.slice(0, 200)] = v.slice(0, 2000);
	}
	return out;
}
