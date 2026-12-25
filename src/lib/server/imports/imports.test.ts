import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LedgerData, User } from '#lib/types';
import { createSeed } from '../seed';
import * as store from '../store';
import { configGrants } from '../config';
import { AGM_ROLE_ID, GM_ROLE_ID } from '../auth/roles-upgrade';
import { everyoneSeesDirectory } from '../access';
import { withPlayerPreview } from '../view-mode';
import { canImport } from './access';
import { importContext } from './context';
import { addChunk, beginImport, cancelImport, commitImport, sweepStages, STAGE_TTL_MS, stagedCount } from './commit';
import { rollbackImport, rollbackPreview } from './rollback';
import { readRunFile } from './files';
import { deletePreset, presetsOf, savePreset } from './presets';
import { CURRENT_VERSION, migrate } from '../migrations';
import { Checker } from '#lib/import/validate';
import { defaultOptions, type DraftRecord } from '#lib/import/records';

// Data import on the seed campaign (never production data): staging in
// batches, one-transaction commits, retries, permissions, duplicates,
// references between records, rollback with conflicts, files and presets.

let data: LedgerData;
let uploads: string;
const tide = () => store.db().campaigns.find((c) => c.slug === 'ninefold-tide')!;
const user = (id: string) => store.db().users.find((u) => u.id === id)!;
const GM = 'u-ines';
const AGM = 'u-mira';
const PLAYER = 'u-tibor';
let seq = 0;
const newId = () => `test-import-${(seq++).toString().padStart(4, '0')}`;

type TestRole = 'master' | 'gm' | 'agm' | 'player';
function setRole(id: string, role: TestRole) {
	const u = store.db().users.find((x) => x.id === id)!;
	u.accountType = role === 'master' ? 'master_user' : 'standard_user';
	u.roleIds = role === 'gm' ? [GM_ROLE_ID] : role === 'agm' ? [AGM_ROLE_ID] : [];
	u.status = 'active';
	const c = tide();
	if (!c.members.some((x) => x.userId === id)) c.members.push({ userId: id, role: 'player' });
}

type Rec = { rid?: string; row?: number; values: Record<string, string>; excluded?: boolean };

function run(viewer: User, destination: string, records: Rec[], opts: { decisions?: Record<string, unknown>; options?: Record<string, unknown>; confirm?: boolean; batch?: number; id?: string } = {}) {
	const importId = opts.id ?? newId();
	const c = tide();
	const ctx = importContext(store.db(), viewer, c, true);
	const fields = (key: string) => {
		const d = ctx.destinations.find((x) => x.key === key);
		return d ? new Set(d.fields.map((f) => f.key)) : null;
	};
	const begin = beginImport(c, viewer, { importId, destination, total: records.length, options: opts.options ?? {}, file: { name: 'test.csv', format: 'csv' }, mapping: { columns: {}, joiners: {}, defaults: {} }, columns: ['Name'] }, 50_000);
	if ('error' in begin) return { importId, begin };
	const list = records.map((r, i) => ({ rid: r.rid ?? `r${i + 1}`, row: r.row ?? i + 1, values: r.values, excluded: !!r.excluded }));
	const size = opts.batch ?? 500;
	for (let o = 0; o < list.length; o += size) {
		const res = addChunk(c, viewer, { importId, offset: o, records: list.slice(o, o + size), decisions: o === 0 ? (opts.decisions ?? {}) : {} }, fields);
		if ('error' in res) throw new Error(res.error);
	}
	return { importId, result: commitImport(c, viewer, { importId, confirmOverwrite: !!opts.confirm }) };
}

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	data.imports ??= [];
	data.importPresets ??= [];
	store.__setData(data);
	setRole(GM, 'gm');
	setRole(AGM, 'agm');
	setRole(PLAYER, 'player');
	// the seed world has seven top-level directories; leave room for new ones (Directory Manager limit is six)
	const roots = store.db().directories.filter((d) => d.worldId === tide().worldId && !d.parentId && !d.archivedAt);
	for (const d of roots.slice(3)) d.archivedAt = '2026-12-01T00:00:00.000Z';
	uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-import-'));
	process.env.UPLOAD_DIR = uploads;
});
afterEach(() => {
	store.__setData(null);
	delete process.env.UPLOAD_DIR;
	fs.rmSync(uploads, { recursive: true, force: true });
});

