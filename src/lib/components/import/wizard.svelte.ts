import type { ImportContext, ImportDestination, ImportField } from '#lib/import/schema';
import type { ParseOptions, ParseResult } from '#lib/import/parse';
import { autoMap, emptyMapping, mapRow, unmappedRequired, type Mapping } from '#lib/import/mapping';
import { defaultOptions, isModified, newRid, type Decision, type DraftRecord, type ImportOptions } from '#lib/import/records';
import type { Analysis } from '#lib/import/analyze';
import type { DuplicateInfo, Issue, PlannedAction, RecordStatus } from '#lib/import/validate';
import { ImportWorker } from '#lib/import/client';

// The import wizard's state, shared by its steps. Records are immutable
// objects in a plain array: an edit replaces the record it changes, so undo
// keeps earlier arrays cheaply (unchanged records are shared) and the
// analysis in the worker always sees a consistent snapshot.
//
// Edits survive going back to Map Fields: what the user typed is kept per
// record and field, and laid over the newly mapped values.

export const STEPS = ['Select Destination', 'Upload File', 'Map Fields', 'Refine Data', 'Validate and Preview', 'Confirm Import', 'Import Results'] as const;

export type Filter = 'all' | 'ready' | 'warning' | 'error' | 'duplicate' | 'modified' | 'excluded';

const HISTORY_MAX = 60;

export interface RunSummary {
	id: string;
	at: string;
	fileName: string;
	destination: string;
	counts: Record<string, number>;
	status: string;
	durationMs: number;
}

export class Wizard {
	step = $state(0);
	ctx = $state.raw<ImportContext | null>(null);
	destKey = $state('');
	file = $state.raw<File | null>(null);
	parseOptions = $state<ParseOptions>({ encoding: 'auto', delimiter: 'auto', hasHeader: true });
	parsed = $state.raw<ParseResult | null>(null);
	parsing = $state(false);
	parseProgress = $state(0);
	parseError = $state('');
	mapping = $state<Mapping>(emptyMapping());
	records = $state.raw<DraftRecord[]>([]);
	decisions = $state<Record<string, Decision>>({});
	options = $state<ImportOptions>(defaultOptions());
	analysis = $state.raw<Analysis | null>(null);
	analyzing = $state(false);
	/** user edits by record and field, kept across re-mapping */
	private edits = new Map<string, Record<string, string>>();
	private undoStack: DraftRecord[][] = [];
	private redoStack: DraftRecord[][] = [];
	canUndo = $state(false);
	canRedo = $state(false);
	result = $state.raw<RunSummary | null>(null);
	worker: ImportWorker | null = null;

	constructor(public slug: string) {}

	get dest(): ImportDestination | null {
		return this.ctx?.destinations.find((d) => d.key === this.destKey) ?? null;
	}

	get fields(): ImportField[] {
		return this.dest?.fields ?? [];
	}

	ensureWorker() {
		this.worker ??= new ImportWorker();
		return this.worker;
	}

	async loadContext() {
		const res = await fetch(`/c/${this.slug}/configuration/data/import/context.json`);
		if (!res.ok) throw new Error('The campaign could not be loaded.');
		this.ctx = (await res.json()) as ImportContext;
		await this.ensureWorker().setContext(this.ctx);
	}

	// ---------- file ----------

	async parse(file: File) {
		this.file = file;
		this.parseError = '';
		this.parsing = true;
		this.parseProgress = 0;
		try {
			const limits = this.ctx!.limits;
			if (file.size > limits.maxFileBytes) throw new Error(`The file is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${Math.round(limits.maxFileBytes / 1048576)} MB.`);
			const result = await this.ensureWorker().parse(
				file,
				$state.snapshot(this.parseOptions),
				{ maxRecords: limits.maxRecords, maxColumns: limits.maxColumns, zip: { maxEntries: limits.zipMaxEntries, maxTotalBytes: limits.zipMaxBytes, maxEntryBytes: Math.min(limits.zipMaxBytes, 100 * 1024 * 1024), maxRatio: limits.zipMaxRatio } },
				(f) => (this.parseProgress = f)
			);
			const sameColumns = this.parsed && this.parsed.columns.join('\u0000') === result.columns.join('\u0000');
			this.parsed = result;
			if (!sameColumns) this.mapping = autoMap(result.columns, this.fields);
			this.buildRecords();
		} catch (e) {
			if ((e as Error).message !== 'Cancelled') this.parseError = (e as Error).message;
		} finally {
			this.parsing = false;
		}
	}

