import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerData } from '#lib/types';
import { applyKitsToEntries, duplicateKit, freeName, kitsFor, setKitArchived } from './properties';
import {
	addKitsToTemplate,
	createTemplate,
	duplicateTemplate,
	exportKit,
	exportTemplate,
	importKits,
	importTemplates,
	KIT_FORMAT,
	readExportFile,
	readTemplateForm,
	setPageTemplate,
	setTemplateDirectories,
	TEMPLATE_FORMAT,
	templateDirectories
} from './templates';
import { createEntry, readEntryForm } from './entries';
import { createSeed } from './seed';
import * as store from './store';

// Templates → Page Templates and Property Kits: duplicate, archive, import,
// export, several kits at once, kits into templates, template defaults.

let data: LedgerData;
const user = (id: string) => store.db().users.find((u) => u.id === id)!;
const tide = () => store.db().campaigns.find((c) => c.slug === 'ninefold-tide')!;
const world = () => store.db().worlds.find((w) => w.id === tide().worldId)!;
const form = (o: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
	return f;
};
const GM = 'u-ines';
const kits = () => store.db().propertyKits.filter((k) => k.campaignId === tide().id);

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	store.__setData(data);
});
afterEach(() => store.__setData(null));

describe('names', () => {
	it('finds a free copy name', () => {
		expect(freeName('Stats', new Set(['stats']))).toBe('Stats (copy)');
		expect(freeName('Stats (copy)', new Set(['stats (copy)']))).toBe('Stats (copy 2)');
		expect(freeName('Stats', new Set(['stats (imported)']), 'imported')).toBe('Stats (imported 2)');
	});
});

describe('property kits', () => {
	it('duplicates a kit with its properties, under a new name', () => {
		const k = kits()[0];
		const id = duplicateKit(tide(), user(GM), k.id)!;
		const copy = store.db().propertyKits.find((x) => x.id === id)!;
		expect(copy.name).toBe(`${k.name} (copy)`);
		expect(copy.properties).toEqual(k.properties);
		expect(copy.properties).not.toBe(k.properties);
	});

	it('archives a kit: hidden from pickers, refused when applied, restorable', () => {
		const k = kits()[0];
		setKitArchived(tide(), user(GM), k.id, true);
		expect(kitsFor(store.db(), user(GM), tide()).some((x) => x.id === k.id)).toBe(false);
		expect(kitsFor(store.db(), user(GM), tide(), undefined, { includeArchived: true }).some((x) => x.id === k.id)).toBe(true);
		const entry = store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!;
		expect(applyKitsToEntries(store.db(), tide(), user(GM), [k.id], [entry.id], false)).toHaveProperty('error');
		setKitArchived(tide(), user(GM), k.id, false);
		expect(kitsFor(store.db(), user(GM), tide()).some((x) => x.id === k.id)).toBe(true);
	});

	it('applies several kits to a page without adding a property twice', () => {
		const [a] = kits();
		const bid = duplicateKit(tide(), user(GM), a.id);
		const b = store.db().propertyKits.find((x) => x.id === bid)!;
		const entry = store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!;
		const before = store.db().properties.filter((p) => p.entryId === entry.id).length;
		const r = applyKitsToEntries(store.db(), tide(), user(GM), [a.id, b.id], [entry.id], false);
		expect(r).not.toHaveProperty('error');
		const after = store.db().properties.filter((p) => p.entryId === entry.id);
		const names = after.map((p) => `${p.type === 'section' ? '§' : ''}${p.name.toLowerCase()}`);
		expect(new Set(names).size).toBe(names.length);
		expect(after.length).toBeLessThanOrEqual(before + a.properties.length);
		if ('kept' in r) expect(r.kept).toBeGreaterThanOrEqual(b.properties.length);
	});

	it('exports and imports a kit through the editor rules', () => {
		const k = kits()[0];
		const file = JSON.stringify({ items: [exportKit(k)] });
		const items = readExportFile(file, KIT_FORMAT);
		expect(Array.isArray(items)).toBe(true);
		const r = importKits(store.db(), tide(), user(GM), items as Record<string, unknown>[]);
		expect(r).toEqual({ imported: 1 });
		const imported = kits().find((x) => x.name === `${k.name} (imported)`)!;
		expect(imported.properties.map((p) => p.name)).toEqual(k.properties.map((p) => p.name));
	});

	it('refuses files that are not kit exports', () => {
		expect(readExportFile('nope', KIT_FORMAT)).toHaveProperty('error');
		expect(readExportFile(JSON.stringify({ format: TEMPLATE_FORMAT }), KIT_FORMAT)).toHaveProperty('error');
		const bad = readExportFile(JSON.stringify({ format: KIT_FORMAT, name: 'X', properties: [{ name: 'A', type: 'nonsense' }] }), KIT_FORMAT);
		expect(importKits(store.db(), tide(), user(GM), bad as Record<string, unknown>[])).toHaveProperty('error');
		expect(kits().some((k) => k.name === 'X')).toBe(false);
	});
});

