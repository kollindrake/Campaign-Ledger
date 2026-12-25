import type { EntryKind } from '#lib/types';
import type { Decision, DraftRecord } from './records';
import { Checker, plannedAction, statusOf, type DirResolution, type PlannedAction, type RefResolution } from './validate';
import { htmlToMarkdown, looksLikeHtml, normName, parseBoolean, parseNumber, parseRelations, parseVisibility, parseWorldDate, splitRefs, splitTags, stripHtml, uniqueTags } from './values';

// A checked record turned into what will be written: typed values, the
// directory and references resolved, and the action (create, update, merge).
// The preview shows these, and the server builds them again from the raw
// values with its own Checker before committing, so a tampered or stale
// preview can't write anything the checks would refuse.

export interface FinalRecord {
	rid: string;
	row: number;
	action: Exclude<PlannedAction, 'skip' | 'excluded' | 'error'>;
	targetId: string | null;
	/** update and merge: only these fields are written */
	fields: string[];
	kind: EntryKind;
	externalId: string | null;
	/** the unique identifier the record asks for (tidied); null makes one from the name */
	identifier: string | null;
	name: string;
	summary: string;
	body: string;
	tags: string[];
	visibility: 'members' | 'gm';
	scope: 'world' | 'campaign' | null;
	directory: DirResolution;
	parent: RefResolution | null;
	image: string | null;
	gmNotes: string;
	character: { role: 'pc' | 'ally' | 'npc'; title: string; playerId: string | null; affiliation: RefResolution | null } | null;
	session: { number: number; playedOn: string } | null;
	event: { calendarId: string; year: number; month: number; day: number } | null;
	/** template field key -> text */
	props: Record<string, string>;
	relations: { label: string; typeId: string | null; ref: RefResolution }[];
}

const oneLine = (s: string) => (looksLikeHtml(s) ? stripHtml(s) : s).replace(/\s+/g, ' ').trim();

export function finalize(c: Checker, r: DraftRecord, decision: Decision | undefined): FinalRecord | { action: 'skip' | 'excluded' | 'error' } {
	const issues = c.issues(r);
	const dup = c.duplicates(r);
	const action = plannedAction(statusOf(r, issues, dup, decision), dup, decision);
	if (action === 'skip' || action === 'excluded' || action === 'error') return { action };
	const v = (k: string) => (r.values[k] ?? '').trim();
	const L = c.ctx.limits;
	const kind = c.kindOf(r)!;
	let name = oneLine(v('name')).slice(0, L.nameMax);
	if (decision?.action === 'rename' && decision.name?.trim()) name = oneLine(decision.name).slice(0, L.nameMax);
	const bodyRaw = r.values.body ?? '';
	const body = (looksLikeHtml(bodyRaw) ? htmlToMarkdown(bodyRaw) : bodyRaw.replace(/\r\n?/g, '\n')).trim().slice(0, L.bodyMax);
	const tags = uniqueTags([...splitTags(v('tags')), ...(v('tags') ? [] : c.dest.defaultTags)])
		.map((t) => t.slice(0, L.tagLength))
		.slice(0, L.tagMax);
	const ref = (text: string, kinds: EntryKind[]) => {
		const res = c.resolveRef(text, kinds, r);
		return res.status === 'import' && res.rid === r.rid ? ({ status: 'removed' } as const) : res;
	};
	const field = (k: string) => c.fields.get(k);
	const props: Record<string, string> = {};
	for (const f of c.dest.fields) if (f.key.startsWith('prop:') && v(f.key)) props[f.key.slice(5)] = v(f.key);
	const relations: FinalRecord['relations'] = [];
	if (v('related'))
		for (const rel of parseRelations(v('related'))) {
			const t = c.relationType(rel.type);
			relations.push({ label: t ? t.name : (rel.type ?? 'related to').slice(0, 60), typeId: t?.id ?? null, ref: ref(rel.target, []) });
		}
	let event: FinalRecord['event'] = null;
	if (kind === 'event') {
		const cal = c.calendarFor(v('calendar'));
		const d = cal ? parseWorldDate(v('date'), cal.detail.months) : null;
		if (cal && d) event = { calendarId: cal.id, ...d };
	}
	const role = v('role').toLocaleLowerCase();
	const targetId = action === 'update' || action === 'merge' ? (decision?.targetId ?? null) : null;
	const present = Object.keys(r.values).filter((k) => v(k) && c.fields.has(k) && k !== 'id' && k !== 'externalId' && k !== 'identifier');
	return {
		rid: r.rid,
		row: r.row,
		action,
		targetId,
		fields: action === 'merge' ? (decision?.fields ?? []).filter((k) => c.fields.has(k)) : present,
		kind,
		externalId: v('externalId').slice(0, 200) || null,
		identifier: c.identifierOf(r),
		name,
		summary: oneLine(v('summary')).slice(0, L.summaryMax),
		body,
		tags,
		visibility: parseVisibility(v('visibility')) ?? c.options.visibility,
		scope: /^world$/i.test(v('scope')) ? 'world' : /^campaign$/i.test(v('scope')) ? 'campaign' : c.options.scope,
		directory: c.directoryOf(r),
		parent: v('parent') ? ref(v('parent'), field('parent')?.refKinds ?? []) : null,
		image: v('image') && !/^https?:/i.test(v('image')) ? v('image').split(/[\\/]/).pop()! : null,
		gmNotes: (r.values.gmNotes ?? '').trim().slice(0, 20_000),
		character:
			kind === 'character'
				? {
						role: role === 'pc' || role === 'player character' ? 'pc' : role === 'ally' ? 'ally' : 'npc',
						title: oneLine(v('title')).slice(0, 60),
						playerId: v('player') ? (c.playerFor(v('player'))?.id ?? null) : null,
						affiliation: v('affiliation') ? ref(v('affiliation'), ['faction']) : null
					}
				: null,
		session: kind === 'session' ? { number: parseNumber(v('number')) ?? 0, playedOn: v('playedOn') } : null,
		event,
		props,
		relations
	};
}

/** Text of a template field value as its property type expects (null = leave the field's default). */
export function propertyValue(type: string, text: string): string | number | boolean | null {
	if (type === 'number' || type === 'formula') return parseNumber(text);
	if (type === 'checkbox') return parseBoolean(text);
	return text;
}

export { splitRefs, normName };
