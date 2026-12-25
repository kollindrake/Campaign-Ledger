import { applyKit } from '#lib/properties';
import { docFromShorthand } from '#lib/richtext';
import { suggestIdentifier, uniqueIdentifier } from '#lib/identifier';
import { uniqueSlug } from '#lib/slug';
import { toCampaignDay } from '#lib/calendar';
import { resolveTitleLinks, titleIndex } from '#lib/wikilinks';
import type { Campaign, Directory, Entry, EntryKind, EntryProperty, GmNote, ImportRun, ImportRunItem, LedgerData, PageTemplate, Relation, User } from '#lib/types';
import { finalize, type FinalRecord } from '#lib/import/finalize';
import { Checker, type Issue, type RefResolution } from '#lib/import/validate';
import { defaultOptions, type Decision, type DraftRecord, type ImportOptions } from '#lib/import/records';
import { readMapping } from '#lib/import/mapping';
import { normName, parseBoolean, parseNumber } from '#lib/import/values';
import type { ImportDestination } from '#lib/import/schema';
import { inScope, may, mayAnywhere } from '../access';
import { audit } from '../auth/accounts';
import { accountType } from '../auth/roles';
import { newDirectoryPermissions } from '../directories';
import { canImportInto, canImportOver } from './access';
import { childDirectories } from '../directories';
import { entryEvent } from '../entries';
import { defaultDirectoryFor, placeNewPage } from '../pages';
import { newId } from '../relations';
import { recordRevision } from '../revisions';
import { db, mutate } from '../store';
import { defaultTemplateFor } from '../templates';
import { emit } from '../webhooks';
import { emptyDoc } from '../worldify';
import { importContext } from './context';
import { writeRunFiles } from './files';
import { ledgerIndex } from './rollback';

// Committing an import. The wizard sends its records to a staging area in
// batches (begin, chunk…, commit); nothing touches the ledger until commit.
// Commit checks every record again with a fresh view of the campaign, plans
// every write without changing anything, and then applies the plan in ONE
// mutate, which the store saves as one PostgreSQL transaction: an import is
// written completely or not at all. The import id comes from the browser and
// makes retries safe: committing the same id twice returns the first result.

// ---------- staging ----------

interface Stage {
	id: string;
	campaignId: string;
	actorId: string;
	createdAt: number;
	touchedAt: number;
	destinationKey: string;
	options: ImportOptions;
	expected: number;
	records: DraftRecord[];
	decisions: Record<string, Decision>;
	file: { name: string; format: string };
	mapping: unknown;
	columns: string[];
	committing: boolean;
}

const stages = new Map<string, Stage>();
/** abandoned uploads are dropped after this long */
export const STAGE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_STAGES = 50;

export function sweepStages(now = Date.now()) {
	for (const [id, s] of stages) if (now - s.touchedAt > STAGE_TTL_MS) stages.delete(id);
}

export const stagedCount = () => stages.size;

const ID_RE = /^[a-z0-9-]{8,64}$/i;
type Result<T> = T | { error: string; status?: number };

function readOptions(raw: unknown): ImportOptions {
	const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const d = defaultOptions();
	const fixes = <T>(v: unknown, ok: (x: Record<string, unknown>) => T | null): Record<string, T> => {
		const out: Record<string, T> = {};
		if (v && typeof v === 'object')
			for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 5000)) {
				const fx = x && typeof x === 'object' ? ok(x as Record<string, unknown>) : null;
				if (fx) out[k.slice(0, 400)] = fx;
			}
		return out;
	};
	return {
		visibility: o.visibility === 'members' ? 'members' : 'gm',
		scope: o.scope === 'world' || o.scope === 'campaign' ? o.scope : null,
		createDirectories: o.createDirectories !== false,
		defaultDirectoryId: o.defaultDirectoryId === null ? null : typeof o.defaultDirectoryId === 'string' && o.defaultDirectoryId !== 'auto' ? o.defaultDirectoryId.slice(0, 80) : 'auto',
		dayFirst: o.dayFirst === true,
		directoryFixes: fixes(o.directoryFixes, (x) =>
			x.action === 'match' && typeof x.id === 'string' ? { action: 'match', id: x.id } : x.action === 'create' || x.action === 'remove' ? { action: x.action } : null
		),
		referenceFixes: fixes(o.referenceFixes, (x) =>
			x.action === 'match' && typeof x.id === 'string' ? { action: 'match', id: x.id } : x.action === 'create' || x.action === 'remove' || x.action === 'later' ? { action: x.action } : null
		)
	} as ImportOptions;
	void d;
}

