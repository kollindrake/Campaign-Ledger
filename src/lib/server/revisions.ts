import { toMarkdown } from '#lib/richtext';
import type { Entry, LedgerData, Revision } from '#lib/types';
import { changed } from './store';

// Page history. Every save of a page's name, summary or text keeps a
// version; several saves by the same person within ten minutes count as one,
// so a working session doesn't flood the list. The oldest versions beyond
// REVISIONS_KEPT are dropped. Versions are GM-only because the text includes
// GM secrets.

export const REVISIONS_KEPT = 30;
export const COALESCE_MS = 10 * 60 * 1000;

type Content = Pick<Entry, 'name' | 'summary' | 'body'>;

const same = (a: Content, b: Content) => a.name === b.name && a.summary === b.summary && JSON.stringify(a.body) === JSON.stringify(b.body);

export function revisionsOf(data: LedgerData, entryId: string): Revision[] {
	return data.revisions.filter((r) => r.entryId === entryId).sort((a, b) => b.number - a.number);
}

/**
 * Call inside mutate, after a page changed. `before` is its content before the
 * change: if history has no copy of it yet (the first save, or a change made
 * before history began), it is kept first so nothing is lost.
 */
export function recordRevision(d: LedgerData, before: Content & Pick<Entry, 'updatedAt' | 'updatedBy'>, after: Entry, actorId: string, opts: { now?: Date; restoredFrom?: number } = {}) {
	const now = opts.now ?? new Date();
	const list = revisionsOf(d, after.id);
	let last = list[0];
	let next = (last?.number ?? 0) + 1;
	const push = (c: Content, by: string, at: string, restoredFrom?: number) => {
		const r: Revision = {
			id: `rev-${after.id}-${next}`,
			worldId: after.worldId,
			entryId: after.id,
			number: next++,
			name: c.name,
			summary: c.summary,
			body: structuredClone(c.body),
			createdAt: at,
			createdBy: by,
			...(restoredFrom ? { restoredFrom } : {})
		};
		d.revisions.push(r);
		changed('revisions', r);
		return r;
	};
	if (!last || !same(last, before)) last = push(before, before.updatedBy, before.updatedAt);
	if (same(before, after) && !opts.restoredFrom) return;
	const recent = last.createdBy === actorId && now.getTime() - Date.parse(last.createdAt) < COALESCE_MS && !last.restoredFrom && !opts.restoredFrom && list.length > 0 && list[0] === last;
	if (recent) {
		Object.assign(last, { name: after.name, summary: after.summary, body: structuredClone(after.body), createdAt: now.toISOString() });
		changed('revisions', last);
	}
	else push(after, actorId, now.toISOString(), opts.restoredFrom);
	// keep the newest REVISIONS_KEPT
	const mine = revisionsOf(d, after.id);
	if (mine.length > REVISIONS_KEPT) {
		const drop = new Set(mine.slice(REVISIONS_KEPT).map((r) => r.id));
		d.revisions = d.revisions.filter((r) => !drop.has(r.id));
	}
}

export interface DiffLine {
	op: 'same' | 'add' | 'del';
	text: string;
}

/** Line diff of two Markdown texts (longest common subsequence; pages are short). */
export function diffLines(a: string, b: string): DiffLine[] {
	const x = a.split('\n');
	const y = b.split('\n');
	if (x.length * y.length > 4_000_000) return [...x.map((text) => ({ op: 'del' as const, text })), ...y.map((text) => ({ op: 'add' as const, text }))];
	const n = x.length;
	const m = y.length;
	const L: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
	for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
	const out: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (x[i] === y[j]) {
			out.push({ op: 'same', text: x[i] });
			i++;
			j++;
		} else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: 'del', text: x[i++] });
		else out.push({ op: 'add', text: y[j++] });
	}
	while (i < n) out.push({ op: 'del', text: x[i++] });
	while (j < m) out.push({ op: 'add', text: y[j++] });
	return out;
}

/** The text of a version as the editor shows it, with the name and summary on top. */
export function versionText(c: Content): string {
	return `# ${c.name}\n${c.summary ? `\n${c.summary}\n` : ''}\n${toMarkdown(c.body)}`;
}
