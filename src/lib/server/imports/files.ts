import fs from 'node:fs';
import path from 'node:path';
import type { ImportRun } from '#lib/types';
import type { ImportDestination } from '#lib/import/schema';
import type { Decision, DraftRecord } from '#lib/import/records';
import { Checker, plannedAction, statusOf } from '#lib/import/validate';
import { toCsv } from '#lib/import/formats/csv';
import { uploadsDir } from '../store';

// The two downloads kept with each import, next to the other uploads
// (UPLOAD_DIR/imports/<import id>/): the refined dataset (the records as
// they were imported, after mapping and cleanup) and the error report (every
// record that was not imported or had warnings, with the reasons). Both are
// CSV with spreadsheet formulas neutralised (see csvField).

const SAFE_ID = /^[a-z0-9-]{8,64}$/i;
const dirOf = (id: string) => path.join(uploadsDir(), 'imports', id);

export type RunFile = 'refined' | 'errors';

export function writeRunFiles(run: ImportRun, dest: ImportDestination, records: DraftRecord[], checker: Checker, decisions: Record<string, Decision>) {
	if (!SAFE_ID.test(run.id)) throw new Error('bad import id');
	const used = dest.fields.filter((f) => records.some((r) => (r.values[f.key] ?? '').trim()));
	const result = new Map(run.items.filter((i) => i.row > 0).map((i) => [i.row, i]));
	const refined: unknown[][] = [['Row', ...used.map((f) => f.label), 'Result', 'Campaign Ledger ID']];
	const errors: unknown[][] = [['Row', 'Name', 'Status', 'Field', 'Level', 'Issue', 'Suggested correction']];
	for (const r of records) {
		const issues = checker.issues(r);
		const dup = checker.duplicates(r);
		const status = statusOf(r, issues, dup, decisions[r.rid]);
		const action = plannedAction(status, dup, decisions[r.rid]);
		const item = r.row > 0 ? result.get(r.row) : undefined;
		refined.push([r.row || '', ...used.map((f) => r.values[f.key] ?? ''), item ? item.action : action === 'excluded' ? 'excluded' : action === 'skip' ? 'skipped' : action, item?.entryId ?? '']);
		const name = r.values.name ?? '';
		if (action === 'skip') errors.push([r.row, name, 'skipped', '', 'duplicate', dup?.existing[0] ? `Possible duplicate of “${dup.existing[0].record.name}”` : 'Duplicate within the file', '']);
		if (action === 'excluded') errors.push([r.row, name, 'excluded', '', '', 'Excluded before importing', '']);
		for (const i of issues)
			errors.push([r.row, name, action === 'excluded' ? 'excluded' : action === 'skip' ? 'skipped' : 'imported', dest.fields.find((f) => f.key === i.field)?.label ?? '', i.level, i.message, i.fix?.value ?? '']);
	}
	for (const u of run.unresolved) errors.push([u.row, u.name, 'imported', u.field, 'warning', `Unresolved reference “${u.text}” left out`, '']);
	const dir = dirOf(run.id);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, 'refined.csv'), toCsv(refined));
	fs.writeFileSync(path.join(dir, 'errors.csv'), toCsv(errors));
}

export function readRunFile(run: ImportRun, which: RunFile): string | null {
	if (!SAFE_ID.test(run.id)) return null;
	try {
		return fs.readFileSync(path.join(dirOf(run.id), `${which}.csv`), 'utf8');
	} catch {
		return null;
	}
}

/** Remove files of imports that no longer exist (called after a history purge). */
export function removeRunFiles(id: string) {
	if (!SAFE_ID.test(id)) return;
	fs.rmSync(dirOf(id), { recursive: true, force: true });
}