function readRecord(raw: unknown, fields: Set<string>): DraftRecord | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.rid !== 'string' || r.rid.length > 40) return null;
	const values: Record<string, string> = {};
	if (r.values && typeof r.values === 'object')
		for (const [k, v] of Object.entries(r.values as Record<string, unknown>)) if (fields.has(k) && typeof v === 'string') values[k] = v.slice(0, 60_000);
	return { rid: r.rid, row: Number.isInteger(r.row) ? Math.max(0, Number(r.row)) : 0, values, original: {}, excluded: r.excluded === true };
}

function readDecision(raw: unknown): Decision | null {
	if (!raw || typeof raw !== 'object') return null;
	const d = raw as Record<string, unknown>;
	const actions = ['skip', 'create', 'update', 'merge', 'rename', 'manual'];
	if (typeof d.action !== 'string' || !actions.includes(d.action)) return null;
	return {
		action: d.action as Decision['action'],
		targetId: typeof d.targetId === 'string' ? d.targetId.slice(0, 80) : undefined,
		fields: Array.isArray(d.fields) ? d.fields.filter((x): x is string => typeof x === 'string').slice(0, 200) : undefined,
		name: typeof d.name === 'string' ? d.name.slice(0, 200) : undefined
	};
}

export function beginImport(
	campaign: Campaign,
	viewer: User,
	body: Record<string, unknown>,
	maxRecords: number
): Result<{ ok: true } | { done: ImportRun }> {
	sweepStages();
	const id = String(body.importId ?? '');
	if (!ID_RE.test(id)) return { error: 'Missing import id.', status: 400 };
	const done = db().imports.find((r) => r.id === id);
	if (done) return done.campaignId === campaign.id ? { done } : { error: 'Not found', status: 404 };
	const existing = stages.get(id);
	if (existing && (existing.campaignId !== campaign.id || existing.actorId !== viewer.id)) return { error: 'Not found', status: 404 };
	const expected = Number(body.total);
	if (!Number.isInteger(expected) || expected < 1) return { error: 'There are no records to import.', status: 400 };
	if (expected > maxRecords) return { error: `Imports are limited to ${maxRecords.toLocaleString('en')} records. Split the file.`, status: 413 };
	if (!existing && [...stages.values()].filter((s) => s.actorId === viewer.id).length >= 5) return { error: 'You have too many imports in progress. Finish or cancel one first.', status: 429 };
	if (!existing && stages.size >= MAX_STAGES) return { error: 'The server is busy with other imports. Try again in a few minutes.', status: 503 };
	const file = (body.file ?? {}) as Record<string, unknown>;
	stages.set(id, {
		id,
		campaignId: campaign.id,
		actorId: viewer.id,
		createdAt: existing?.createdAt ?? Date.now(),
		touchedAt: Date.now(),
		destinationKey: String(body.destination ?? '').slice(0, 120),
		options: readOptions(body.options),
		expected,
		// a retried begin starts the upload again
		records: [],
		decisions: {},
		file: { name: String(file.name ?? 'import').slice(0, 200), format: String(file.format ?? '').slice(0, 30) },
		mapping: readMapping(body.mapping),
		columns: Array.isArray(body.columns) ? body.columns.filter((c): c is string => typeof c === 'string').slice(0, 500).map((c) => c.slice(0, 200)) : [],
		committing: false
	});
	return { ok: true };
}

export function addChunk(campaign: Campaign, viewer: User, body: Record<string, unknown>, fieldKeys: (key: string) => Set<string> | null): Result<{ received: number }> {
	const s = stages.get(String(body.importId ?? ''));
	if (!s || s.campaignId !== campaign.id || s.actorId !== viewer.id) return { error: 'This import was cancelled or expired. Start the import again.', status: 410 };
	if (s.committing) return { error: 'This import is already being committed.', status: 409 };
	const fields = fieldKeys(s.destinationKey);
	if (!fields) return { error: 'That destination is no longer available.', status: 400 };
	const offset = Number(body.offset);
	const list = Array.isArray(body.records) ? body.records : [];
	if (!Number.isInteger(offset) || offset < 0 || offset > s.records.length) return { error: 'Batches arrived out of order.', status: 400 };
	if (offset + list.length > s.expected) return { error: 'More records arrived than announced.', status: 400 };
	const read = list.map((r) => readRecord(r, fields));
	if (read.some((r) => !r)) return { error: 'A record in this batch is malformed.', status: 400 };
	// a retried batch replaces what it sent before
	s.records.splice(offset, list.length, ...(read as DraftRecord[]));
	if (body.decisions && typeof body.decisions === 'object')
		for (const [rid, d] of Object.entries(body.decisions as Record<string, unknown>)) {
			const dec = readDecision(d);
			if (dec) s.decisions[rid.slice(0, 40)] = dec;
		}
	s.touchedAt = Date.now();
	return { received: s.records.length };
}

