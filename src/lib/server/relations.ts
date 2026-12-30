import type { Campaign, Entry, LedgerData, Relation, RelationFieldValue, RelationTone, RelationView, User, Visibility } from '#lib/types';
import { canView, canViewRelation, everyoneSeesEntry, mayEdit, rowScope, seesHidden } from './access';
import { DESCRIPTION_MAX, detailsOf, kindAllowed, labelsOf, readMetadata, typesOf } from './relationship-types';
import { toRef } from './views';
import { DEFAULT_ORDER } from './directories';
import { generation } from './store';
import { folderPaths } from './identifiers';

// Relations between entries: what each viewer may see, and the checks every
// write goes through. Reads are filtered by canViewRelation (access.ts).

export const LABEL_MAX = 60;
export const TONES: RelationTone[] = ['ally', 'neutral', 'rival'];

export function relationsFor(data: LedgerData, viewer: User, campaign: Campaign): RelationView[] {
	return viewsOf(data, viewer, campaign, data.relations);
}

function viewsOf(data: LedgerData, viewer: User, campaign: Campaign, relations: Relation[]): RelationView[] {
	const visible = relations.filter((r) => canViewRelation(data, viewer, campaign, r));
	if (!visible.length) return [];
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	const types = new Map(data.relationshipTypes.map((t) => [t.id, t]));
	return visible
		.map((r) => ({
			id: r.id,
			from: toRef(byId.get(r.fromId)!),
			to: toRef(byId.get(r.toId)!),
			label: r.label,
			reverseLabel: r.reverseLabel,
			tone: r.tone,
			typeId: r.typeId ?? null,
			typeName: (r.typeId && types.get(r.typeId)?.name) || null,
			description: r.description ?? '',
			details: detailsOf(r.typeId ? types.get(r.typeId) : undefined, r.metadata ?? {}),
			metadata: r.metadata ?? {},
			gmOnly: r.visibility === 'gm',
			playersSee: r.visibility === 'members' && everyoneSeesEntry(byId.get(r.fromId)!) && everyoneSeesEntry(byId.get(r.toId)!),
			updatedAt: r.updatedAt
		}))
		.sort((a, b) => DEFAULT_ORDER.compare(a.from.name, b.from.name) || DEFAULT_ORDER.compare(a.to.name, b.to.name));
}

/** The world's relationship types for the relation form (archived ones only so a relation using one can keep it). */
export function relationTypesFor(data: LedgerData, campaign: Campaign) {
	return typesOf(data, campaign.worldId, { includeArchived: true }).map((t) => ({
		id: t.id,
		name: t.name,
		inverseName: t.inverseName,
		tone: t.tone,
		fromKinds: t.fromKinds,
		toKinds: t.toKinds,
		fields: t.fields,
		archived: !!t.archivedAt
	}));
}

/** Relations that touch one entry, for the entry page. */
export function relationsOf(data: LedgerData, viewer: User, campaign: Campaign, entryId: string): RelationView[] {
	return viewsOf(data, viewer, campaign, data.relations.filter((r) => r.fromId === entryId || r.toId === entryId));
}

// Every entry sorted by name, kept until the ledger changes: sorting 10,000
// names costs more than filtering them, and the sort is stable, so filtering
// this list gives the same order as sorting the visible entries.
let sorted: { gen: number; data: LedgerData; entries: Entry[] } | null = null;
function byName(data: LedgerData): Entry[] {
	const gen = generation();
	if (sorted?.gen !== gen || sorted.data !== data) sorted = { gen, data, entries: [...data.entries].sort((a, b) => DEFAULT_ORDER.compare(a.name, b.name)) };
	return sorted.entries;
}

/**
 * The entries a GM can pick as either end: everything they can see in the
 * campaign, by name, with their unique identifiers. withPaths adds where each
 * is filed ("Places / Harbours"), for the link menu that tells same-named
 * entries apart.
 */
export function pickableEntries(data: LedgerData, viewer: User, campaign: Campaign, kind?: Entry['kind'], opts: { withPaths?: boolean; editable?: boolean } = {}) {
	const paths = opts.withPaths ? folderPaths(data, viewer, campaign) : null;
	return byName(data)
		.filter((e) => (!kind || e.kind === kind) && canView(viewer, campaign, e) && (!opts.editable || mayEdit(viewer, campaign, e)))
		.map((e) => {
			const row: { id: string; slug: string; name: string; kind: Entry['kind']; gmOnly: boolean; path?: string } = { id: e.id, slug: e.slug, name: e.name, kind: e.kind, gmOnly: e.visibility === 'gm' };
			const path = paths?.(e.directoryId);
			if (path) row.path = path;
			return row;
		});
}

