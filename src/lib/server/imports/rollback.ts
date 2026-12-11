import type { Campaign, ImportRun, ImportRunItem, LedgerData, User } from '#lib/types';
import { audit } from '../auth/accounts';
import { recordRevision } from '../revisions';
import { mutate } from '../store';

// Rolling back an import. Every record an import created or changed is
// listed on its ImportRun with the entry's updatedAt right after the import
// (the stamp) and, for changed records, the previous entry, fields and GM
// notes. A record whose updatedAt moved on has been edited since: it is a
// conflict, kept as it is unless the user explicitly includes it. Created
// records go to the trash (soft delete, restorable like any deleted entry);
// changed records get their previous values back (with a revision, so the
// imported text stays in the page history); relations the import made are
// removed; directories it made are removed when they are empty again. All of
// it in one mutate, so a rollback is applied completely or not at all.

export interface RollbackConflict {
	entryId: string;
	name: string;
	action: ImportRunItem['action'];
	reason: 'edited' | 'deleted';
	updatedAt: string | null;
	updatedBy: string | null;
}

export interface RollbackPreview {
	remove: number;
	restore: number;
	conflicts: RollbackConflict[];
	relations: number;
	directories: number;
	done: number;
}

function stateOf(data: LedgerData, it: ImportRunItem) {
	const e = data.entries.find((x) => x.id === it.entryId);
	if (!e) return { e: null, edited: false, gone: true };
	const gone = !!e.deletedAt && it.action !== 'updated' && it.action !== 'merged';
	return { e, edited: e.updatedAt !== it.stamp, gone };
}

export function rollbackPreview(data: LedgerData, run: ImportRun): RollbackPreview {
	const users = new Map(data.users.map((u) => [u.id, u.name || u.handle]));
	const out: RollbackPreview = { remove: 0, restore: 0, conflicts: [], relations: 0, directories: 0, done: 0 };
	for (const it of run.items) {
		if (it.rolledBack) {
			out.done++;
			continue;
		}
		const st = stateOf(data, it);
		if (st.gone) {
			out.done++;
			continue;
		}
		if (st.edited || (st.e?.deletedAt && (it.action === 'updated' || it.action === 'merged')))
			out.conflicts.push({ entryId: it.entryId, name: st.e?.name ?? it.name, action: it.action, reason: st.e?.deletedAt ? 'deleted' : 'edited', updatedAt: st.e?.updatedAt ?? null, updatedBy: st.e ? (users.get(st.e.updatedBy) ?? null) : null });
		else if (it.action === 'updated' || it.action === 'merged') out.restore++;
		else out.remove++;
	}
	const relIds = new Set(run.createdRelationIds);
	out.relations = data.relations.filter((r) => relIds.has(r.id)).length;
	out.directories = data.directories.filter((d) => run.createdDirectoryIds.includes(d.id)).length;
	return out;
}

/**
 * Roll back what is left of an import. `include` lists conflicting entries
 * the user chose to roll back anyway; every other conflict is kept.
 */
export function rollbackImport(campaign: Campaign, viewer: User, runId: string, include: Set<string>): { run: ImportRun; kept: number; removed: number; restored: number } | { error: string } {
	return mutate((d) => {
		const run = d.imports.find((r) => r.id === runId && r.campaignId === campaign.id);
		if (!run) return { error: 'That import no longer exists.' };
		if (run.status === 'rolled-back') return { error: 'This import has already been rolled back.' };
		const now = new Date().toISOString();
		let kept = 0;
		let removed = 0;
		let restored = 0;
		const keptIds = new Set<string>();
		const removedIds = new Set<string>();
		for (const it of run.items) {
			if (it.rolledBack) continue;
			const st = stateOf(d, it);
			if (st.gone || !st.e) {
				it.rolledBack = true;
				continue;
			}
			const e = st.e;
			const conflict = st.edited || (!!e.deletedAt && (it.action === 'updated' || it.action === 'merged'));
			if (conflict && !include.has(it.entryId)) {
				kept++;
				keptIds.add(it.entryId);
				continue;
			}
			if (it.action === 'created' || it.action === 'stub') {
				e.deletedAt = now;
				e.updatedBy = viewer.id;
				d.bookmarks = d.bookmarks.filter((b) => b.entryId !== e.id);
				removedIds.add(e.id);
				removed++;
			} else if (it.before) {
				const before = { name: e.name, summary: e.summary, body: e.body, updatedAt: e.updatedAt, updatedBy: e.updatedBy };
				const prev = structuredClone(it.before.entry);
				for (const k of Object.keys(e)) if (!(k in prev)) delete (e as unknown as Record<string, unknown>)[k];
				Object.assign(e, prev, { updatedAt: now, updatedBy: viewer.id });
				recordRevision(d, before, e, viewer.id);
				d.properties = [...d.properties.filter((p) => p.entryId !== e.id), ...structuredClone(it.before.properties)];
				d.gmNotes = d.gmNotes.filter((g) => g.entryId !== e.id);
				if (it.before.gmNote) d.gmNotes.push({ ...it.before.gmNote });
				restored++;
			}
			it.rolledBack = true;
		}
		// relations this import made, unless they hang on a record that was kept
		const relIds = new Set(run.createdRelationIds);
		d.relations = d.relations.filter((r) => !relIds.has(r.id) || keptIds.has(r.fromId) || keptIds.has(r.toId));
		// directories this import made, deepest first, when nothing live is left in them
		const made = new Set(run.createdDirectoryIds);
		for (let pass = 0; pass < 40; pass++) {
			const empty = d.directories.filter(
				(dir) => made.has(dir.id) && !d.directories.some((c) => c.parentId === dir.id) && !d.entries.some((e) => e.directoryId === dir.id && !e.deletedAt)
			);
			if (!empty.length) break;
			const gone = new Set(empty.map((x) => x.id));
			// trashed pages in them move to the World root so nothing points at a missing directory
			for (const e of d.entries) if (e.directoryId && gone.has(e.directoryId)) e.directoryId = null;
			d.directories = d.directories.filter((x) => !gone.has(x.id));
		}
		run.status = run.items.every((i) => i.rolledBack) ? 'rolled-back' : 'partly-rolled-back';
		run.rolledBackAt = now;
		run.rolledBackBy = viewer.id;
		audit(d, {
			actor: viewer,
			action: run.status === 'rolled-back' ? 'import.rolled-back' : 'import.partly-rolled-back',
			targetName: run.fileName,
			detail: `${removed} removed, ${restored} restored, ${kept} kept because they were edited`
		});
		return { run: structuredClone(run), kept, removed, restored };
	});
}