export function cancelImport(campaign: Campaign, viewer: User, id: string): boolean {
	const s = stages.get(id);
	if (!s || s.campaignId !== campaign.id || s.actorId !== viewer.id || s.committing) return false;
	stages.delete(id);
	return true;
}

// ---------- planning ----------

export interface CommitProblem {
	row: number;
	name: string;
	issues: Issue[];
}

const md = (s: string) => s;

/** A new page's template fields, as syncPage gives a fresh page (pure). */
function templateProperties(t: PageTemplate, e: Entry, actorId: string, now: string): EntryProperty[] {
	let order = 0;
	return t.fields.map((f) => {
		const fresh = applyKit([], { id: t.id, properties: [f] }, { replace: false, makeId: () => newId('prop'), base: { worldId: e.worldId, campaignId: e.campaignId, entryId: e.id, updatedAt: now, updatedBy: actorId } }).properties[0];
		const { key: _key, ...cfg } = f;
		return { ...fresh, ...cfg, options: [...f.options], value: fresh.value, kitId: null, fieldKey: f.key, order: order++ } as EntryProperty;
	});
}

function propertyText(p: EntryProperty, text: string): EntryProperty['value'] | undefined {
	switch (p.type) {
		case 'number':
			return parseNumber(text) ?? undefined;
		case 'checkbox': {
			const b = parseBoolean(text);
			return b === null ? undefined : b;
		}
		case 'dropdown':
			return p.options.find((o) => o === text) ?? p.options.find((o) => o.toLocaleLowerCase() === text.toLocaleLowerCase());
		case 'section':
		case 'formula':
			return undefined;
		case 'random':
			return parseNumber(text) ?? text.slice(0, 500);
		case 'paragraph':
			return text.slice(0, 5000);
		default:
			return text.slice(0, 500);
	}
}

export interface CommitInput {
	importId: string;
	confirmOverwrite: boolean;
}

/** Commit a staged import. Returns the run, or an error (nothing written). */
export function commitImport(campaign: Campaign, viewer: User, input: CommitInput): Result<{ run: ImportRun }> | { error: string; status: number; problems: CommitProblem[] } {
	const already = db().imports.find((r) => r.id === input.importId);
	if (already) return already.campaignId === campaign.id ? { run: already } : { error: 'Not found', status: 404 };
	const s = stages.get(input.importId);
	if (!s || s.campaignId !== campaign.id || s.actorId !== viewer.id) return { error: 'This import was cancelled or expired. Start the import again.', status: 410 };
	if (s.committing) return { error: 'This import is already being committed.', status: 409 };
	if (s.records.length !== s.expected) return { error: `Only ${s.records.length} of ${s.expected} records arrived. Try again.`, status: 400 };
	s.committing = true;
	try {
		return commitStage(campaign, viewer, s, input.confirmOverwrite);
	} finally {
		s.committing = false;
	}
}