	cancelParse() {
		this.worker?.cancel();
		this.parsing = false;
	}

	async reparse(patch: Partial<ParseOptions>) {
		Object.assign(this.parseOptions, patch);
		if (this.file) await this.parse(this.file);
	}

	// ---------- mapping -> records ----------

	/** Records from the file through the mapping, with the user's edits laid over them. */
	buildRecords() {
		const list = this.mappedRecords();
		if (!list) return;
		this.records = list;
		this.undoStack = [];
		this.redoStack = [];
		this.syncHistory();
	}

	private mappedRecords(): DraftRecord[] | null {
		if (!this.parsed) return null;
		const byKey = new Map(this.fields.map((f) => [f.key, f]));
		const m = $state.snapshot(this.mapping) as Mapping;
		const prev = new Map(this.records.map((r) => [r.rid, r]));
		const fromFile = this.parsed.rows.map((row, i) => {
			const rid = `r${i + 1}`;
			const original = mapRow(this.parsed!.columns, row, m, byKey);
			const edits = this.edits.get(rid);
			return { rid, row: i + 1, original, values: edits ? { ...original, ...edits } : { ...original }, excluded: prev.get(rid)?.excluded ?? false };
		});
		const added = this.records.filter((r) => r.row === 0);
		return [...fromFile.filter((r) => !this.deleted.has(r.rid)), ...added];
	}

	private deleted = new Set<string>();

	missingRequired() {
		return unmappedRequired(this.mapping, this.fields);
	}

	// ---------- edits with undo ----------

	private syncHistory() {
		this.canUndo = this.undoStack.length > 0;
		this.canRedo = this.redoStack.length > 0;
	}

	/** Replace the records (one undoable step). */
	commit(next: DraftRecord[]) {
		this.undoStack.push(this.records);
		if (this.undoStack.length > HISTORY_MAX) this.undoStack.shift();
		this.redoStack = [];
		this.records = next;
		this.rememberEdits(next);
		this.syncHistory();
	}

	private rememberEdits(list: DraftRecord[]) {
		const present = new Set<string>();
		for (const r of list) {
			present.add(r.rid);
			if (r.row === 0) continue;
			const changed: Record<string, string> = {};
			const keys = new Set([...Object.keys(r.values), ...Object.keys(r.original)]);
			for (const k of keys) if ((r.values[k] ?? '') !== (r.original[k] ?? '')) changed[k] = r.values[k] ?? '';
			if (Object.keys(changed).length) this.edits.set(r.rid, changed);
			else this.edits.delete(r.rid);
		}
		// rows removed from the file stay removed when the mapping changes
		this.deleted = new Set(this.parsed?.rows.map((_, i) => `r${i + 1}`).filter((rid) => !present.has(rid)) ?? []);
	}

	undo() {
		const prev = this.undoStack.pop();
		if (!prev) return;
		this.redoStack.push(this.records);
		this.records = prev;
		this.rememberEdits(prev);
		this.syncHistory();
	}

	redo() {
		const next = this.redoStack.pop();
		if (!next) return;
		this.undoStack.push(this.records);
		this.records = next;
		this.rememberEdits(next);
		this.syncHistory();
	}

	setCell(rid: string, field: string, value: string) {
		this.commit(this.records.map((r) => (r.rid === rid ? { ...r, values: { ...r.values, [field]: value } } : r)));
	}