export interface RelationInput {
	fromId: string;
	toId: string;
	label: string;
	reverseLabel: string | null;
	tone: RelationTone;
	visibility: Visibility;
	typeId: string | null;
	description: string;
	metadata: Record<string, RelationFieldValue>;
}

const clean = (v: FormDataEntryValue | null) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** Parse and check a relation form. Returns the input, or a message for the GM. */
export function readRelationForm(data: LedgerData, viewer: User, campaign: Campaign, form: FormData): RelationInput | { error: string } {
	const endpoint = (id: string): Entry | undefined => {
		const e = data.entries.find((x) => x.id === id);
		return e && mayEdit(viewer, campaign, e) ? e : undefined;
	};
	const from = endpoint(clean(form.get('fromId')));
	const to = endpoint(clean(form.get('toId')));
	if (!from || !to) return { error: 'Pick an entry for both ends.' };
	if (from.id === to.id) return { error: 'An entry can’t be related to itself. Pick two different entries.' };
	const toneRaw = clean(form.get('tone'));
	const tone: RelationTone = (TONES as string[]).includes(toneRaw) ? (toneRaw as RelationTone) : 'neutral';
	const visibility: Visibility = form.get('shared') === 'on' ? 'members' : 'gm';
	if (visibility === 'gm' && !(seesHidden(viewer, campaign, from) && seesHidden(viewer, campaign, to))) return { error: 'You need View GM-only Content to keep a relation from players. Share it, or ask someone who has it.' };
	const description = String(form.get('description') ?? '').trim();
	if (description.length > DESCRIPTION_MAX) return { error: `Keep the note under ${DESCRIPTION_MAX} characters.` };

	// a relationship type sets the wording and brings its own fields
	const typeId = clean(form.get('typeId'));
	if (typeId) {
		const t = data.relationshipTypes.find((x) => x.id === typeId && x.worldId === campaign.worldId);
		if (!t) return { error: 'That relationship type is no longer available. Pick another.' };
		if (!kindAllowed(t.fromKinds, from.kind) || !kindAllowed(t.toKinds, to.kind))
			return { error: `“${t.name}” links ${kindList(t.fromKinds)} to ${kindList(t.toKinds)}. Pick other entries or another type.` };
		const m = readMetadata(t, form);
		if ('error' in m) return m;
		return { fromId: from.id, toId: to.id, ...labelsOf(t), tone, visibility, typeId: t.id, description, metadata: m.metadata };
	}

	const label = clean(form.get('label'));
	if (!label) return { error: 'Describe the relation, for example “owes money to”.' };
	const twoWay = form.get('twoWay') === 'on';
	const reverseLabel = twoWay ? clean(form.get('reverseLabel')) || label : null;
	if (label.length > LABEL_MAX || (reverseLabel?.length ?? 0) > LABEL_MAX) return { error: `Keep each description under ${LABEL_MAX} characters.` };
	return { fromId: from.id, toId: to.id, label, reverseLabel, tone, visibility, typeId: null, description, metadata: {} };
}

const KIND_WORDS: Record<string, string> = { character: 'characters', location: 'locations', faction: 'factions', article: 'lore', calendar: 'calendars', event: 'events', session: 'sessions', timeline: 'timelines' };
function kindList(kinds: string[]) {
	if (!kinds.length) return 'anything';
	const w = kinds.map((k) => KIND_WORDS[k] ?? k);
	return w.length === 1 ? w[0] : `${w.slice(0, -1).join(', ')} or ${w[w.length - 1]}`;
}

/** A relation shows on both entries, so changing one needs Edit Entries on both. */
export function mayEditRelation(data: LedgerData, viewer: User, campaign: Campaign, r: Relation): boolean {
	const end = (id: string) => data.entries.find((e) => e.id === id);
	const from = end(r.fromId);
	const to = end(r.toId);
	return !!from && !!to && canViewRelation(data, viewer, campaign, r) && mayEdit(viewer, campaign, from) && mayEdit(viewer, campaign, to);
}

export function newId(prefix: string) {
	return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function makeRelation(data: LedgerData, viewer: User, input: RelationInput): Relation {
	const now = new Date().toISOString();
	return { id: newId('rel'), ...rowScope(data, input.fromId, input.toId), ...input, createdAt: now, updatedAt: now, updatedBy: viewer.id };
}
