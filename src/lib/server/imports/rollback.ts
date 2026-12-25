import type { Campaign, EntryProperty, GmNote, ImportRun, ImportRunItem, LedgerData, User } from '#lib/types';
import { audit } from '../auth/accounts';
import { recordRevision } from '../revisions';
import { mutate } from '../store';
import { canOpenRun } from './access';

// Rolling back an import. Every record an import created or changed is
// listed on its ImportRun with the entry's updatedAt right after the import
// (the stamp) plus a fingerprint of its field values and GM note (extras,
// since editing those does not move updatedAt) and, for changed records, the previous entry, fields and GM
// notes. A record whose updatedAt moved on, or whose fields or GM note changed, has been edited since: it is a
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

/** A short fingerprint of an entry's field values and GM note (FNV-1a over their JSON). */
export function extrasFingerprint(properties: EntryProperty[], note: GmNote | null | undefined): string {
	const parts = properties
		.map((p) => `${p.id}\u0000${p.fieldKey ?? ''}\u0000${JSON.stringify(p.value ?? null)}`)
		.sort()
		.join('\u0001');
	const text = `${parts}\u0002${note?.text ?? ''}`;
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return `${properties.length}:${text.length}:${h.toString(36)}`;
}

/** Lookups for one pass over an import's items (entries, their fields and GM notes by entry id). */
export function ledgerIndex(data: LedgerData) {
	const entries = new Map(data.entries.map((e) => [e.id, e]));
	const props = new Map<string, EntryProperty[]>();
	for (const p of data.properties) {
		const list = props.get(p.entryId);
		if (list) list.push(p);
		else props.set(p.entryId, [p]);
	}
	const notes = new Map(data.gmNotes.map((n) => [n.entryId, n]));
	return { entries, extras: (id: string) => extrasFingerprint(props.get(id) ?? [], notes.get(id)) };
}

type LedgerIndex = ReturnType<typeof ledgerIndex>;

function stateOf(ix: LedgerIndex, it: ImportRunItem) {
	const e = ix.entries.get(it.entryId);
	if (!e) return { e: null, edited: false, gone: true };
	const gone = !!e.deletedAt && it.action !== 'updated' && it.action !== 'merged';
	const edited = e.updatedAt !== it.stamp || (it.extras !== undefined && ix.extras(e.id) !== it.extras);
	return { e, edited, gone };
}

export function rollbackPreview(data: LedgerData, run: ImportRun): RollbackPreview {
	const users = new Map(data.users.map((u) => [u.id, u.name || u.handle]));
	const out: RollbackPreview = { remove: 0, restore: 0, conflicts: [], relations: 0, directories: 0, done: 0 };
	const ix = ledgerIndex(data);
	for (const it of run.items) {
		if (it.rolledBack) {
			out.done++;
			continue;
		}
		const st = stateOf(ix, it);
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
	const dirIds = new Set(run.createdDirectoryIds);
	out.directories = data.directories.filter((d) => dirIds.has(d.id)).length;
	return out;
}

/**
 * Roll back what is left of an import. `include` lists conflicting entries
 * the user chose to roll back anyway; every other conflict is kept.
 */
export function rollbackImport(campaign: Campaign, viewer: User, runId: string, include: Set<string>): { run: ImportRun; kept: number; removed: number; restored: number } | { error: string } {
	return mutate((d) => {
		const run = d.imports.find((r) => r.id === runId && r.campaignId === campaign.id);
		if (!run || !canOpenRun(d, viewer, campaign, run)) return { error: 'That import no longer exists.' };
		if (run.status === 'rolled-back') return { error: 'This import has already been rolled back.' };
		const now = new Date().toISOString();
		let kept = 0;
		let removed = 0;
		let restored = 0;
		const keptIds = new Set<string>();
		const removedIds = new Set<string>();
		// built before anything changes: every item is judged against the ledger as it was
		const ix = ledgerIndex(d);
		const restoredIds = new Set<string>();
		const restoredProps: EntryProperty[] = [];
		const restoredNotes: GmNote[] = [];
		for (const it of run.items) {
			if (it.rolledBack) continue;
			const st = stateOf(ix, it);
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
				removedIds.add(e.id);
				removed++;
			} else if (it.before) {
				const before = { name: e.name, summary: e.summary, body: e.body, updatedAt: e.updatedAt, updatedBy: e.updatedBy };
				const prev = structuredClone(it.before.entry);
				for (const k of Object.keys(e)) if (!(k in prev)) delete (e as unknown as Record<string, unknown>)[k];
				// publishing is its own decision: rolling back neither publishes nor takes down
				const published = e.published ?? null;
				Object.assign(e, prev, { updatedAt: now, updatedBy: viewer.id, published });
				recordRevision(d, before, e, viewer.id);
				restoredIds.add(e.id);
				restoredProps.push(...structuredClone(it.before.properties));
				if (it.before.gmNote) restoredNotes.push({ ...it.before.gmNote });
				restored++;
			}
			it.rolledBack = true;
		}
		if (removedIds.size) d.bookmarks = d.bookmarks.filter((b) => !removedIds.has(b.entryId));
		// restored records get their previous fields and GM note back (one pass over each table)
		if (restoredIds.size) {
			d.properties = [...d.properties.filter((p) => !restoredIds.has(p.entryId)), ...restoredProps];
			d.gmNotes = [...d.gmNotes.filter((g) => !restoredIds.has(g.entryId)), ...restoredNotes];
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
