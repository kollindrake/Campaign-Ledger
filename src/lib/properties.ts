import { evaluate, FormulaError, parseFormula, tidyNumber, type Resolved } from './formula';
import type { EntryProperty, PropertyConfig, PropertyType, PropertyValue } from './types';

// Custom properties: pure helpers shared by the server, the browser and tests.

export const PROPERTY_TYPES: Record<PropertyType, { label: string; glyph: string; fields: (keyof PropertyConfig | 'value')[] }> = {
	text: { label: 'Text', glyph: 'Aa', fields: ['value', 'defaultValue'] },
	paragraph: { label: 'Paragraph', glyph: '¶', fields: ['value', 'defaultValue'] },
	number: { label: 'Number', glyph: '#', fields: ['value', 'defaultValue', 'min', 'max'] },
	checkbox: { label: 'Checkbox', glyph: '☑', fields: ['value', 'defaultValue'] },
	section: { label: 'Section', glyph: '§', fields: [] },
	dropdown: { label: 'Dropdown', glyph: '▾', fields: ['value', 'defaultValue', 'options'] },
	formula: { label: 'Formula', glyph: 'ƒ', fields: ['formula', 'min', 'max'] },
	entry: { label: 'Entry reference', glyph: '@', fields: ['value'] },
	random: { label: 'Random', glyph: '⚄', fields: ['value', 'random'] }
};

export const NAME_MAX = 60;

export function emptyConfig(type: PropertyType = 'text', name = ''): PropertyConfig {
	return { name, type, description: '', visibility: 'members', pinned: false, icon: null, min: null, max: null, defaultValue: null, formula: null, options: [], random: null };
}

/** "HP[range:0,{MaxHP}]" → name HP, min "0", max "{MaxHP}". Plain names pass through. */
export function parseRangeSyntax(raw: string): { name: string; min: string | null; max: string | null } {
	const m = /^(.*?)\[range:\s*([^,\]]*)\s*,\s*([^\]]*)\]\s*$/i.exec(raw.trim());
	if (!m) return { name: raw.trim(), min: null, max: null };
	return { name: m[1].trim(), min: m[2].trim() || null, max: m[3].trim() || null };
}

const key = (name: string) => name.trim().toLocaleLowerCase();

/** Turn submitted text into a stored value for the type. Returns an error string when it can't. */
export function coerceValue(type: PropertyType, raw: string | null, options: string[] = []): { value: PropertyValue } | { error: string } {
	const text = (raw ?? '').trim();
	switch (type) {
		case 'number': {
			if (text === '') return { value: null };
			const n = Number(text);
			return Number.isFinite(n) ? { value: n } : { error: `"${text}" is not a number.` };
		}
		case 'checkbox':
			return { value: raw === 'on' || raw === 'true' || raw === '1' };
		case 'dropdown':
			if (text === '') return { value: null };
			return options.includes(text) ? { value: text } : { error: `Pick one of: ${options.join(', ')}.` };
		case 'section':
		case 'formula':
			return { value: null };
		case 'random': {
			if (text === '') return { value: null };
			const n = Number(text);
			return { value: Number.isFinite(n) ? n : text };
		}
		case 'paragraph':
			return text.length > 5000 ? { error: 'Keep it under 5,000 characters.' } : { value: text || null };
		default:
			return text.length > 500 ? { error: 'Keep it under 500 characters.' } : { value: text || null };
	}
}

// ---------- random values ----------

export type Rng = () => number;

/** "1-100" rolls a whole number in the range; "Common, Rare" picks one. Returns null for an empty spec. */
export function rollRandom(spec: string | null, rng: Rng = Math.random): PropertyValue {
	const s = (spec ?? '').trim();
	if (!s) return null;
	const range = /^(-?\d+)\s*-\s*(-?\d+)$/.exec(s);
	if (range) {
		const lo = Math.min(Number(range[1]), Number(range[2]));
		const hi = Math.max(Number(range[1]), Number(range[2]));
		return lo + Math.floor(rng() * (hi - lo + 1));
	}
	const choices = s.split(',').map((c) => c.trim()).filter(Boolean);
	return choices.length ? choices[Math.floor(rng() * choices.length)] : null;
}

