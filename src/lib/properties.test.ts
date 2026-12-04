import { describe, expect, it } from 'vitest';
import { evaluate, FormulaError, parseFormula, references } from './formula';
import { applyKit, coerceValue, emptyConfig, evaluateProperties, groupBySection, parseRangeSyntax, rollRandom } from './properties';
import { eraForYear, moveId, sortElements, sortEras } from './timeline';
import type { EntryProperty, PropertyConfig } from './types';

let n = 0;
function prop(name: string, type: EntryProperty['type'], value: EntryProperty['value'], extra: Partial<EntryProperty> = {}): EntryProperty {
	return { ...emptyConfig(type, name), id: `p${++n}`, worldId: 'w', campaignId: 'c', entryId: 'e', value, order: n, kitId: null, updatedAt: '', updatedBy: '', ...extra };
}
const all = { entryName: 'Sabine', canSee: () => true };
const calc = (src: string, vars: Record<string, number> = {}) =>
	evaluate(parseFormula(src), (k) => {
		if (!(k in vars)) throw new FormulaError('missing', k);
		return vars[k];
	});

describe('formula parser', () => {
	it('does arithmetic with precedence, parentheses and functions', () => {
		expect(calc('{Level} * {Constitution}', { Level: 4, Constitution: 13 })).toBe(52);
		expect(calc('floor({Level} / 3)', { Level: 10 })).toBe(3);
		expect(calc('ceil(({Constitution} * {Level}) / 2)', { Level: 3, Constitution: 13 })).toBe(20);
		expect(calc('2 + 3 * 4 - -1')).toBe(15);
		expect(calc('round(2.5) + min(3, 1, 2) + max(1, 9) + abs(-2)')).toBe(3 + 1 + 9 + 2);
	});
	it('rejects anything that is not the restricted grammar', () => {
		for (const bad of ['alert(1)', 'constructor', '{a} {b}', '1 +', '(1', 'floor()', 'max(1,', '1; 2', '`x`', 'a.b', '{x']) expect(() => parseFormula(bad)).toThrow(FormulaError);
	});
	it('reports division by zero', () => {
		expect(() => calc('1 / ({a} - 2)', { a: 2 })).toThrow(/Division by zero/);
	});
	it('lists references', () => {
		expect(references('ceil({A} * {B}) + {A}')).toEqual(['A', 'B', 'A']);
	});
});

describe('property evaluation', () => {
	it('recalculates formulas from their dependencies', () => {
		const level = prop('Level', 'number', 3);
		const con = prop('Constitution', 'number', 13);
		const max = prop('MaxHP', 'formula', null, { formula: 'ceil(({Constitution} * {Level}) / 2)' });
		expect(evaluateProperties([level, con, max], all).get(max.id)!.value).toBe(20);
		level.value = 5;
		expect(evaluateProperties([level, con, max], all).get(max.id)!.value).toBe(33);
	});
	it('detects circular references, missing references and bad expressions', () => {
		const a = prop('A', 'formula', null, { formula: '{B} + 1' });
		const b = prop('B', 'formula', null, { formula: '{A} * 2' });
		const self = prop('Self', 'formula', null, { formula: '{Self}' });
		const missing = prop('M', 'formula', null, { formula: '{Nope} + 1' });
		const div = prop('D', 'formula', null, { formula: '10 / 0' });
		const ev = evaluateProperties([a, b, self, missing, div], all);
		expect(ev.get(a.id)!.error?.code).toBe('circular');
		expect(ev.get(b.id)!.error?.code).toBe('circular');
		expect(ev.get(self.id)!.error?.code).toBe('circular');
		expect(ev.get(missing.id)!.error?.code).toBe('missing');
		expect(ev.get(div.id)!.error?.code).toBe('divzero');
	});
	it('resolves {name} to the entry name', () => {
		const p = prop('Title', 'formula', null, { formula: '{name}' });
		expect(evaluateProperties([p], all).get(p.id)!.value).toBe('Sabine');
	});
	it('clamps numbers to ranges, including ranges that reference other properties', () => {
		const max = prop('MaxHP', 'number', 20);
		const hp = prop('HP', 'number', 35, { min: '0', max: '{MaxHP}' });
		const lvl = prop('Level', 'number', 0, { min: '1', max: '20' });
		const ev = evaluateProperties([max, hp, lvl], all);
		expect(ev.get(hp.id)!.value).toBe(20);
		expect(ev.get(lvl.id)!.value).toBe(1);
	});
	it('never exposes a GM-only value through a shared formula', () => {
		const secret = prop('Debt', 'number', 340, { visibility: 'gm' });
		const shared = prop('Owes', 'formula', null, { formula: '{Debt} * 1' });
		const player = { entryName: 'Mags', canSee: (p: EntryProperty) => p.visibility === 'members' };
		const ev = evaluateProperties([secret, shared], player);
		expect(ev.has(secret.id)).toBe(false);
		expect(ev.get(shared.id)!.value).toBeNull();
		expect(ev.get(shared.id)!.error?.code).toBe('hidden');
		expect(JSON.stringify([...ev.values()])).not.toContain('340');
		expect(evaluateProperties([secret, shared], all).get(shared.id)!.value).toBe(340);
	});
	it('parses range syntax into dedicated fields', () => {
		expect(parseRangeSyntax('Level[range:1,20]')).toEqual({ name: 'Level', min: '1', max: '20' });
		expect(parseRangeSyntax('HP[range:0,{MaxHP}]')).toEqual({ name: 'HP', min: '0', max: '{MaxHP}' });
		expect(parseRangeSyntax('Plain')).toEqual({ name: 'Plain', min: null, max: null });
	});
	it('coerces submitted values by type', () => {
		expect(coerceValue('number', '12')).toEqual({ value: 12 });
		expect(coerceValue('number', 'twelve')).toHaveProperty('error');
		expect(coerceValue('checkbox', 'on')).toEqual({ value: true });
		expect(coerceValue('dropdown', 'Rare', ['Common', 'Rare'])).toEqual({ value: 'Rare' });
		expect(coerceValue('dropdown', 'Epic', ['Common', 'Rare'])).toHaveProperty('error');
	});
	it('groups properties under section headers', () => {
		const g = groupBySection([prop('Loose', 'text', 'x'), prop('Vitals', 'section', null), prop('HP', 'number', 1), prop('Lore', 'section', null), prop('Note', 'text', 'y')]);
		expect(g.map((x) => [x.section?.name ?? null, x.items.map((i) => i.name)])).toEqual([
			[null, ['Loose']],
			['Vitals', ['HP']],
			['Lore', ['Note']]
		]);
	});
});