function commitStage(campaign: Campaign, viewer: User, s: Stage, confirmOverwrite: boolean): Result<{ run: ImportRun }> | { error: string; status: number; problems: CommitProblem[] } {
	const t0 = Date.now();
	const startedAt = new Date(s.createdAt).toISOString();
	const data = db();
	const ctx = importContext(data, viewer, campaign, mayAnywhere(viewer, campaign, 'manage_directories'));
	const dest = ctx.destinations.find((d) => d.key === s.destinationKey);
	if (!dest) return { error: 'That destination is no longer available.', status: 400, problems: [] };
	const checker = new Checker(ctx, dest, s.options);
	checker.setRecords(s.records);

	// 1. check every record again
	const problems: CommitProblem[] = [];
	const finals: FinalRecord[] = [];
	let skipped = 0;
	let excluded = 0;
	let failed = 0;
	for (const r of s.records) {
		const fin = finalize(checker, r, s.decisions[r.rid]);
		if (fin.action === 'error') {
			problems.push({ row: r.row, name: r.values.name ?? '', issues: checker.issues(r).filter((i) => i.level === 'error') });
			continue;
		}
		if (fin.action === 'excluded') {
			excluded++;
			if (checker.issues({ ...r, excluded: false }).some((i) => i.level === 'error')) failed++;
			continue;
		}
		if (fin.action === 'skip') {
			skipped++;
			continue;
		}
		finals.push(fin as FinalRecord);
	}
	if (problems.length)
		return {
			error: `${problems.length.toLocaleString('en')} record${problems.length === 1 ? ' has' : 's have'} errors. Correct or exclude ${problems.length === 1 ? 'it' : 'them'} before importing.`,
			status: 422,
			problems: problems.slice(0, 200)
		};
	const overwrites = finals.filter((f) => f.action === 'update' || f.action === 'merge');
	for (const f of overwrites) {
		const target = data.entries.find((e) => e.id === f.targetId && inScope(e, campaign) && !e.deletedAt);
		if (!target || !canImportOver(viewer, campaign, target))
			return { error: `Record ${f.row} (“${f.name}”) points at an entry that no longer exists. Choose again.`, status: 409, problems: [] };
	}
	if (overwrites.length && !confirmOverwrite) return { error: `Confirm that ${overwrites.length} existing record${overwrites.length === 1 ? '' : 's'} will be changed.`, status: 428, problems: [] };
	if (!finals.length) return { error: 'Nothing to import: every record is skipped or excluded.', status: 400, problems: [] };

	// 2. plan every write (nothing is changed yet)
	const plan = planWrites(data, campaign, viewer, dest, s, checker, finals);

	const blocked = planBlocked(viewer, campaign, plan);
	if (blocked) return { error: blocked, status: 403, problems: [] };

	// 3. apply in one change (one transaction)
	const now = plan.now;
	const counts = {
		total: s.records.length,
		created: finals.filter((f) => f.action === 'create').length,
		updated: finals.filter((f) => f.action === 'update').length,
		merged: finals.filter((f) => f.action === 'merge').length,
		skipped,
		failed,
		excluded,
		directories: plan.directories.length,
		relations: plan.relations.length
	};
	const run: ImportRun = {
		id: s.id,
		campaignId: campaign.id,
		worldId: campaign.worldId,
		startedAt,
		finishedAt: now,
		durationMs: Date.now() - t0 + Math.max(0, t0 - s.createdAt),
		actorId: viewer.id,
		actorName: viewer.name || viewer.handle,
		actorRole: accountType(data, viewer),
		fileName: s.file.name,
		format: s.file.format,
		destination: { key: dest.key, label: dest.label, kind: dest.kind, templateId: dest.templateId },
		options: { visibility: s.options.visibility, duplicates: 'skip unless chosen', createDirectories: s.options.createDirectories },
		counts,
		status: failed > 0 ? 'completed-with-errors' : 'completed',
		mapping: s.mapping,
		columns: s.columns,
		items: plan.items,
		createdDirectoryIds: plan.directories.map((d) => d.id),
		createdRelationIds: plan.relations.map((r) => r.id),
		unresolved: plan.unresolved.slice(0, 2000),
		files: false
	};
	mutate((d) => {
		const saved = { entries: d.entries.slice(), directories: d.directories.slice(), properties: d.properties.slice(), gmNotes: d.gmNotes.slice(), relations: d.relations.slice(), revisions: d.revisions.slice() };
		const restoreUpdated = plan.updates.map((u) => ({ e: u.target, copy: structuredClone(u.target) }));
		try {
			d.directories.push(...plan.directories);
			d.entries.push(...plan.created);
			for (const u of plan.updates) {
				const before = { name: u.target.name, summary: u.target.summary, body: u.target.body, updatedAt: u.target.updatedAt, updatedBy: u.target.updatedBy };
				Object.assign(u.target, u.patch);
				recordRevision(d, before, u.target, viewer.id);
			}
			const dropProps = new Set(plan.replacedPropertyIds);
			if (dropProps.size) d.properties = d.properties.filter((p) => !dropProps.has(p.id));
			d.properties.push(...plan.properties);
			for (const n of plan.gmNotes) {
				const i = d.gmNotes.findIndex((g) => g.entryId === n.entryId);
				if (i >= 0) d.gmNotes[i] = n;
				else d.gmNotes.push(n);
			}
			d.relations.push(...plan.relations);
			// the stamp tells a later rollback whether someone edited the record since
			const ix = ledgerIndex(d);
			for (const it of run.items) {
				it.stamp = ix.entries.get(it.entryId)?.updatedAt ?? now;
				it.extras = ix.extras(it.entryId);
			}
			d.imports.push(run);
			audit(d, {
				actor: viewer,
				action: 'import.completed',
				targetName: s.file.name,
				detail: `${dest.label}: ${counts.created} created, ${counts.updated + counts.merged} updated, ${counts.skipped} skipped, ${counts.excluded} excluded`
			});
		} catch (e) {
			// leave memory exactly as it was; nothing is saved
			Object.assign(d, saved);
			for (const r of restoreUpdated) Object.assign(r.e, r.copy);
			d.imports = d.imports.filter((x) => x.id !== run.id);
			throw e;
		}
	});
	stages.delete(s.id);

	// downloads: the refined dataset and the error report (best effort, outside the transaction)
	try {
		writeRunFiles(run, dest, s.records, checker, s.decisions);
		mutate((d) => {
			const r = d.imports.find((x) => x.id === run.id);
			if (r) r.files = true;
		});
		run.files = true;
	} catch (e) {
		console.error('[import] could not keep the import files', e);
	}
	if (counts.created + counts.updated + counts.merged <= 100)
		for (const e of [...plan.created, ...plan.updates.map((u) => u.target)])
			emit({ campaignId: campaign.id, event: plan.createdIds.has(e.id) ? 'entry.created' : 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, e) });
	return { run: structuredClone(db().imports.find((r) => r.id === run.id) ?? run) };
}