describe('permissions', () => {
	it('needs Import Data: the Master User and Game Masters have it, Assistant GMs when their role gets it, players never', () => {
		const c = tide();
		store.mutate(() => setRole('u-dana', 'master'));
		expect(canImport(user('u-dana'), c)).toBe(true);
		expect(canImport(user(GM), c)).toBe(true);
		expect(canImport(user(AGM), c)).toBe(false);
		expect(canImport(user(PLAYER), c)).toBe(false);
		withPlayerPreview([c.id], () => expect(canImport(user(GM), c)).toBe(false));
		store.mutate((d) => d.roles.find((r) => r.id === AGM_ROLE_ID)!.permissions.push('import_data'));
		expect(canImport(user(AGM), c)).toBe(true);
		expect(configGrants(store.db(), user(AGM), c).import).toBe(true);
		expect(configGrants(store.db(), user(PLAYER), c).import).toBe(false);
	});
});

describe('destinations', () => {
	it('are read from the campaign: kinds, presets, page templates with their fields, and mixed', () => {
		const ctx = importContext(store.db(), user(GM), tide(), true);
		const keys = ctx.destinations.map((d) => d.key);
		expect(keys).toEqual(expect.arrayContaining(['kind:character', 'kind:location', 'kind:faction', 'kind:article', 'kind:event', 'kind:session', 'mixed']));
		const tpl = store.db().templates.find((t) => t.worldId === tide().worldId && !t.archivedAt);
		if (tpl) {
			const d = ctx.destinations.find((x) => x.key === `template:${tpl.id}`)!;
			const own = tpl.fields.filter((f) => f.type !== 'section' && f.type !== 'formula');
			expect(d.fields.filter((f) => f.group === 'template').map((f) => f.label)).toEqual(own.map((f) => f.name));
		}
		expect(ctx.destinations.find((d) => d.key === 'kind:session')!.fields.filter((f) => f.required).map((f) => f.key)).toEqual(['name', 'number', 'playedOn']);
	});
});