	setCells(changes: { rid: string; field: string; value: string }[]) {
		if (!changes.length) return;
		const by = new Map<string, Record<string, string>>();
		for (const c of changes) by.set(c.rid, { ...(by.get(c.rid) ?? {}), [c.field]: c.value });
		this.commit(this.records.map((r) => (by.has(r.rid) ? { ...r, values: { ...r.values, ...by.get(r.rid)! } } : r)));
	}

	revertCell(rid: string, field: string) {
		const r = this.records.find((x) => x.rid === rid);
		if (r) this.setCell(rid, field, r.original[field] ?? '');
	}

	revertRows(rids: Set<string>) {
		this.commit(this.records.map((r) => (rids.has(r.rid) && r.row > 0 ? { ...r, values: { ...r.original } } : r)));
	}

	/** Undo every refinement: the records as mapped from the file (removed rows come back, added rows go). Undoable. */
	resetAll() {
		this.edits.clear();
		this.deleted.clear();
		const keep = this.records;
		this.records = this.records.filter((r) => r.row > 0);
		const list = this.mappedRecords() ?? [];
		this.records = keep;
		this.commit(list.map((r) => ({ ...r, excluded: false })));
	}

	addRow(after?: string) {
		const rec: DraftRecord = { rid: newRid(), row: 0, values: {}, original: {}, excluded: false };
		const i = after ? this.records.findIndex((r) => r.rid === after) : -1;
		const next = this.records.slice();
		next.splice(i < 0 ? next.length : i + 1, 0, rec);
		this.commit(next);
		return rec.rid;
	}

	removeRows(rids: Set<string>) {
		this.commit(this.records.filter((r) => !rids.has(r.rid)));
	}

	setExcluded(rids: Set<string>, excluded: boolean) {
		this.commit(this.records.map((r) => (rids.has(r.rid) && r.excluded !== excluded ? { ...r, excluded } : r)));
	}

	// ---------- analysis ----------

	private timer: ReturnType<typeof setTimeout> | null = null;

	/** Re-check everything soon (debounced), in the worker. */
	scheduleAnalysis(delay = 120) {
		if (!this.ctx || !this.destKey) return;
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.runAnalysis(), delay);
	}

	async runAnalysis() {
		if (!this.ctx || !this.destKey) return null;
		this.analyzing = true;
		try {
			const a = await this.ensureWorker().analyze(this.destKey, $state.snapshot(this.options) as ImportOptions, this.records, $state.snapshot(this.decisions) as Record<string, Decision>);
			if (a) this.analysis = a;
			return a;
		} finally {
			this.analyzing = false;
		}
	}

	/** Where each record sits in the latest analysis (it can lag a keystroke behind the records). */
	private index = $derived.by(() => new Map((this.analysis?.rids ?? []).map((rid, i) => [rid, i])));

	/** The latest analysis of one record, or null while it is being checked. */
	info(rid: string): { status: RecordStatus; issues: Issue[]; dup: DuplicateInfo | null; action: PlannedAction } | null {
		const a = this.analysis;
		const i = this.index.get(rid);
		if (!a || i === undefined) return null;
		return { status: a.statuses[i], issues: a.issues[i], dup: a.dups[i], action: a.actions[i] };
	}

	matches(r: DraftRecord, f: Filter, code = ''): boolean {
		if (f === 'modified' && !isModified(r)) return false;
		if (f === 'excluded' && !r.excluded) return false;
		const x = f === 'all' || f === 'modified' || f === 'excluded' ? (code ? this.info(r.rid) : null) : this.info(r.rid);
		if (code && !(x?.issues.some((i) => i.code === code || i.code.startsWith(code + '.')) ?? false)) return false;
		if (f === 'all' || f === 'modified' || f === 'excluded') return true;
		if (!x) return true;
		if (f === 'ready') return x.action === 'create' || x.action === 'update' || x.action === 'merge';
		if (f === 'duplicate') return !!x.dup && !r.excluded;
		return x.status === f;
	}
}