describe('property kits', () => {
	const cfg = (type: PropertyConfig['type'], name: string, extra: Partial<PropertyConfig> = {}): PropertyConfig => ({ ...emptyConfig(type, name), ...extra });
	const kit = {
		id: 'kit-pc',
		properties: [cfg('section', 'Vitals'), cfg('number', 'Level', { defaultValue: 1 }), cfg('number', 'HP', { defaultValue: 10 }), cfg('random', 'Rarity', { random: 'Common, Rare' }), cfg('random', 'Gold', { random: '1-100' })]
	};
	let ids = 0;
	const opts = (replace = false, rng = () => 0.5) => ({ replace, rng, makeId: () => `new${++ids}`, base: { worldId: 'w', campaignId: 'c', entryId: 'e', updatedAt: 't', updatedBy: 'u' } });

	it('adds missing properties and keeps existing values by default', () => {
		const existing = [prop('level', 'number', 7)];
		const r = applyKit(existing, kit, opts());
		expect(r.added).toBe(4);
		expect(r.kept).toBe(1);
		expect(r.properties.find((p) => p.name.toLowerCase() === 'level')!.value).toBe(7);
		expect(r.properties.filter((p) => p.name.toLowerCase() === 'level')).toHaveLength(1);
		expect(r.properties.find((p) => p.name === 'HP')!.value).toBe(10);
	});
	it('does not duplicate on a second application', () => {
		const first = applyKit([], kit, opts()).properties;
		const second = applyKit(first, kit, opts());
		expect(second.added).toBe(0);
		expect(second.properties).toHaveLength(first.length);
	});
	it('replaces values only when asked', () => {
		const existing = [prop('Level', 'number', 7)];
		const r = applyKit(existing, kit, opts(true));
		expect(r.replaced).toBe(1);
		expect(r.properties.find((p) => p.name === 'Level')!.value).toBe(1);
	});
	it('rolls random values once, at apply time, and keeps them afterwards', () => {
		const r = applyKit([], kit, opts(false, () => 0.99));
		expect(r.properties.find((p) => p.name === 'Rarity')!.value).toBe('Rare');
		expect(r.properties.find((p) => p.name === 'Gold')!.value).toBe(100);
		// applying again with a different roll keeps the stored values
		const again = applyKit(r.properties, kit, opts(false, () => 0));
		expect(again.properties.find((p) => p.name === 'Gold')!.value).toBe(100);
		expect(rollRandom('1-100', () => 0)).toBe(1);
		expect(rollRandom('Common, Uncommon, Rare, Legendary', () => 0.6)).toBe('Rare');
	});
});

describe('timeline ordering', () => {
	const el = (id: string, year: number | null, order: number) => ({ id, year, order });
	it('orders automatically by year with undated elements last', () => {
		expect(sortElements([el('c', null, 0), el('b', 1200, 1), el('a', -50, 2), el('d', 1200, 0)]).map((x) => x.id)).toEqual(['a', 'd', 'b', 'c']);
	});
	it('keeps a manual order when the era was arranged by hand', () => {
		expect(sortElements([el('a', 1, 2), el('b', 2, 0), el('c', 3, 1)], 'manual').map((x) => x.id)).toEqual(['b', 'c', 'a']);
	});
	it('orders eras and finds the era for a year', () => {
		const eras = [
			{ id: 'b', name: 'B', order: 1, startYear: 100, endYear: 199 },
			{ id: 'a', name: 'A', order: 0, startYear: null, endYear: 99 },
			{ id: 'c', name: 'C', order: 2, startYear: 200, endYear: null }
		];
		expect(sortEras(eras).map((e) => e.id)).toEqual(['a', 'b', 'c']);
		expect(eraForYear(eras, -5000)?.id).toBe('a');
		expect(eraForYear(eras, 150)?.id).toBe('b');
		expect(eraForYear(eras, 1e9)?.id).toBe('c');
	});
	it('moves ids for drag and drop', () => {
		expect(moveId(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
		expect(moveId(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
	});
});
