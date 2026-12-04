import { plainText } from '#lib/richtext';
import type { Entry, EntryKind, EntryRef } from '#lib/types';
import { subtreeIds } from './directories';
import { toRef } from './views';
import type { WorldCtx } from './world-views';

// World-wide search over the pages one reader may see: names, summaries,
// tags, page text and field values. Every word must match somewhere. GM
// secrets and spoilers are never part of the searchable text (plainText
// leaves them out), so a match can't reveal them, not even to a GM.

export interface WorldHit {
	ref: EntryRef;
	summary: string;
	/** a stretch of the text around the first match, when the match is in the text */
	snippet: string | null;
	directory: string | null;
	campaign: string | null;
	score: number;
}

export interface WorldSearchFilters {
	kind?: EntryKind | null;
	directoryId?: string | null;
	/** 'world' for world pages only, or a campaign id */
	scope?: string | null;
}

// page text is flattened once per stored body (a save stores a new body object)
const textCache = new WeakMap<object, string>();
export function bodyText(e: Entry): string {
	const hit = e.body && textCache.get(e.body);
	if (hit !== undefined && hit !== null) return hit;
	const text = plainText(e.body).replace(/\s+/g, ' ').trim();
	if (e.body) textCache.set(e.body, text);
	return text;
}

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase();

function snippetOf(text: string, word: string, size = 160): string {
	const at = fold(text).indexOf(word);
	if (at < 0) return text.slice(0, size);
	const start = Math.max(0, at - Math.floor(size / 3));
	const end = Math.min(text.length, start + size);
	return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

export function worldSearch(ctx: WorldCtx, q: string, filters: WorldSearchFilters = {}, limit = 50): { hits: WorldHit[]; total: number } {
	const words = fold(q).split(/\s+/).filter(Boolean).slice(0, 8);
	if (!words.length) return { hits: [], total: 0 };
	const { data, viewer } = ctx;
	const myCampaigns = new Set(data.campaigns.filter((c) => c.worldId === ctx.world.id && (ctx.gm || c.members.some((m) => m.userId === viewer.id))).map((c) => c.id));
	const inDir = filters.directoryId ? new Set(subtreeIds(data, filters.directoryId)) : null;
	const dirName = new Map(data.directories.filter((d) => d.worldId === ctx.world.id).map((d) => [d.id, d.name]));
	const campaignName = new Map(data.campaigns.map((c) => [c.id, c.name]));

	// field values this reader may see, by page
	const fieldText = new Map<string, string>();
	for (const p of data.properties) {
		if (!ctx.byId.has(p.entryId) || p.type === 'entry' || p.type === 'section' || p.value === null || typeof p.value === 'boolean') continue;
		if (!ctx.gm && (p.visibility !== 'members' || (p.campaignId && !myCampaigns.has(p.campaignId)))) continue;
		if (!ctx.gm && p.type === 'paragraph') continue;
		fieldText.set(p.entryId, `${fieldText.get(p.entryId) ?? ''} ${p.name} ${p.value}`);
	}

	const hits: WorldHit[] = [];
	for (const e of ctx.visible) {
		if (filters.kind && e.kind !== filters.kind) continue;
		if (inDir && !(e.directoryId && inDir.has(e.directoryId))) continue;
		if (filters.scope === 'world' && e.campaignId) continue;
		if (filters.scope && filters.scope !== 'world' && e.campaignId !== filters.scope) continue;
		const name = fold(e.name);
		const meta = fold(`${e.summary} ${(e.tags ?? []).join(' ')} ${e.character?.title ?? ''}`);
		const fields = fold(fieldText.get(e.id) ?? '');
		const text = bodyText(e);
		const body = fold(text);
		let score = 0;
		let inText: string | null = null;
		for (const w of words) {
			if (name.startsWith(w)) score += 100;
			else if (name.split(/[\s“”"'’-]+/).some((x) => x.startsWith(w))) score += 80;
			else if (name.includes(w)) score += 60;
			else if (meta.includes(w)) score += 30;
			else if (fields.includes(w)) score += 20;
			else if (body.includes(w)) {
				score += 10;
				inText ??= w;
			} else {
				score = 0;
				break;
			}
		}
		if (!score) continue;
		hits.push({
			ref: toRef(e),
			summary: e.summary,
			snippet: inText ? snippetOf(text, inText) : null,
			directory: e.directoryId ? (dirName.get(e.directoryId) ?? null) : null,
			campaign: e.campaignId ? (campaignName.get(e.campaignId) ?? null) : null,
			score
		});
	}
	hits.sort((a, b) => b.score - a.score || a.ref.name.localeCompare(b.ref.name));
	return { hits: hits.slice(0, limit), total: hits.length };
}
