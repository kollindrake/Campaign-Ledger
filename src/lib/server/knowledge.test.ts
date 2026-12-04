import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LedgerData } from '#lib/types';
import { doc, plainText, refIds, toMarkdown } from '#lib/richtext';
import { diffLines, recordRevision, REVISIONS_KEPT, revisionsOf } from './revisions';
import { resolveTitleLinks } from '#lib/wikilinks';
import { validateLedger } from './db/validate';
import { createEntry, readEntryForm, restoreRevision, saveEntryText } from './entries';
import { createWorldPage, readWorldPageForm } from './pages';
import { propertyViews } from './properties';
import { createTemplate, deleteTemplate, readTemplateForm, setPageTemplate, templateFromKit, updateTemplate } from './templates';
import { renderDoc } from './views';
import { toV8 } from './legacy.test-helper';
import { CURRENT_VERSION, migrate } from './migrations';
import { readRelationForm, relationsFor } from './relations';
import { createType, deleteType, readTypeForm, setTypeArchived, typesOf, updateType } from './relationship-types';
import { createSeed } from './seed';
import * as store from './store';
import { worldSearch } from './world-search';
import { worldCtx } from './world-views';
import { worldRole } from './worlds';

// Phase 3 (data version 9): relationship types, and later knowledge features.

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
const world = (id: string) => data.worlds.find((w) => w.id === id)!;
const form = (o: Record<string, string | string[]>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
	return f;
};
const W = 'w-ninefold-tide';

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	store.__setData(data);
});
afterEach(() => store.__setData(null));

describe('upgrade to version 9', () => {
	it('gives every world the starting types and keeps every relation as it reads', () => {
		const v8 = toV8(data);
		const up = migrate(v8 as never)!.data;
		expect(up.version).toBe(CURRENT_VERSION);
		for (const w of up.worlds) expect(typesOf(up, w.id).map((t) => t.name)).toContain('member of');
		expect(up.relations.map((r) => [r.id, r.label, r.reverseLabel, r.visibility])).toEqual(data.relations.map((r) => [r.id, r.label, r.reverseLabel, r.visibility]));
		for (const r of up.relations) expect([r.description, r.metadata]).toEqual(['', {}]);
		expect(validateLedger(up)).toEqual([]);
	});

	it('links a relation that already reads exactly like a starting type', () => {
		const v8 = toV8(data) as { relations: Record<string, unknown>[] };
		v8.relations[0] = { ...v8.relations[0], label: 'Member of', reverseLabel: 'has member' };
		const up = migrate(v8 as never)!.data;
		const r = up.relations.find((x) => x.id === v8.relations[0].id)!;
		expect(r.typeId).toBe(`rt-${r.worldId.replace(/^w-/, '')}-member-of`);
		expect(r.label).toBe('Member of'); // wording is not touched
	});
});