export function validateRandomSpec(spec: string | null): string | null {
	const s = (spec ?? '').trim();
	if (!s) return 'Give a range like 1-100 or choices like Common, Rare.';
	if (/^-?\d+\s*-\s*-?\d+$/.test(s)) return null;
	return s.split(',').map((c) => c.trim()).filter(Boolean).length ? null : 'Give a range like 1-100 or choices like Common, Rare.';
}

// ---------- evaluation ----------

export interface Evaluated {
	/** what to show: number, text, boolean or null */
	value: PropertyValue;
	error: { code: FormulaError['code']; message: string } | null;
	/** effective min/max after evaluating range expressions */
	min: number | null;
	max: number | null;
}

interface EvalOptions {
	entryName: string;
	/** whether this viewer may see a property; hidden ones resolve as "hidden" */
	canSee: (p: EntryProperty) => boolean;
}

function clamp(n: number, min: number | null, max: number | null): number {
	if (min !== null && n < min) n = min;
	if (max !== null && n > max) n = max;
	return n;
}

/**
 * Evaluate every property of one entry for one viewer. Formulas and range
 * bounds may reference other properties by name ({Level}) or the entry name
 * ({name}). A reference to a property the viewer can't see fails as "hidden",
 * so a shared formula never leaks a GM-only number.
 */
export function evaluateProperties(props: EntryProperty[], opts: EvalOptions): Map<string, Evaluated> {
	const byName = new Map<string, EntryProperty>();
	for (const p of [...props].sort((a, b) => a.order - b.order)) if (p.type !== 'section' && !byName.has(key(p.name))) byName.set(key(p.name), p);
	const out = new Map<string, Evaluated>();
	const visiting = new Set<string>();

	const bound = (src: string | null, self: EntryProperty): number | null => {
		if (src === null || src.trim() === '') return null;
		const v = evaluate(parseFormula(src), (n) => resolveName(n, self));
		const n = typeof v === 'number' ? v : Number(v);
		if (!Number.isFinite(n)) throw new FormulaError('type', `Range "${src}" is not a number.`);
		return n;
	};

	const resolveName = (name: string, from: EntryProperty): Resolved => {
		const p = byName.get(key(name));
		if (!p) {
			if (key(name) === 'name') return opts.entryName;
			throw new FormulaError('missing', `No property called "${name}".`);
		}
		if (!opts.canSee(p) || !opts.canSee(from)) throw new FormulaError('hidden', 'Uses a value you can’t see.');
		const r = compute(p);
		if (r.error) throw new FormulaError(r.error.code === 'circular' ? 'circular' : r.error.code, r.error.code === 'circular' ? r.error.message : `{${p.name}} has a problem: ${r.error.message}`);
		if (r.value === null) throw new FormulaError('missing', `{${p.name}} has no value yet.`);
		if (typeof r.value === 'boolean') return r.value ? 1 : 0;
		return r.value;
	};

	function compute(p: EntryProperty): Evaluated {
		const done = out.get(p.id);
		if (done) return done;
		if (visiting.has(p.id)) throw new FormulaError('circular', `Circular reference through {${p.name}}.`);
		visiting.add(p.id);
		let result: Evaluated;
		try {
			// a bound that uses a hidden value is skipped: the stored value was clamped when saved
			const safeBound = (src: string | null) => {
				try {
					return bound(src, p);
				} catch (e) {
					if (e instanceof FormulaError && e.code === 'hidden') return null;
					throw e;
				}
			};
			const min = safeBound(p.min);
			const max = safeBound(p.max);
			if (p.type === 'formula') {
				if (!p.formula?.trim()) result = { value: null, error: { code: 'syntax', message: 'Write a formula.' }, min, max };
				else {
					const v = evaluate(parseFormula(p.formula), (n) => resolveName(n, p));
					result = { value: typeof v === 'number' ? tidyNumber(clamp(v, min, max)) : v, error: null, min, max };
				}
			} else if (p.type === 'number' && typeof p.value === 'number') {
				result = { value: clamp(p.value, min, max), error: null, min, max };
			} else {
				result = { value: p.value, error: null, min, max };
			}
		} catch (e) {
			if (!(e instanceof FormulaError)) throw e;
			result = { value: null, error: { code: e.code, message: e.message }, min: null, max: null };
		}
		visiting.delete(p.id);
		out.set(p.id, result);
		return result;
	}

	for (const p of props) {
		if (!opts.canSee(p)) continue;
		try {
			compute(p);
		} catch (e) {
			if (!(e instanceof FormulaError)) throw e;
			out.set(p.id, { value: null, error: { code: e.code, message: e.message }, min: null, max: null });
		}
	}
	return out;
}