/** Where the plan would write that this viewer may not, or null. */
function planBlocked(viewer: User, campaign: Campaign, plan: Plan): string | null {
	const made = new Map(plan.directories.map((d) => [d.id, d]));
	for (const d of plan.directories)
		if (!(d.parentId && made.has(d.parentId)) && !(d.parentId ? may(viewer, campaign, 'manage_directories', d.parentId) : may(viewer, campaign, 'manage_directories'))) return `You can’t create the directory “${d.name}” there. Choose existing directories instead.`;
	// a new directory follows the one it is made in
	const real = (id: string | null): string | null => {
		let cur = id;
		while (cur && made.has(cur)) cur = made.get(cur)!.parentId;
		return cur;
	};
	const moved = plan.updates.filter((u) => u.patch.directoryId !== undefined && u.patch.directoryId !== u.target.directoryId).map((u) => u.patch.directoryId ?? null);
	const places = new Set([...plan.created.map((e) => real(e.directoryId)), ...moved.map(real)]);
	for (const id of places) if (!canImportInto(viewer, campaign, id)) return id ? 'Some records would go into a directory you can’t import into. Choose another directory for them.' : 'You can’t add entries outside a directory. Choose a directory for every record.';
	return null;
}

interface Plan {
	now: string;
	directories: Directory[];
	created: Entry[];
	createdIds: Set<string>;
	updates: { target: Entry; patch: Partial<Entry> }[];
	properties: EntryProperty[];
	replacedPropertyIds: string[];
	gmNotes: GmNote[];
	relations: Relation[];
	items: ImportRunItem[];
	unresolved: ImportRun['unresolved'];
}