describe('commit', () => {
	it('creates records in batches, in one change, GM-only by default, with directories and references', () => {
		const before = store.db().entries.length;
		const { result } = run(
			user(GM),
			'kind:location',
			[
				{ values: { name: 'Import Test Strip', externalId: 'tmp-strip', directory: 'World / Imported Places / Strip', summary: 'A test', body: 'Has [[Import Test Casino]].\n\nLine two "quoted" — ✓' } },
				{ values: { name: 'Import Test Casino', parent: 'tmp-strip', tags: 'Casino, casino, Trade', visibility: 'Players', directory: 'World / Imported Places / Strip' } },
				{ values: { name: 'Import Test Excluded' }, excluded: true }
			],
			{ batch: 1 }
		);
		expect(result).toHaveProperty('run');
		const r = (result as { run: import('#lib/types').ImportRun }).run;
		expect(r.counts).toMatchObject({ total: 3, created: 2, excluded: 1, directories: 2 });
		const d = store.db();
		expect(d.entries.length).toBe(before + 2);
		const strip = d.entries.find((e) => e.name === 'Import Test Strip')!;
		const casino = d.entries.find((e) => e.name === 'Import Test Casino')!;
		expect(strip.visibility).toBe('gm');
		expect(casino.visibility).toBe('members');
		expect(casino.parentId).toBe(strip.id);
		expect(casino.tags).toEqual(['Casino', 'Trade']);
		expect(strip.source).toEqual({ importId: r.id, externalId: 'tmp-strip' });
		// the [[link]] reached a record created by the same import
		expect(JSON.stringify(strip.body)).toContain(casino.id);
		const dir = d.directories.find((x) => x.id === strip.directoryId)!;
		expect(dir.name).toBe('Strip');
		expect(d.directories.find((x) => x.id === dir.parentId)!.name).toBe('Imported Places');
		// a directory holding a players' record is visible to players
		expect(everyoneSeesDirectory(dir.id)).toBe(true);
		// audit log in the established format
		const a = d.auditLog.at(-1)!;
		expect(a).toMatchObject({ action: 'import.completed', actorId: GM, actorRole: 'standard_user', targetName: 'test.csv' });
		// downloads were kept
		expect(readRunFile(r, 'refined')).toContain('Import Test Strip');
		expect(readRunFile(r, 'errors')).toContain('excluded');
	});

	it('refuses records with errors and writes nothing', () => {
		const before = JSON.stringify(store.db().entries);
		const { result } = run(user(GM), 'kind:session', [{ values: { name: 'S1', number: 'one', playedOn: '2026-01-01' } }, { values: { name: 'S2', number: '2', playedOn: '2026-01-08' } }]);
		expect(result).toMatchObject({ status: 422, problems: [{ row: 1 }] });
		expect(JSON.stringify(store.db().entries)).toBe(before);
		expect(store.db().imports.length).toBe(0);
	});

	it('is safe to retry: committing the same import twice returns the first result', () => {
		const { importId, result } = run(user(GM), 'kind:article', [{ values: { name: 'Retry Lore' } }]);
		expect(result && 'run' in result).toBe(true);
		const again = commitImport(tide(), user(GM), { importId, confirmOverwrite: false });
		expect(again).toMatchObject({ run: { id: importId } });
		const begin = beginImport(tide(), user(GM), { importId, total: 1, destination: 'kind:article' }, 100);
		expect(begin).toMatchObject({ done: { id: importId } });
		expect(store.db().entries.filter((e) => e.name === 'Retry Lore').length).toBe(1);
	});

	it('cancels an interrupted upload, and refuses a commit before every batch arrived', () => {
		const c = tide();
		const id = newId();
		beginImport(c, user(GM), { importId: id, destination: 'kind:article', total: 2 }, 100);
		const fields = () => new Set(['name']);
		addChunk(c, user(GM), { importId: id, offset: 0, records: [{ rid: 'r1', row: 1, values: { name: 'Half' } }] }, fields);
		expect(commitImport(c, user(GM), { importId: id, confirmOverwrite: false })).toMatchObject({ status: 400 });
		expect(cancelImport(c, user(GM), id)).toBe(true);
		expect(commitImport(c, user(GM), { importId: id, confirmOverwrite: false })).toMatchObject({ status: 410 });
		expect(store.db().entries.some((e) => e.name === 'Half')).toBe(false);
	});

	it('drops abandoned uploads after a while', () => {
		const c = tide();
		beginImport(c, user(GM), { importId: newId(), destination: 'kind:article', total: 1 }, 100);
		const n = stagedCount();
		sweepStages(Date.now() + STAGE_TTL_MS + 1);
		expect(stagedCount()).toBe(n - 1 >= 0 ? 0 : 0);
	});

	it('keeps another account from touching an import it did not start', () => {
		const c = tide();
		const id = newId();
		beginImport(c, user(GM), { importId: id, destination: 'kind:article', total: 1 }, 100);
		setRole('u-dana', 'gm');
		expect(addChunk(c, user('u-dana'), { importId: id, offset: 0, records: [] }, () => new Set(['name']))).toMatchObject({ status: 410 });
		expect(cancelImport(c, user('u-dana'), id)).toBe(false);
	});

	it('skips duplicates unless told otherwise, and updates only after explicit confirmation', () => {
		const existing = structuredClone(store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!);
		const skipped = run(user(GM), 'kind:location', [{ values: { name: existing.name, summary: 'Changed' } }]).result;
		expect(skipped).toMatchObject({ status: 400 }); // nothing left to import
		const decisions = { r1: { action: 'update', targetId: existing.id } };
		const unconfirmed = run(user(GM), 'kind:location', [{ values: { name: existing.name, summary: 'Changed' } }], { decisions }).result;
		expect(unconfirmed).toMatchObject({ status: 428 });
		const okRes = run(user(GM), 'kind:location', [{ values: { name: existing.name, summary: 'Changed' } }], { decisions, confirm: true }).result;
		expect(okRes).toHaveProperty('run');
		const ok = okRes as { run: import('#lib/types').ImportRun };
		expect(ok.run.counts.updated).toBe(1);
		const e = store.db().entries.find((x) => x.id === existing.id)!;
		expect(e.summary).toBe('Changed');
		expect(e.body).toEqual(existing.body); // fields not in the file stay
		expect(ok.run.items[0].before!.entry.summary).toBe(existing.summary);
	});

	it('merges only the chosen fields', () => {
		const existing = structuredClone(store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'faction' && !e.deletedAt)!);
		const r = run(user(GM), 'kind:faction', [{ values: { name: existing.name, summary: 'New summary', tags: 'Merged' } }], { decisions: { r1: { action: 'merge', targetId: existing.id, fields: ['tags'] } }, confirm: true }).result as { run: import('#lib/types').ImportRun };
		expect(r.run.counts.merged).toBe(1);
		const e = store.db().entries.find((x) => x.id === existing.id)!;
		expect(e.tags).toEqual(['Merged']);
		expect(e.summary).toBe(existing.summary);
	});

	it('creates relations between records of the same file, and stubs for references marked “create”', () => {
		const r = run(
			user(GM),
			'kind:character',
			[
				{ values: { name: 'Imp Ann', externalId: 'a', related: 'Ally: Imp Bob' } },
				{ values: { name: 'Imp Bob', externalId: 'b', affiliation: 'Imp Order' } }
			],
			{ options: { referenceFixes: { 'imp order': { action: 'create' } } } }
		).result as { run: import('#lib/types').ImportRun };
		const d = store.db();
		const ann = d.entries.find((e) => e.name === 'Imp Ann')!;
		const bob = d.entries.find((e) => e.name === 'Imp Bob')!;
		const order = d.entries.find((e) => e.name === 'Imp Order')!;
		expect(order.kind).toBe('faction');
		expect(bob.character?.affiliationId).toBe(order.id);
		expect(d.relations.some((x) => x.fromId === ann.id && x.toId === bob.id && x.label === 'Ally')).toBe(true);
		expect(r.run.items.find((i) => i.action === 'stub')?.entryId).toBe(order.id);
	});
});