/** Clamp a number about to be saved into its range (evaluated with full access, server side). */
export function clampForSave(props: EntryProperty[], target: EntryProperty, value: number, entryName: string): number {
	const ev = evaluateProperties(
		props.map((p) => (p.id === target.id ? { ...p, value } : p)),
		{ entryName, canSee: () => true }
	).get(target.id);
	return ev && typeof ev.value === 'number' ? ev.value : value;
}

// ---------- sections ----------

export interface SectionGroup<T> {
	section: T | null;
	items: T[];
}

/** Group properties under the section header that precedes them (by order). */
export function groupBySection<T extends { type: PropertyType; order: number }>(props: T[]): SectionGroup<T>[] {
	const groups: SectionGroup<T>[] = [{ section: null, items: [] }];
	for (const p of [...props].sort((a, b) => a.order - b.order)) {
		if (p.type === 'section') groups.push({ section: p, items: [] });
		else groups[groups.length - 1].items.push(p);
	}
	return groups.filter((g) => g.section || g.items.length);
}

// ---------- property kits ----------

export interface ApplyKitResult {
	/** the entry's full property list after applying */
	properties: EntryProperty[];
	added: number;
	replaced: number;
	kept: number;
}

/**
 * Apply a kit's property definitions to an entry's current properties.
 * Existing properties (matched by name, case-insensitive) keep their values
 * unless `replace` is set; missing ones are added after the existing ones.
 * Random values are rolled once, here, and stored like any other value.
 */
export function applyKit(
	existing: EntryProperty[],
	kit: { id: string; properties: PropertyConfig[] },
	opts: { replace: boolean; rng?: Rng; makeId: () => string; base: Pick<EntryProperty, 'worldId' | 'campaignId' | 'entryId' | 'updatedAt' | 'updatedBy'> }
): ApplyKitResult {
	const rng = opts.rng ?? Math.random;
	const list = existing.map((p) => ({ ...p }));
	const sectionKey = (p: { name: string; type: PropertyType }) => (p.type === 'section' ? `§${key(p.name)}` : key(p.name));
	const index = new Map(list.map((p) => [sectionKey(p), p]));
	let order = list.reduce((m, p) => Math.max(m, p.order), -1) + 1;
	let added = 0,
		replaced = 0,
		kept = 0;
	const seen = new Set<string>();
	for (const def of kit.properties) {
		const k = sectionKey(def);
		if (seen.has(k)) continue; // a kit never adds the same property twice
		seen.add(k);
		const initial = def.type === 'random' ? rollRandom(def.random, rng) : def.defaultValue;
		const current = index.get(k);
		if (current) {
			if (opts.replace) {
				Object.assign(current, { ...def, value: initial, kitId: kit.id, updatedAt: opts.base.updatedAt, updatedBy: opts.base.updatedBy });
				replaced++;
			} else kept++;
			continue;
		}
		const p: EntryProperty = { ...def, options: [...def.options], id: opts.makeId(), ...opts.base, value: initial, order: order++, kitId: kit.id };
		list.push(p);
		index.set(k, p);
		added++;
	}
	return { properties: list, added, replaced, kept };
}

/** Display text for a value (numbers tidy, booleans as Yes/No). */
export function displayValue(v: PropertyValue): string {
	if (v === null) return '';
	if (typeof v === 'boolean') return v ? 'Yes' : 'No';
	if (typeof v === 'number') return String(tidyNumber(v));
	return v;
}
