import type { ImportContext } from './schema';
import type { Decision, DraftRecord, ImportOptions } from './records';
import { isModified } from './records';
import { Checker, plannedAction, statusOf, type DuplicateInfo, type Issue, type PlannedAction, type RecordStatus } from './validate';
import { finalize, type FinalRecord } from './finalize';
import { normName } from './values';

// The whole-dataset analysis behind Refine Data and Validate and Preview:
// every record's issues, duplicates, status and planned action, the counters,
// and the directories and references that need a decision. It runs in the
// import Web Worker so typing in a large table stays responsive (see
// ./worker), and directly in tests.

export interface Counts {
	total: number;
	ready: number;
	warnings: number;
	errors: number;
	duplicates: number;
	modified: number;
	excluded: number;
	create: number;
	update: number;
	merge: number;
	skip: number;
}

export interface UnresolvedRef {
	key: string;
	text: string;
	field: string;
	fieldLabel: string;
	count: number;
	suggestions: { id: string; name: string; kind: string }[];
	state: 'missing' | 'create' | 'removed' | 'later' | 'matched';
	matchedName?: string;
}

export interface Analysis {
	/** record ids, in the order of the arrays below */
	rids: string[];
	statuses: RecordStatus[];
	issues: Issue[][];
	dups: (DuplicateInfo | null)[];
	actions: PlannedAction[];
	counts: Counts;
	directories: ReturnType<Checker['unresolvedDirectories']>;
	planned: ReturnType<Checker['plannedDirectories']>;
	refs: UnresolvedRef[];
	relations: number;
}

export function analyze(ctx: ImportContext, destKey: string, options: ImportOptions, records: DraftRecord[], decisions: Record<string, Decision>): Analysis {
	const dest = ctx.destinations.find((d) => d.key === destKey)!;
	const c = new Checker(ctx, dest, options);
	c.setRecords(records);
	const counts: Counts = { total: records.length, ready: 0, warnings: 0, errors: 0, duplicates: 0, modified: 0, excluded: 0, create: 0, update: 0, merge: 0, skip: 0 };
	const statuses: RecordStatus[] = [];
	const issues: Issue[][] = [];
	const dups: (DuplicateInfo | null)[] = [];
	const actions: PlannedAction[] = [];
	const refs = new Map<string, UnresolvedRef>();
	let relations = 0;
	for (const r of records) {
		const iss = r.excluded ? [] : c.issues(r);
		const dup = c.duplicates(r);
		const st = statusOf(r, iss, dup, decisions[r.rid]);
		const act = plannedAction(st, dup, decisions[r.rid]);
		statuses.push(st);
		issues.push(iss);
		dups.push(dup);
		actions.push(act);
		if (st === 'excluded') counts.excluded++;
		if (st === 'error') counts.errors++;
		if (st === 'warning') counts.warnings++;
		if (dup && !r.excluded) counts.duplicates++;
		if (isModified(r)) counts.modified++;
		if (act === 'create' || act === 'update' || act === 'merge') counts.ready++;
		if (act === 'create') counts.create++;
		if (act === 'update') counts.update++;
		if (act === 'merge') counts.merge++;
		if (act === 'skip') counts.skip++;
		if (r.excluded) continue;
		for (const ref of c.refsOf(r)) {
			const res = c.resolveRef(ref.text, ref.field.refKinds ?? [], r);
			if (ref.field.key === 'related' && (res.status === 'existing' || res.status === 'import')) relations++;
			const fix = options.referenceFixes[normName(ref.text)];
			if (res.status === 'missing' || fix) {
				const key = normName(ref.text);
				const o = refs.get(key) ?? {
					key,
					text: ref.text,
					field: ref.field.key,
					fieldLabel: ref.field.label,
					count: 0,
					suggestions: res.status === 'missing' ? res.suggestions.map((s) => ({ id: s.id, name: s.name, kind: s.kind })) : [],
					state: res.status === 'missing' ? 'missing' : res.status === 'existing' ? 'matched' : (res.status as UnresolvedRef['state']),
					matchedName: res.status === 'existing' ? res.name : undefined
				};
				o.count++;
				refs.set(key, o);
			}
		}
	}
	return {
		rids: records.map((r) => r.rid),
		statuses,
		issues,
		dups,
		actions,
		counts,
		directories: c.unresolvedDirectories(),
		planned: c.plannedDirectories(),
		refs: [...refs.values()].sort((a, b) => b.count - a.count),
		relations
	};
}

/** One record as it will be written (for the preview card). */
export function previewRecord(ctx: ImportContext, destKey: string, options: ImportOptions, records: DraftRecord[], decisions: Record<string, Decision>, rid: string): FinalRecord | { action: string } | null {
	const dest = ctx.destinations.find((d) => d.key === destKey)!;
	const c = new Checker(ctx, dest, options);
	c.setRecords(records);
	const r = records.find((x) => x.rid === rid);
	return r ? finalize(c, r, decisions[r.rid]) : null;
}