function planWrites(data: LedgerData, campaign: Campaign, viewer: User, dest: ImportDestination, s: Stage, checker: Checker, finals: FinalRecord[]): Plan {
	const now = new Date().toISOString();
	const worldId = campaign.worldId;
	const plan: Plan = { now, directories: [], created: [], createdIds: new Set(), updates: [], properties: [], replacedPropertyIds: [], gmNotes: [], relations: [], items: [], unresolved: [] };

	// directories, parents first; visible to players only when a record in them is
	const dirByKey = new Map<string, string>();
	const dirSlugs = new Set(data.directories.filter((d) => d.worldId === worldId).map((d) => d.slug));
	const nextOrder = new Map<string | null, number>();
	const memberDirs = new Set<string>();
	for (const f of finals) if (f.directory.status === 'create' && f.visibility === 'members') memberDirs.add(f.directory.key);
	for (const p of checker.plannedDirectories()) {
		let parentId = p.parentId;
		let key = parentId ? `id:${parentId}` : 'root';
		const segments = p.missing;
		for (const name of segments) {
			key = `${key}/${normName(name)}`;
			const known = dirByKey.get(key);
			if (known) {
				parentId = known;
				continue;
			}
			const order = nextOrder.get(parentId) ?? childDirectories(data, worldId, parentId, true).reduce((m, d) => Math.max(m, d.order), -1) + 1;
			nextOrder.set(parentId, order + 1);
			const slug = uniqueSlug(name, (x) => dirSlugs.has(x));
			dirSlugs.add(slug);
			const dir: Directory = {
				id: `d-${crypto.randomUUID().slice(0, 8)}`,
				worldId,
				parentId,
				name: name.slice(0, 80),
				slug,
				icon: 'folder',
				color: null,
				description: '',
				landing: emptyDoc(),
				showIndex: true,
				sort: 'name',
				order,
				defaultKind: null,
				permissions: newDirectoryPermissions(data, parentId, !(memberDirs.has(p.key) || s.options.visibility === 'members'), plan.directories),
				archivedAt: null,
				createdAt: now,
				updatedAt: now,
				updatedBy: viewer.id
			};
			plan.directories.push(dir);
			dirByKey.set(key, dir.id);
			parentId = dir.id;
		}
		dirByKey.set(`plan:${p.key}`, parentId!);
	}
	const directoryFor = (f: FinalRecord): string | null | undefined => {
		const d = f.directory;
		if (d.status === 'existing') return d.id;
		if (d.status === 'create') return dirByKey.get(`plan:${d.key}`) ?? undefined;
		const chosen = s.options.defaultDirectoryId;
		if (chosen === null) return null;
		if (chosen !== 'auto' && data.directories.some((x) => x.id === chosen && x.worldId === worldId && !x.archivedAt)) return chosen;
		return dest.defaultDirectoryId ?? undefined;
	};

	// slugs: unique across the world and this import
	const slugs = new Set(data.entries.filter((e) => e.worldId === worldId).map((e) => e.slug));
	const view = { ...data, entries: [] as Entry[] } as LedgerData;
	const place = (kind: EntryKind, name: string, character: Entry['character'], scope: FinalRecord['scope'], directoryId: string | null | undefined, identifier?: string | null) => {
		const p = placeNewPage({ ...view, directories: [...data.directories, ...plan.directories] } as LedgerData, campaign, { kind, name, character }, { scope, directoryId });
		// the record's own identifier when free, else one made unique (the check step warned about it)
		const slug = uniqueIdentifier(identifier || suggestIdentifier(name), (x) => slugs.has(x));
		slugs.add(slug);
		return { ...p, slug };
	};

	const templates = new Map(data.templates.map((t) => [t.id, t]));
	const ridToId = new Map<string, string>();
	const bodies = new Map<string, string>();
	const created = new Map<string, Entry>();
	const imageMd = (f: FinalRecord) => (f.image && checker.ctx.images.some((i) => i.toLocaleLowerCase() === f.image!.toLocaleLowerCase()) ? `![${f.name.replace(/[[\]]/g, '')}](${f.image})\n\n` : '');

	const detailOf = (f: FinalRecord): Partial<Entry> => {
		const out: Partial<Entry> = {};
		if (f.character) out.character = { role: f.character.role, title: f.character.title || undefined, playerId: f.character.playerId || undefined };
		if (f.session) out.session = { number: f.session.number, playedOn: f.session.playedOn };
		if (f.event) {
			const cal = checker.ctx.calendars.find((c) => c.id === f.event!.calendarId)!;
			out.event = { day: toCampaignDay(cal.detail, { year: f.event.year, month: f.event.month, day: f.event.day }), calendarIds: [cal.id] };
		}
		return out;
	};

	// creates
	for (const f of finals.filter((x) => x.action === 'create')) {
		const detail = detailOf(f);
		const e: Entry = {
			id: newId(campaign.slug.slice(0, 2)),
			...place(f.kind, f.name, detail.character, f.scope, directoryFor(f), f.identifier),
			kind: f.kind,
			name: f.name,
			summary: f.summary,
			body: emptyDoc(),
			visibility: f.visibility,
			deletedAt: null,
			tags: f.tags,
			...detail,
			source: { importId: s.id, externalId: f.externalId },
			createdAt: now,
			updatedAt: now,
			updatedBy: viewer.id
		};
		const templateId = dest.templateId ?? defaultTemplateFor(data, worldId, f.kind, e.directoryId ?? null);
		const t = templateId ? templates.get(templateId) : undefined;
		if (t && t.kind === f.kind && !t.archivedAt) {
			e.templateId = t.id;
			if (t.visibility === 'gm') e.visibility = 'gm';
			const props = templateProperties(t, e, viewer.id, now);
			for (const p of props) if (p.fieldKey && f.props[p.fieldKey] !== undefined && p.type !== 'entry') {
				const v = propertyText(p, f.props[p.fieldKey]);
				if (v !== undefined) p.value = v;
			}
			plan.properties.push(...props);
			if (!f.body && t.body.content.length) e.body = structuredClone(t.body);
		}
		bodies.set(e.id, imageMd(f) + f.body);
		if (f.gmNotes) plan.gmNotes.push({ entryId: e.id, text: f.gmNotes });
		plan.created.push(e);
		plan.createdIds.add(e.id);
		created.set(f.rid, e);
		ridToId.set(f.rid, e.id);
		plan.items.push({ row: f.row, entryId: e.id, name: e.name, action: 'created', stamp: now });
	}

	// updates and merges: only the chosen fields change
	for (const f of finals.filter((x) => x.action === 'update' || x.action === 'merge')) {
		const target = data.entries.find((e) => e.id === f.targetId)!;
		const has = new Set(f.fields);
		const props = data.properties.filter((p) => p.entryId === target.id);
		const note = data.gmNotes.find((g) => g.entryId === target.id) ?? null;
		const patch: Partial<Entry> = { updatedAt: now, updatedBy: viewer.id };
		if (has.has('name') && f.name) patch.name = f.name;
		if (has.has('summary')) patch.summary = f.summary;
		if (has.has('tags')) patch.tags = f.tags;
		if (has.has('visibility')) patch.visibility = f.visibility;
		if (has.has('directory') || has.has('parentDirectory') || has.has('childDirectory')) {
			const dir = directoryFor(f);
			if (dir !== undefined) patch.directoryId = dir;
		}
		const detail = detailOf(f);
		if (target.kind === 'character' && f.character && (has.has('role') || has.has('title') || has.has('player')))
			patch.character = {
				...target.character!,
				...(has.has('role') ? { role: f.character.role } : {}),
				...(has.has('title') ? { title: f.character.title || undefined } : {}),
				...(has.has('player') ? { playerId: f.character.playerId || undefined } : {})
			};
		if (target.kind === 'session' && detail.session && (has.has('number') || has.has('playedOn'))) patch.session = { ...target.session!, ...(has.has('number') ? { number: detail.session.number } : {}), ...(has.has('playedOn') ? { playedOn: detail.session.playedOn } : {}) };
		if (target.kind === 'event' && detail.event && (has.has('calendar') || has.has('date'))) patch.event = detail.event;
		if (has.has('body') || has.has('image')) bodies.set(target.id, imageMd(f) + (has.has('body') ? f.body : ''));
		// template fields with a value
		const replaced: EntryProperty[] = [];
		for (const [key, text] of Object.entries(f.props)) {
			if (!has.has(`prop:${key}`)) continue;
			const p = props.find((x) => x.fieldKey === key);
			if (p && p.type !== 'entry') {
				const v = propertyText(p, text);
				if (v !== undefined) replaced.push({ ...structuredClone(p), value: v, updatedAt: now, updatedBy: viewer.id });
			}
		}
		if (replaced.length) {
			plan.replacedPropertyIds.push(...replaced.map((p) => p.id));
			plan.properties.push(...replaced);
		}
		if (has.has('gmNotes')) plan.gmNotes.push({ entryId: target.id, text: f.gmNotes });
		plan.updates.push({ target, patch });
		ridToId.set(f.rid, target.id);
		plan.items.push({
			row: f.row,
			entryId: target.id,
			name: f.name || target.name,
			action: f.action === 'merge' ? 'merged' : 'updated',
			stamp: now,
			before: { entry: structuredClone(target), properties: structuredClone(props), gmNote: note ? { ...note } : null }
		});
	}

	// references: created records, records in the file, stubs for "create"
	const stubs = new Map<string, Entry>();
	const allNew = () => [...plan.created];
	const resolve = (res: RefResolution | null, kind: EntryKind, f: FinalRecord, field: string, text: string): string | null => {
		if (!res) return null;
		if (res.status === 'existing') return res.id;
		if (res.status === 'import') return ridToId.get(res.rid) ?? null;
		if (res.status === 'create') {
			const k = `${kind}:${normName(res.name)}`;
			let stub = stubs.get(k);
			if (!stub) {
				stub = {
					id: newId(campaign.slug.slice(0, 2)),
					...place(kind, res.name.slice(0, 120), kind === 'character' ? { role: 'npc' } : undefined, s.options.scope, defaultDirectoryFor(data, worldId, kind) ?? undefined),
					kind,
					name: res.name.slice(0, 120),
					summary: '',
					body: emptyDoc(),
					visibility: s.options.visibility,
					deletedAt: null,
					tags: [],
					...(kind === 'character' ? { character: { role: 'npc' as const } } : {}),
					source: { importId: s.id, externalId: null },
					createdAt: now,
					updatedAt: now,
					updatedBy: viewer.id
				};
				stubs.set(k, stub);
				plan.created.push(stub);
				newById.set(stub.id, stub);
				plan.createdIds.add(stub.id);
				plan.items.push({ row: 0, entryId: stub.id, name: stub.name, action: 'stub', stamp: now });
			}
			return stub.id;
		}
		if (res.status === 'later' || res.status === 'missing') plan.unresolved.push({ row: f.row, name: f.name, field, text });
		return null;
	};
	const patchById = new Map(plan.updates.map((u) => [u.target.id, u.patch]));
	const entryOf = (f: FinalRecord): Entry | Partial<Entry> => created.get(f.rid) ?? patchById.get(ridToId.get(f.rid)!)!;
	const relKeys = new Set(data.relations.map((r) => `${r.fromId}>${r.toId}>${r.label}`));
	const liveById = new Map(data.entries.map((e) => [e.id, e]));
	// plan.created grows while references are resolved (stubs), so it is looked up through this map
	const newById = new Map(plan.created.map((e) => [e.id, e]));
	const entryById = (id: string) => newById.get(id) ?? liveById.get(id);
	const visOf = (id: string) => entryById(id)?.visibility ?? 'gm';
	const propKey = (p: EntryProperty) => `${p.entryId}\u0000${p.fieldKey ?? ''}`;
	const plannedProp = new Map<string, EntryProperty>();
	for (const p of plan.properties) if (p.fieldKey && !plannedProp.has(propKey(p))) plannedProp.set(propKey(p), p);
	const liveProp = new Map<string, EntryProperty>();
	for (const p of data.properties) if (p.fieldKey && !liveProp.has(propKey(p))) liveProp.set(propKey(p), p);
	for (const f of finals) {
		const id = ridToId.get(f.rid)!;
		const e = entryOf(f);
		const isCreate = f.action === 'create';
		const has = new Set(f.fields);
		if (f.parent && (isCreate || has.has('parent'))) {
			const pid = resolve(f.parent, f.kind, f, 'Parent Page', f.parent.status === 'missing' || f.parent.status === 'later' ? f.parent.name : '');
			if (pid && pid !== id) e.parentId = pid;
		}
		if (f.character?.affiliation && (isCreate || has.has('affiliation'))) {
			const aid = resolve(f.character.affiliation, 'faction', f, 'Affiliation', 'name' in f.character.affiliation ? String(f.character.affiliation.name) : '');
			if (aid) e.character = { ...(e.character ?? data.entries.find((x) => x.id === id)?.character ?? { role: 'npc' }), affiliationId: aid };
		}
		// template fields that point at entries
		for (const [key, text] of Object.entries(f.props)) {
			const field = dest.fields.find((x) => x.key === `prop:${key}`);
			if (field?.type !== 'reference' || !(isCreate || has.has(`prop:${key}`))) continue;
			const target = resolve(checker.resolveRef(text, field.refKinds ?? []), 'article', f, field.label, text);
			let p = plannedProp.get(`${id}\u0000${key}`);
			if (!p) {
				const existing = liveProp.get(`${id}\u0000${key}`);
				if (existing) {
					p = { ...structuredClone(existing), updatedAt: now, updatedBy: viewer.id };
					plan.replacedPropertyIds.push(existing.id);
					plan.properties.push(p);
					plannedProp.set(`${id}\u0000${key}`, p);
				}
			}
			if (p && target) p.value = target;
		}
		for (const rel of f.relations) {
			if (!(isCreate || has.has('related'))) break;
			const to = resolve(rel.ref, 'article', f, 'Related', 'name' in rel.ref ? String(rel.ref.name) : '');
			if (!to || to === id) continue;
			const type = rel.typeId ? (checker.ctx.relationTypes.find((t) => t.id === rel.typeId) ?? null) : null;
			const key = `${id}>${to}>${rel.label}`;
			if (relKeys.has(key)) continue;
			relKeys.add(key);
			const fromE = entryById(id)!;
			const toE = entryById(to)!;
			const fullType = type ? data.relationshipTypes.find((t) => t.id === type.id) : undefined;
			plan.relations.push({
				id: newId('rel'),
				worldId,
				campaignId: fromE.campaignId ?? toE.campaignId ?? null,
				fromId: id,
				toId: to,
				label: rel.label,
				reverseLabel: type?.inverseName ?? null,
				tone: fullType?.tone ?? 'neutral',
				visibility: visOf(id) === 'members' && visOf(to) === 'members' ? 'members' : 'gm',
				typeId: type?.id ?? null,
				description: '',
				metadata: {},
				createdAt: now,
				updatedAt: now,
				updatedBy: viewer.id
			});
		}
	}

	// bodies last, so ((Name)) links reach records created by this import
	const targets = [
		...data.entries.filter((e) => e.worldId === worldId && !e.deletedAt && (e.campaignId === null || e.campaignId === campaign.id)),
		...allNew()
	].map((e) => ({ id: e.id, name: e.name, slug: e.slug }));
	const known = new Set(targets.map((t) => t.id));
	// one title index for every body: rebuilding it per record made large imports quadratic
	const find = titleIndex(targets);
	const createdById = new Map(plan.created.map((e) => [e.id, e]));
	const updateById = new Map(plan.updates.map((u) => [u.target.id, u]));
	for (const [id, text] of bodies) {
		if (!text.trim()) continue;
		const linked = text.includes('[[') || text.includes('((') ? resolveTitleLinks(md(text), find).text : text;
		const docBody = docFromShorthand(linked, (x) => known.has(x));
		const e = createdById.get(id);
		if (e) e.body = docBody;
		else {
			const u = updateById.get(id);
			if (u) u.patch.body = docBody;
		}
	}
	return plan;
}

export { readOptions as __readOptions };