describe('relationship types', () => {
	const tide = () => camp('ninefold-tide');
	const memberOf = () => data.relationshipTypes.find((t) => t.worldId === W && t.name === 'member of')!;

	it('a typed relation takes the type’s wording and checks the kinds at each end', () => {
		const t = memberOf();
		const ok = readRelationForm(data, user('u-ines'), tide(), form({ typeId: t.id, fromId: 'nt-pell', toId: 'nt-lantern', label: 'ignored', 'meta.rank': 'Runner', tone: 'neutral' }));
		expect(ok).toMatchObject({ typeId: t.id, label: 'member of', reverseLabel: 'has member', metadata: { rank: 'Runner' } });
		// a location can't be a member of a faction
		expect(readRelationForm(data, user('u-ines'), tide(), form({ typeId: t.id, fromId: 'nt-quay', toId: 'nt-lantern' }))).toEqual({
			error: '“member of” links characters to factions. Pick other entries or another type.'
		});
	});

	it('refuses a type from another world and checks field values', () => {
		const foreign = data.relationshipTypes.find((t) => t.worldId !== W)!;
		expect(readRelationForm(data, user('u-ines'), tide(), form({ typeId: foreign.id, fromId: 'nt-pell', toId: 'nt-lantern' }))).toHaveProperty('error');
		const owes = data.relationshipTypes.find((t) => t.worldId === W && t.name === 'owes')!;
		expect(readRelationForm(data, user('u-ines'), tide(), form({ typeId: owes.id, fromId: 'nt-pell', toId: 'nt-lantern', 'meta.amount': 'lots' }))).toEqual({ error: '“Amount” needs a number.' });
		const r = readRelationForm(data, user('u-ines'), tide(), form({ typeId: owes.id, fromId: 'nt-pell', toId: 'nt-lantern', 'meta.amount': '40', 'meta.bogus': 'x' }));
		expect(r).toMatchObject({ metadata: { amount: 40 } });
	});

	it('renaming a type rewrites its relations, and renaming a field keeps the values', () => {
		const t = memberOf();
		const input = readRelationForm(data, user('u-ines'), tide(), form({ typeId: t.id, fromId: 'nt-pell', toId: 'nt-lantern', 'meta.rank': 'Runner', shared: 'on' }));
		if ('error' in input) throw new Error(input.error);
		store.mutate((d) => d.relations.push({ id: 'rel-x', worldId: W, campaignId: null, ...input, createdAt: '', updatedAt: '', updatedBy: 'u-ines' }));
		const edit = readTypeForm(data, world(W), form({ name: 'sworn to', twoWay: 'on', inverseName: 'has sworn', toKinds: 'faction', fromKinds: 'character', fieldKey: ['rank', 'since'], fieldLabel: ['Standing', 'Since'], fieldType: ['text', 'date'], fieldOptions: ['', ''] }), t);
		if ('error' in edit) throw new Error(edit.error);
		expect(edit.fields.map((f) => [f.key, f.label])).toEqual([['rank', 'Standing'], ['since', 'Since']]);
		expect(updateType(t.id, 'u-ines', edit).relabelled).toBe(1);
		const shown = relationsFor(data, user('u-dana'), tide()).find((r) => r.id === 'rel-x')!;
		expect([shown.label, shown.reverseLabel, shown.typeName]).toEqual(['sworn to', 'has sworn', 'sworn to']);
		expect(shown.details).toEqual([{ label: 'Standing', value: 'Runner' }]);
		expect(validateLedger(data)).toEqual([]);
	});

	it('creates types, refuses duplicates, archives types in use and deletes unused ones', () => {
		const w = world(W);
		const input = readTypeForm(data, w, form({ name: 'apprentice of', twoWay: 'on', inverseName: 'mentor of', fieldLabel: 'Craft', fieldType: 'dropdown', fieldOptions: 'Glass, Rope, Rope' }));
		if ('error' in input) throw new Error(input.error);
		expect(input.fields).toEqual([{ key: 'craft', label: 'Craft', type: 'dropdown', options: ['Glass', 'Rope'] }]);
		const t = createType(data, w, 'u-ines', input);
		expect(readTypeForm(data, w, form({ name: 'apprentice of', twoWay: 'on', inverseName: 'mentor of' }))).toEqual({ error: 'This world already has “apprentice of”.' });
		expect(readTypeForm(data, w, form({ name: 'x', fieldLabel: 'Pick', fieldType: 'dropdown', fieldOptions: '' }))).toHaveProperty('error');

		store.mutate((d) => {
			const r = d.relations.find((x) => x.worldId === W)!;
			r.typeId = t.id;
		});
		expect(deleteType(data, t.id)).toHaveProperty('error');
		setTypeArchived(t.id, 'u-ines', true);
		expect(typesOf(data, W).some((x) => x.id === t.id)).toBe(false);
		expect(relationsFor(data, user('u-ines'), camp('ninefold-tide')).some((r) => r.typeId === t.id)).toBe(true);
		const unused = createType(data, w, 'u-ines', { ...input, name: 'unused' });
		expect(deleteType(data, unused.id)).toEqual({ ok: true });
		expect(validateLedger(data)).toEqual([]);
	});
});

