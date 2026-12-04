import { slugify } from '#lib/slug';
import type { EntryKind, LedgerData, Relation, RelationField, RelationFieldType, RelationFieldValue, RelationshipType, RelationTone, World } from '#lib/types';
import { mutate } from './store';

// Relationship types: a world's named kinds of relation ("member of" / "has
// member") with allowed kinds at each end and their own fields. A relation
// may use a type or keep a free-text description; both stay valid.
// Renaming a type rewrites the labels of its relations, so every place that
// shows a relation (list, web, entry page, homepage) keeps working unchanged.

export const FIELD_TYPES: { value: RelationFieldType; label: string }[] = [
	{ value: 'text', label: 'Text' },
	{ value: 'number', label: 'Number' },
	{ value: 'date', label: 'Date' },
	{ value: 'dropdown', label: 'Dropdown' },
	{ value: 'checkbox', label: 'Yes / no' }
];

const NAME_MAX = 60;
const FIELDS_MAX = 12;
const TEXT_MAX = 200;
export const DESCRIPTION_MAX = 600;

type Default = [name: string, inverse: string | null, tone: RelationTone, from: EntryKind[], to: EntryKind[], fields?: [string, RelationFieldType, string[]?][]];

/** Starting types for every world. GMs rename, archive or add to them. */
export const DEFAULT_TYPES: Default[] = [
	['ally of', 'ally of', 'ally', [], []],
	['enemy of', 'enemy of', 'rival', [], []],
	['member of', 'has member', 'neutral', ['character'], ['faction'], [['Rank', 'text'], ['Since', 'date']]],
	['leads', 'led by', 'neutral', ['character'], ['faction']],
	['located in', 'contains', 'neutral', [], ['location']],
	['parent of', 'child of', 'ally', ['character'], ['character']],
	['sibling of', 'sibling of', 'ally', ['character'], ['character']],
	['employs', 'works for', 'neutral', [], []],
	['owes', 'is owed by', 'rival', [], [], [['What', 'text'], ['Amount', 'number']]]
];

const fieldKey = (label: string, taken: Set<string>) => {
	const base = slugify(label, 'field');
	let k = base;
	for (let n = 2; taken.has(k); n++) k = `${base}-${n}`;
	taken.add(k);
	return k;
};

export function defaultTypesFor(worldId: string, now: string, actorId = 'system'): RelationshipType[] {
	return DEFAULT_TYPES.map(([name, inverse, tone, from, to, fields = []], i) => {
		const taken = new Set<string>();
		return {
			id: `rt-${worldId.replace(/^w-/, '')}-${slugify(name)}`,
			worldId,
			name,
			inverseName: inverse,
			tone,
			fromKinds: from,
			toKinds: to,
			fields: fields.map(([label, type, options = []]) => ({ key: fieldKey(label, taken), label, type, options })),
			order: i,
			archivedAt: null,
			createdAt: now,
			updatedAt: now,
			updatedBy: actorId
		};
	});
}

/** The type an existing relation already matches word for word, if any. */
export function matchingType(types: RelationshipType[], r: Pick<Relation, 'label' | 'reverseLabel'>): RelationshipType | undefined {
	const norm = (s: string | null) => (s ?? '').trim().toLocaleLowerCase();
	return types.find((t) => norm(t.name) === norm(r.label) && norm(t.inverseName) === norm(r.reverseLabel));
}