describe('rollback', () => {
	it('removes created records, restores updated ones, and keeps records edited since unless included', () => {
		const target = structuredClone(store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!);
		const r = run(
			user(GM),
			'kind:location',
			[
				{ values: { name: 'RB One', directory: 'World / RB Dir' } },
				{ values: { name: 'RB Two', related: 'RB One' } },
				{ values: { name: target.name, summary: 'Imported summary' } }
			],
			{ decisions: { r3: { action: 'update', targetId: target.id } }, confirm: true }
		).result as { run: import('#lib/types').ImportRun };
		const id = r.run.id;
		// someone edits RB Two after the import
		store.mutate((d) => {
			const e = d.entries.find((x) => x.name === 'RB Two')!;
			e.summary = 'Edited by hand';
			e.updatedAt = new Date(Date.now() + 1000).toISOString();
		});
		const preview = rollbackPreview(store.db(), store.db().imports.find((x) => x.id === id)!);
		expect(preview).toMatchObject({ remove: 1, restore: 1, relations: 1, directories: 1 });
		expect(preview.conflicts.map((c) => c.name)).toEqual(['RB Two']);
		const res = rollbackImport(tide(), user(GM), id, new Set());
		expect(res).toMatchObject({ removed: 1, restored: 1, kept: 1, run: { status: 'partly-rolled-back' } });
		const d = store.db();
		expect(d.entries.find((e) => e.name === 'RB One')!.deletedAt).toBeTruthy();
		expect(d.entries.find((e) => e.name === 'RB Two')!.deletedAt).toBeFalsy();
		expect(d.entries.find((e) => e.id === target.id)!.summary).toBe(target.summary);
		// the relation hangs on a kept record, so it stays
		expect(d.relations.some((x) => r.run.createdRelationIds.includes(x.id))).toBe(true);
		// the empty directory it created is gone
		expect(d.directories.some((x) => x.name === 'RB Dir')).toBe(false);
		expect(d.auditLog.at(-1)).toMatchObject({ action: 'import.partly-rolled-back', actorRole: 'standard_user' });
		// include the conflict explicitly
		const rest = rollbackImport(tide(), user(GM), id, new Set([d.entries.find((e) => e.name === 'RB Two')!.id]));
		expect(rest).toMatchObject({ removed: 1, run: { status: 'rolled-back' } });
		expect(store.db().relations.some((x) => r.run.createdRelationIds.includes(x.id))).toBe(false);
		expect(rollbackImport(tide(), user(GM), id, new Set())).toMatchObject({ error: expect.stringMatching(/already/) });
	});

	it('treats a field value or GM note changed since the import as an edit, though updatedAt did not move', () => {
		const targets = store.db().entries.filter((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt).slice(0, 2).map((e) => structuredClone(e));
		const r = run(
			user(GM),
			'kind:location',
			targets.map((t) => ({ values: { name: t.name, summary: 'Imported summary' } })),
			{ decisions: { r1: { action: 'update', targetId: targets[0].id }, r2: { action: 'update', targetId: targets[1].id } }, confirm: true }
		).result as { run: import('#lib/types').ImportRun };
		expect(r.run.items.every((i) => typeof i.extras === 'string')).toBe(true);
		// after the import: a GM note on the first and a field on the second, without touching updatedAt
		store.mutate((d) => {
			const n = d.gmNotes.find((g) => g.entryId === targets[0].id);
			if (n) n.text = 'Written after the import';
			else d.gmNotes.push({ entryId: targets[0].id, text: 'Written after the import' });
			d.properties.push({ ...structuredClone(d.properties[0]), id: 'prop-after-import', entryId: targets[1].id, fieldKey: null, value: 'later' });
		});
		const preview = rollbackPreview(store.db(), store.db().imports.find((x) => x.id === r.run.id)!);
		expect(preview.conflicts.map((c) => c.entryId).sort()).toEqual(targets.map((t) => t.id).sort());
		const res = rollbackImport(tide(), user(GM), r.run.id, new Set());
		expect(res).toMatchObject({ kept: 2, restored: 0 });
		expect(store.db().gmNotes.find((g) => g.entryId === targets[0].id)!.text).toBe('Written after the import');
		expect(store.db().properties.some((p) => p.id === 'prop-after-import')).toBe(true);
	});

	it('still rolls back imports recorded before field fingerprints existed', () => {
		const target = structuredClone(store.db().entries.find((e) => e.worldId === tide().worldId && e.kind === 'location' && !e.deletedAt)!);
		const r = run(user(GM), 'kind:location', [{ values: { name: target.name, summary: 'Imported summary' } }], { decisions: { r1: { action: 'update', targetId: target.id } }, confirm: true }).result as {
			run: import('#lib/types').ImportRun;
		};
		store.mutate((d) => {
			for (const it of d.imports.find((x) => x.id === r.run.id)!.items) delete it.extras;
		});
		expect(rollbackImport(tide(), user(GM), r.run.id, new Set())).toMatchObject({ restored: 1, kept: 0 });
		expect(store.db().entries.find((e) => e.id === target.id)!.summary).toBe(target.summary);
	});
});

describe('presets', () => {
	it('saves, replaces by name and deletes mappings', () => {
		const m = { columns: { Title: { field: 'name' } }, joiners: {}, defaults: {} };
		const a = savePreset(tide(), user(GM), 'Obsidian notes', 'kind:article', m) as { id: string };
		const b = savePreset(tide(), user(GM), 'obsidian NOTES', 'kind:location', m) as { id: string };
		expect(b.id).toBe(a.id);
		expect(presetsOf(store.db(), tide())).toMatchObject([{ name: 'obsidian NOTES', destinationKey: 'kind:location' }]);
		expect(savePreset(tide(), user(GM), '  ', 'x', m)).toMatchObject({ error: expect.any(String) });
		expect(deletePreset(tide(), a.id)).toBe(true);
		expect(presetsOf(store.db(), tide())).toEqual([]);
	});
});

describe('data version 17', () => {
	it('adds empty import tables and changes nothing else', () => {
		const raw = { ...structuredClone(data), version: 16 } as unknown as Record<string, unknown> & { version: number };
		delete raw.imports;
		delete raw.importPresets;
		const up = migrate(raw)!.data;
		expect(CURRENT_VERSION).toBeGreaterThanOrEqual(17);
		expect(up.version).toBe(CURRENT_VERSION);
		expect(up.imports).toEqual([]);
		expect(up.importPresets).toEqual([]);
		expect(up.entries).toEqual(data.entries);
	});
});

describe('large imports', () => {
	it('imports 5,000 records in one commit', () => {
		const records = Array.from({ length: 5000 }, (_, i) => ({ values: { name: `Bulk ${i}`, tags: 'Bulk', body: `Line ${i}\nwith "quotes", commas; and ✓` } }));
		const t0 = performance.now();
		const r = run(user(GM), 'kind:article', records).result as { run: import('#lib/types').ImportRun };
		const ms = performance.now() - t0;
		expect(r.run.counts.created).toBe(5000);
		expect(new Set(store.db().entries.filter((e) => e.name.startsWith('Bulk ')).map((e) => e.slug)).size).toBe(5000);
		expect(ms).toBeLessThan(30_000);
	});

	it('resolves [[links]] in 10,000 bodies without slowing down per record', () => {
		const n = 10_000;
		const records = Array.from({ length: n }, (_, i) => ({ values: { name: `Linked ${i}`, body: `See [[Linked ${(i + 7) % n}]] and [[Nobody ${i}]].` } }));
		const t0 = performance.now();
		const r = run(user(GM), 'kind:article', records).result as { run: import('#lib/types').ImportRun };
		const ms = performance.now() - t0;
		expect(r.run.counts.created).toBe(n);
		const byName = new Map(store.db().entries.filter((e) => e.name.startsWith('Linked ')).map((e) => [e.name, e]));
		const body = JSON.stringify(byName.get('Linked 3')!.body);
		expect(body).toContain(byName.get('Linked 10')!.id);
		expect(body).toContain('[[Nobody 3]]');
		// was about 60 s when every body rebuilt the title index
		expect(ms).toBeLessThan(15_000);
	});
});

describe('unique identifiers and ((Name)) links', () => {
	const checker = () => {
		const ctx = importContext(store.db(), user(GM), tide(), true);
		return new Checker(ctx, ctx.destinations.find((d) => d.key === 'kind:location')!, defaultOptions());
	};
	const draft = (values: Record<string, string>, i = 0) => ({ rid: `r${i + 1}`, row: i + 1, values, original: values, excluded: false }) as unknown as DraftRecord;

	it('takes a record’s identifier, or makes one from the name, and links ((Name)) to new and existing entries', () => {
		const { result } = run(user(GM), 'kind:location', [{ values: { name: 'The Red Olive Grove', identifier: 'Red-Olive Grove', body: 'Near ((Cinder Harbor)) and ((The Lamplit Quay)).' } }, { values: { name: 'Cinder Harbor', body: 'Old [[The Red Olive Grove]] link.' } }]);
		expect(result).toHaveProperty('run');
		const d = store.db();
		const grove = d.entries.find((e) => e.name === 'The Red Olive Grove')!;
		const harbor = d.entries.find((e) => e.name === 'Cinder Harbor')!;
		expect(grove.slug).toBe('red_olive_grove');
		expect(harbor.slug).toBe('cinder_harbor');
		expect(JSON.stringify(grove.body)).toContain(harbor.id);
		expect(JSON.stringify(grove.body)).toContain('nt-quay');
		expect(JSON.stringify(harbor.body)).toContain(grove.id);
	});

	it('reports duplicate identifiers and ambiguous or unknown links when checking', () => {
		const c = checker();
		const records = [draft({ name: 'One', identifier: 'lamplit_quay' }, 0), draft({ name: 'Two', identifier: 'twin' }, 1), draft({ name: 'Three', identifier: 'twin', body: 'See ((Two)), ((Same)) and ((Nobody Here)).' }, 2), draft({ name: 'Same', identifier: 'same_1' }, 3), draft({ name: 'Same', identifier: 'same_2' }, 4)];
		c.setRecords(records);
		// an existing entry's identifier: a duplicate to decide on, with a warning
		expect(c.duplicates(records[0])?.existing[0]).toMatchObject({ reason: 'identifier', record: { id: 'nt-quay' } });
		expect(c.issues(records[0]).map((i) => i.code)).toContain('identifier.duplicate');
		// the same identifier twice in the file: the later row is an error
		expect(c.issues(records[1]).map((i) => i.code)).not.toContain('identifier.duplicate-file');
		const three = c.issues(records[2]);
		expect(three.find((i) => i.code === 'identifier.duplicate-file')?.message).toBe("An entry with the unique identifier 'twin' is already in this file (row 2). Please choose a different identifier.");
		expect(three.find((i) => i.code === 'link.ambiguous')?.message).toContain('same_1');
		expect(three.find((i) => i.code === 'link.missing')?.message).toContain('Nobody Here');
		// identifiers are tidied, with a fix
		const tidy = c.issues(draft({ name: 'Four', identifier: 'Four Winds' }, 5)).find((i) => i.code === 'identifier.tidied');
		expect(tidy?.fix?.value).toBe('four_winds');
	});
});