describe('title links, embeds and contents', () => {
	it('turns titles into id links, keeps other wording and leaves unknown titles as typed', () => {
		const targets = [
			{ id: 'nt-quay', name: 'The Lamplit Quay', slug: 'the-lamplit-quay' },
			{ id: 'nt-abbey', name: 'Bell Abbey of Oss', slug: 'bell-abbey-of-oss' }
		];
		const r = resolveTitleLinks('At [[the lamplit quay]], near [[Bell Abbey of Oss|the abbey]] and [[bell-abbey-of-oss]]. [[Nowhere Town]] `[[The Lamplit Quay]]`\n\n![[The Lamplit Quay]]\n\n```\n[[The Lamplit Quay]]\n```', targets);
		expect(r.text).toBe('At [[nt-quay]], near [[nt-abbey|the abbey]] and [[nt-abbey]]. \\[\\[Nowhere Town\\]\\] `[[The Lamplit Quay]]`\n\n![[nt-quay]]\n\n```\n[[The Lamplit Quay]]\n```');
		expect(r.unresolved).toEqual(['Nowhere Town']);
		const d = doc(r.text);
		expect(toMarkdown(d)).toContain('![[nt-quay]]');
		expect(refIds(d)).toEqual(['nt-quay', 'nt-abbey', 'nt-abbey', 'nt-quay']);
		expect(doc(toMarkdown(d))).toEqual(d);
	});

	it('saves title links from the editor and hides embeds and links a player cannot see', () => {
		const tide = camp('ninefold-tide');
		const gm = user('u-ines');
		expect(saveEntryText(data, tide, gm, 'nt-quay', '[TOC]\n\n## Harbour\n\nSee [[The Drowned Vault]].\n\n![[The Drowned Vault]]\n\n![[Mags Holloway]]\n\n### Night')).toBeNull();
		const quay = data.entries.find((e) => e.id === 'nt-quay')!;
		expect(refIds(quay.body)).toEqual(['nt-vault', 'nt-vault', 'nt-mags']);
		const asPlayer = renderDoc(data, user('u-dana'), tide, quay.body);
		expect(asPlayer.filter((b) => b.t === 'embed').map((b) => (b.t === 'embed' ? b.ref.id : ''))).toEqual(['nt-mags']); // the vault is GM only
		expect(JSON.stringify(asPlayer)).not.toContain('nt-vault');
		const toc = asPlayer.find((b) => b.t === 'toc');
		expect(toc && toc.t === 'toc' ? toc.items.map((h) => [h.level, h.text]) : null).toEqual([[2, 'Harbour'], [3, 'Night']]);
		const asGm = renderDoc(data, gm, tide, quay.body);
		expect(asGm.filter((b) => b.t === 'embed')).toHaveLength(2);
	});
});

describe('page history', () => {
	it('keeps the text before the first save, merges quick saves and restores as a new version', () => {
		const tide = camp('ninefold-tide');
		const gm = user('u-ines');
		const original = structuredClone(data.entries.find((e) => e.id === 'nt-quay')!.body);
		expect(saveEntryText(data, tide, gm, 'nt-quay', 'First draft.')).toBeNull();
		expect(saveEntryText(data, tide, gm, 'nt-quay', 'Second draft.')).toBeNull(); // same person, moments later
		let list = revisionsOf(data, 'nt-quay');
		expect(list.map((r) => [r.number, plainText(r.body)])).toEqual([
			[2, 'Second draft.'],
			[1, plainText(original)]
		]);
		const r = restoreRevision(tide, gm, 'nt-quay', list[1].id)!;
		expect(r.body).toEqual(original);
		list = revisionsOf(data, 'nt-quay');
		expect(list[0]).toMatchObject({ number: 3, restoredFrom: 1 });
		expect(list).toHaveLength(3);
		expect(validateLedger(data)).toEqual([]);
	});

	it('starts a new version for another author or after ten minutes, and keeps the newest 30', () => {
		const e = data.entries.find((x) => x.id === 'nt-quay')!;
		const t0 = Date.parse('2026-12-01T10:00:00Z');
		store.mutate((d) => {
			const x = d.entries.find((y) => y.id === e.id)!;
			for (let i = 0; i < 40; i++) {
				const before = { name: x.name, summary: x.summary, body: x.body, updatedAt: x.updatedAt, updatedBy: x.updatedBy };
				x.body = doc(`Edit ${i}`);
				recordRevision(d, before, x, i % 2 ? 'u-ines' : 'u-mira', { now: new Date(t0 + i * 60_000) });
				x.updatedBy = i % 2 ? 'u-ines' : 'u-mira';
			}
		});
		const list = revisionsOf(data, e.id);
		expect(list).toHaveLength(REVISIONS_KEPT);
		expect(plainText(list[0].body)).toBe('Edit 39');
	});

	it('diffs two texts line by line', () => {
		expect(diffLines('a\nb\nc', 'a\nc\nd')).toEqual([
			{ op: 'same', text: 'a' },
			{ op: 'del', text: 'b' },
			{ op: 'same', text: 'c' },
			{ op: 'add', text: 'd' }
		]);
	});
});