export function typesOf(data: LedgerData, worldId: string, opts: { includeArchived?: boolean } = {}): RelationshipType[] {
	return data.relationshipTypes.filter((t) => t.worldId === worldId && (opts.includeArchived || !t.archivedAt)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** The labels a relation of this type carries. */
export function labelsOf(t: RelationshipType): { label: string; reverseLabel: string | null } {
	return { label: t.name, reverseLabel: t.inverseName };
}

export function kindAllowed(kinds: EntryKind[], kind: EntryKind) {
	return kinds.length === 0 || kinds.includes(kind);
}

/** Read the type's fields from a relation form (`meta.<key>`). Unknown keys are dropped. */
export function readMetadata(t: RelationshipType, form: FormData): { metadata: Record<string, RelationFieldValue> } | { error: string } {
	const out: Record<string, RelationFieldValue> = {};
	for (const f of t.fields) {
		const raw = String(form.get(`meta.${f.key}`) ?? '').trim();
		if (f.type === 'checkbox') {
			if (form.get(`meta.${f.key}`) === 'on') out[f.key] = true;
			continue;
		}
		if (!raw) continue;
		if (raw.length > TEXT_MAX) return { error: `Keep “${f.label}” under ${TEXT_MAX} characters.` };
		if (f.type === 'number') {
			const n = Number(raw);
			if (!Number.isFinite(n)) return { error: `“${f.label}” needs a number.` };
			out[f.key] = n;
		} else if (f.type === 'dropdown') {
			if (!f.options.includes(raw)) return { error: `Pick one of the choices for “${f.label}”.` };
			out[f.key] = raw;
		} else out[f.key] = raw.replace(/\s+/g, ' ');
	}
	return { metadata: out };
}

/** "Rank: Captain", in the type's field order; values of removed fields are left out (and kept). */
export function detailsOf(t: RelationshipType | undefined, metadata: Record<string, RelationFieldValue>): { label: string; value: string }[] {
	if (!t) return [];
	return t.fields
		.filter((f) => metadata[f.key] !== undefined && metadata[f.key] !== '')
		.map((f) => ({ label: f.label, value: typeof metadata[f.key] === 'boolean' ? (metadata[f.key] ? 'Yes' : 'No') : String(metadata[f.key]) }));
}

export interface TypeInput {
	name: string;
	inverseName: string | null;
	tone: RelationTone;
	fromKinds: EntryKind[];
	toKinds: EntryKind[];
	fields: RelationField[];
}

const KIND_VALUES: EntryKind[] = ['character', 'location', 'faction', 'article', 'calendar', 'event', 'session', 'timeline'];
const clean = (v: FormDataEntryValue | null) => String(v ?? '').trim().replace(/\s+/g, ' ');

/**
 * Read the type form. Fields come as parallel lists (`fieldKey`, `fieldLabel`,
 * `fieldType`, `fieldOptions`); an existing field keeps its key so its values
 * stay attached after a rename.
 */
export function readTypeForm(data: LedgerData, world: World, form: FormData, existing?: RelationshipType): TypeInput | { error: string } {
	const name = clean(form.get('name'));
	if (!name) return { error: 'Name the relationship, for example “member of”.' };
	if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.` };
	const twoWay = form.get('twoWay') === 'on';
	const inverseName = twoWay ? clean(form.get('inverseName')) || name : null;
	if ((inverseName?.length ?? 0) > NAME_MAX) return { error: `Keep the other direction under ${NAME_MAX} characters.` };
	if (typesOf(data, world.id, { includeArchived: true }).some((t) => t.id !== existing?.id && t.name === name && t.inverseName === inverseName))
		return { error: `This world already has “${name}”.` };
	const toneRaw = clean(form.get('tone'));
	const tone: RelationTone = toneRaw === 'ally' || toneRaw === 'rival' ? toneRaw : 'neutral';
	const kinds = (k: string) => form.getAll(k).map(String).filter((x): x is EntryKind => (KIND_VALUES as string[]).includes(x));

	const keys = form.getAll('fieldKey').map(String);
	const labels = form.getAll('fieldLabel').map(clean);
	const types = form.getAll('fieldType').map(String);
	const opts = form.getAll('fieldOptions').map(String);
	const taken = new Set<string>();
	const known = new Set(existing?.fields.map((f) => f.key) ?? []);
	const fields: RelationField[] = [];
	for (let i = 0; i < labels.length; i++) {
		const label = labels[i];
		if (!label) continue;
		if (label.length > NAME_MAX) return { error: `Keep field names under ${NAME_MAX} characters.` };
		const type = (FIELD_TYPES.some((t) => t.value === types[i]) ? types[i] : 'text') as RelationFieldType;
		const options = type === 'dropdown' ? [...new Set((opts[i] ?? '').split(',').map((o) => o.trim()).filter(Boolean))] : [];
		if (type === 'dropdown' && !options.length) return { error: `Give “${label}” some choices, separated by commas.` };
		const key = keys[i] && known.has(keys[i]) && !taken.has(keys[i]) ? (taken.add(keys[i]), keys[i]) : fieldKey(label, new Set([...taken, ...known]));
		taken.add(key);
		fields.push({ key, label, type, options });
	}
	if (fields.length > FIELDS_MAX) return { error: `A relationship can have up to ${FIELDS_MAX} fields.` };
	return { name, inverseName, tone, fromKinds: kinds('fromKinds'), toKinds: kinds('toKinds'), fields };
}

export function createType(data: LedgerData, world: World, actorId: string, input: TypeInput): RelationshipType {
	const now = new Date().toISOString();
	const base = `rt-${world.slug}-${slugify(input.name)}`;
	let id = base;
	for (let n = 2; data.relationshipTypes.some((t) => t.id === id); n++) id = `${base}-${n}`;
	const t: RelationshipType = {
		id,
		worldId: world.id,
		...input,
		order: Math.max(-1, ...typesOf(data, world.id, { includeArchived: true }).map((x) => x.order)) + 1,
		archivedAt: null,
		createdAt: now,
		updatedAt: now,
		updatedBy: actorId
	};
	mutate((d) => d.relationshipTypes.push(t));
	return t;
}

/** Save a type; its relations take the new labels. Field values of removed fields are kept on the relation. */
export function updateType(id: string, actorId: string, input: TypeInput): { relabelled: number } {
	return mutate((d) => {
		const t = d.relationshipTypes.find((x) => x.id === id)!;
		Object.assign(t, input, { updatedAt: new Date().toISOString(), updatedBy: actorId });
		let n = 0;
		for (const r of d.relations)
			if (r.typeId === id && (r.label !== t.name || r.reverseLabel !== t.inverseName)) {
				Object.assign(r, labelsOf(t));
				n++;
			}
		return { relabelled: n };
	});
}

export function setTypeArchived(id: string, actorId: string, archived: boolean) {
	mutate((d) => {
		const t = d.relationshipTypes.find((x) => x.id === id)!;
		t.archivedAt = archived ? new Date().toISOString() : null;
		t.updatedAt = new Date().toISOString();
		t.updatedBy = actorId;
	});
}

/** Delete a type nobody uses. A type in use is archived instead, so its relations keep their fields. */
export function deleteType(data: LedgerData, id: string): { error: string } | { ok: true } {
	const used = data.relations.filter((r) => r.typeId === id).length;
	if (used) return { error: `${used === 1 ? 'One relation uses' : `${used} relations use`} this type. Archive it instead, or change those relations first.` };
	mutate((d) => (d.relationshipTypes = d.relationshipTypes.filter((t) => t.id !== id)));
	return { ok: true };
}

export function usageCounts(data: LedgerData, worldId: string): Map<string, number> {
	const m = new Map<string, number>();
	for (const r of data.relations) if (r.worldId === worldId && r.typeId) m.set(r.typeId, (m.get(r.typeId) ?? 0) + 1);
	return m;
}