describe('page templates', () => {
	const make = (extra: Record<string, string> = {}) => {
		const input = readTemplateForm(store.db(), world(), form({ name: 'Harbour', kind: 'location', properties: JSON.stringify([{ name: 'Depth', type: 'number' }]), body: '## Moorings', ...extra }));
		if ('error' in input) throw new Error(input.error);
		return createTemplate(world(), GM, input);
	};

	it('keeps a default visibility, and GM only wins on new pages', () => {
		const t = make({ defaultVisibility: 'gm' });
		expect(t.visibility).toBe('gm');
		const input = readEntryForm(store.db(), user(GM), tide(), form({ kind: 'location', name: 'Dry dock', visibility: 'members', templateId: t.id }));
		if ('error' in input) throw new Error(input.error);
		const e = createEntry(tide(), user(GM), input);
		expect(store.db().entries.find((x) => x.id === e.id)!.visibility).toBe('gm');
		expect(make({ name: 'Open', defaultVisibility: '' }).visibility).toBeUndefined();
	});

	it('duplicates a template without moving its pages', () => {
		const t = make();
		const page = store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!;
		setPageTemplate(store.db(), GM, page.id, t.id);
		const copy = duplicateTemplate(store.db(), world(), GM, t.id)!;
		expect(copy.name).toBe('Harbour (copy)');
		expect(copy.fields.map((f) => f.key)).toEqual(t.fields.map((f) => f.key));
		expect(store.db().entries.find((e) => e.id === page.id)!.templateId).toBe(t.id);
	});

	it('adds kits to a template, skipping fields it has, and updates its pages keeping values', () => {
		const t = make();
		const page = store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!;
		setPageTemplate(store.db(), GM, page.id, t.id);
		const depth = store.db().properties.find((p) => p.entryId === page.id && p.name === 'Depth')!;
		store.mutate((d) => (d.properties.find((p) => p.id === depth.id)!.value = 12));
		const kit = kits()[0];
		const r = addKitsToTemplate(store.db(), t.id, GM, [kit, kit]);
		if ('error' in r) throw new Error(r.error);
		expect(r.added).toBe(kit.properties.length);
		expect(r.skipped).toBe(kit.properties.length);
		const after = store.db().templates.find((x) => x.id === t.id)!;
		expect(new Set(after.fields.map((f) => f.key)).size).toBe(after.fields.length);
		expect(store.db().properties.find((p) => p.id === depth.id)!.value).toBe(12);
		expect(store.db().properties.filter((p) => p.entryId === page.id && p.fieldKey).length).toBe(after.fields.length);
	});

	it('links directories to a template, replacing only what is asked', () => {
		const t = make();
		const dirs = store.db().directories.filter((d) => d.worldId === world().id).slice(0, 2);
		setTemplateDirectories(t.id, dirs.map((d) => d.id));
		expect(templateDirectories(store.db(), t.id).map((d) => d.id).sort()).toEqual(dirs.map((d) => d.id).sort());
		setTemplateDirectories(t.id, [dirs[0].id]);
		expect(templateDirectories(store.db(), t.id).map((d) => d.id)).toEqual([dirs[0].id]);
	});

	it('exports and imports a template with fields, text and visibility', () => {
		const t = make({ defaultVisibility: 'gm' });
		const ex = exportTemplate(store.db().templates.find((x) => x.id === t.id)!);
		expect(ex.body).toContain('Moorings');
		const items = readExportFile(JSON.stringify(ex), TEMPLATE_FORMAT) as Record<string, unknown>[];
		expect(importTemplates(store.db(), world(), GM, items)).toEqual({ imported: 1 });
		const copy = store.db().templates.find((x) => x.name === 'Harbour (imported)')!;
		expect(copy.visibility).toBe('gm');
		expect(copy.fields.map((f) => f.name)).toEqual(['Depth']);
	});
});