describe('page templates', () => {
	const tplForm = (fields: object[], extra: Record<string, string> = {}) => form({ name: 'Harbour NPC', kind: 'character', description: '', properties: JSON.stringify(fields), body: '## Appearance\n\n## Secrets', ...extra });
	const field = (name: string, type = 'text', more: object = {}) => ({ name, type, description: '', visibility: 'members', pinned: false, icon: '', min: '', max: '', defaultValue: '', formula: '', options: [], random: '', ...more });
	const propsOf = (id: string) => data.properties.filter((p) => p.entryId === id).sort((a, b) => a.order - b.order);

	it('creates pages from a template and keeps values through renames, new and removed fields', () => {
		const w = world(W);
		const input = readTemplateForm(data, w, tplForm([field('Vitals', 'section'), field('Trade'), field('Debt', 'number', { defaultValue: '0' })]));
		if ('error' in input) throw new Error(input.error);
		expect(input.fields.map((f) => f.key)).toEqual(['section-vitals', 'trade', 'debt']);
		const t = createTemplate(w, 'u-ines', input);

		const tide = camp('ninefold-tide');
		const fresh = readEntryForm(data, user('u-ines'), tide, form({ kind: 'character', name: 'Net-mender', role: 'npc', visibility: 'members', templateId: t.id }));
		if ('error' in fresh) throw new Error(fresh.error);
		const e = createEntry(tide, user('u-ines'), fresh);
		expect(e.templateId).toBe(t.id);
		expect(propsOf(e.id).map((p) => [p.name, p.fieldKey, p.value])).toEqual([['Vitals', 'section-vitals', null], ['Trade', 'trade', null], ['Debt', 'debt', 0]]);
		expect(plainText(e.body)).toBe('Appearance\n\nSecrets');
		store.mutate((d) => (d.properties.find((p) => p.entryId === e.id && p.fieldKey === 'trade')!.value = 'Nets'));

		// rename Trade, drop Debt, add Rumour
		const edit = readTemplateForm(data, w, tplForm([{ ...field('Vitals', 'section'), key: 'section-vitals' }, { ...field('Craft'), key: 'trade' }, field('Rumour')]), t);
		if ('error' in edit) throw new Error(edit.error);
		expect(updateTemplate(t.id, 'u-ines', edit)).toEqual({ pages: 1, added: 1, updated: 1 });
		const after = propsOf(e.id);
		expect(after.map((p) => [p.name, p.fieldKey, p.value])).toEqual([['Vitals', 'section-vitals', null], ['Craft', 'trade', 'Nets'], ['Rumour', 'rumour', null], ['Debt', 'debt', 0]]);
		const views = propertyViews(data, user('u-ines'), tide, data.entries.find((x) => x.id === e.id)!);
		const list = views.groups.flatMap((g) => g.items);
		expect(list.find((p) => p.name === 'Debt')?.kit).toBe('No longer in Harbour NPC');
		expect(list.find((p) => p.name === 'Craft')?.kit).toBe('Template: Harbour NPC');
		expect(validateLedger(data)).toEqual([]);
	});

	it('adopts fields a page already has, checks kind and world, and keeps used templates from deletion', () => {
		const w = world(W);
		const input = readTemplateForm(data, w, tplForm([field('Level', 'number')]));
		if ('error' in input) throw new Error(input.error);
		const t = createTemplate(w, 'u-ines', input);
		// Sabine has a Level property from a kit: it is adopted, not duplicated
		const before = propsOf('nt-sabine').length;
		expect(setPageTemplate(data, 'u-ines', 'nt-sabine', t.id)).toEqual({ added: 0 });
		expect(propsOf('nt-sabine')).toHaveLength(before);
		expect(propsOf('nt-sabine').find((p) => p.name === 'Level')).toMatchObject({ fieldKey: 'level', value: 4 });
		expect(setPageTemplate(data, 'u-ines', 'nt-quay', t.id)).toHaveProperty('error'); // a location
		expect(setPageTemplate(data, 'u-ines', 'ls-varga', t.id)).toHaveProperty('error'); // another world
		expect(deleteTemplate(data, t.id)).toHaveProperty('error');
		expect(readTemplateForm(data, w, tplForm([], { name: 'harbour npc' }))).toHaveProperty('error'); // name taken (any case)
		expect(validateLedger(data)).toEqual([]);
	});

	it('uses the directory default for new pages and copies kits', () => {
		const w = world(W);
		const kit = data.propertyKits.find((k) => k.campaignId === camp('ninefold-tide').id)!;
		const t = templateFromKit(data, w, 'u-ines', kit, 'character');
		expect(t.fields.map((f) => f.name)).toEqual(kit.properties.map((p) => p.name));
		const dir = data.directories.find((d) => d.worldId === W && d.defaultKind === 'character')!;
		store.mutate((d) => (d.directories.find((x) => x.id === dir.id)!.defaultTemplateId = t.id));
		const input = readWorldPageForm(data, w, form({ name: 'Lock-keeper', kind: 'character', scope: 'world', visibility: 'gm' }));
		if ('error' in input) throw new Error(input.error);
		const p = createWorldPage(data, w, 'u-ines', input);
		expect(data.entries.find((e) => e.id === p.id)!.templateId).toBe(t.id);
		const none = readWorldPageForm(data, w, form({ name: 'Plain', kind: 'character', templateId: 'none' }));
		if ('error' in none) throw new Error(none.error);
		const plain = createWorldPage(data, w, 'u-ines', none);
		expect(store.db().entries.find((e) => e.id === plain.id)!.templateId ?? null).toBeNull();
	});
});

describe('world search', () => {
	const ctxFor = (uid: string) => {
		const w = world(W);
		const u = user(uid);
		return worldCtx(data, u, w, worldRole(data, w, u)!);
	};

	it('finds words in names, text and fields, all words required, with a snippet', () => {
		const gm = ctxFor('u-ines');
		const r = worldSearch(gm, 'lamplit');
		expect(r.hits[0].ref.id).toBe('nt-quay');
		store.mutate((d) => (d.entries.find((e) => e.id === 'nt-abbey')!.body = doc('The bell-ropes are older than the abbey. Nobody counts the knots on the forty-first rope.')));
		const t = worldSearch(gm, 'knots rope');
		expect(t.hits.map((h) => h.ref.id)).toContain('nt-abbey');
		expect(t.hits.find((h) => h.ref.id === 'nt-abbey')!.snippet).toContain('knots');
		expect(worldSearch(gm, 'knots zeppelin').total).toBe(0);
		expect(worldSearch(gm, 'constitution').hits.map((h) => h.ref.id)).toContain('nt-sabine'); // a field name
	});

	it('never finds hidden pages, other worlds or GM secrets', () => {
		store.mutate((d) => (d.entries.find((e) => e.id === 'nt-quay')!.body = doc('Open text.\n\n:::secret\nThe smuggler-king sleeps here.\n:::')));
		const player = ctxFor('u-dana');
		expect(worldSearch(player, 'vault').hits.map((h) => h.ref.id)).not.toContain('nt-vault'); // GM only page
		expect(worldSearch(player, 'varga').total).toBe(0); // another world
		expect(worldSearch(player, 'smuggler-king').total).toBe(0);
		expect(worldSearch(ctxFor('u-ines'), 'smuggler-king').total).toBe(0); // secrets aren't searchable text at all
		expect(worldSearch(ctxFor('u-ines'), 'vault').hits.map((h) => h.ref.id)).toContain('nt-vault');
	});

	it('filters by kind, directory and scope', () => {
		const gm = ctxFor('u-ines');
		const all = worldSearch(gm, 'the');
		const locs = worldSearch(gm, 'the', { kind: 'location' });
		expect(locs.total).toBeGreaterThan(0);
		expect(locs.hits.every((h) => h.ref.kind === 'location')).toBe(true);
		expect(locs.total).toBeLessThan(all.total);
		const dir = data.directories.find((d) => d.worldId === W && d.defaultKind === 'faction')!;
		expect(worldSearch(gm, 'the', { directoryId: dir.id }).hits.every((h) => h.ref.kind === 'faction')).toBe(true);
		expect(worldSearch(gm, 'the', { scope: camp('ninefold-tide').id }).hits.every((h) => data.entries.find((e) => e.id === h.ref.id)!.campaignId)).toBe(true);
	});
});
