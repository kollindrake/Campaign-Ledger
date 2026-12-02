import type { Campaign, Entry, LedgerData, Relation, RelationTone, RelationView, User, Visibility } from '#lib/types';
import { canView, canViewRelation, roleIn, rowScope, visibleEntries } from './access';
import { toRef } from './views';

// Relations between entries: what each viewer may see, and the checks every
// write goes through. Reads are filtered by canViewRelation (access.ts).

export const LABEL_MAX = 60;
export const TONES: RelationTone[] = ['ally', 'neutral', 'rival'];

export function relationsFor(data: LedgerData, viewer: User, campaign: Campaign): RelationView[] {
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	return data.relations
		.filter((r) => canViewRelation(data, viewer, campaign, r))
		.map((r) => ({
			id: r.id,
			from: toRef(byId.get(r.fromId)!),
			to: toRef(byId.get(r.toId)!),
			label: r.label,
			reverseLabel: r.reverseLabel,
			tone: r.tone,
			gmOnly: r.visibility === 'gm',
			playersSee: r.visibility === 'members' && byId.get(r.fromId)!.visibility === 'members' && byId.get(r.toId)!.visibility === 'members',
			updatedAt: r.updatedAt
		}))
		.sort((a, b) => a.from.name.localeCompare(b.from.name) || a.to.name.localeCompare(b.to.name));
}

/** Relations that touch one entry, for the entry page. */
export function relationsOf(data: LedgerData, viewer: User, campaign: Campaign, entryId: string): RelationView[] {
	return relationsFor(data, viewer, campaign).filter((r) => r.from.id === entryId || r.to.id === entryId);
}

/** The entries a GM can pick as either end: everything they can see in the campaign, by name. */
export function pickableEntries(data: LedgerData, viewer: User, campaign: Campaign) {
	return visibleEntries(data, viewer, campaign)
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((e) => ({ id: e.id, name: e.name, kind: e.kind, gmOnly: e.visibility === 'gm' }));
}

export interface RelationInput {
	fromId: string;
	toId: string;
	label: string;
	reverseLabel: string | null;
	tone: RelationTone;
	visibility: Visibility;
}

const clean = (v: FormDataEntryValue | null) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** Parse and check a relation form. Returns the input, or a message for the GM. */
export function readRelationForm(data: LedgerData, viewer: User, campaign: Campaign, form: FormData): RelationInput | { error: string } {
	const endpoint = (id: string): Entry | undefined => {
		const e = data.entries.find((x) => x.id === id);
		return e && canView(viewer, campaign, e) ? e : undefined;
	};
	const from = endpoint(clean(form.get('fromId')));
	const to = endpoint(clean(form.get('toId')));
	if (!from || !to) return { error: 'Pick an entry for both ends.' };
	if (from.id === to.id) return { error: 'An entry can’t be related to itself. Pick two different entries.' };
	const label = clean(form.get('label'));
	if (!label) return { error: 'Describe the relation, for example “owes money to”.' };
	const twoWay = form.get('twoWay') === 'on';
	const reverseLabel = twoWay ? clean(form.get('reverseLabel')) || label : null;
	if (label.length > LABEL_MAX || (reverseLabel?.length ?? 0) > LABEL_MAX) return { error: `Keep each description under ${LABEL_MAX} characters.` };
	const toneRaw = clean(form.get('tone'));
	const tone: RelationTone = (TONES as string[]).includes(toneRaw) ? (toneRaw as RelationTone) : 'neutral';
	const visibility: Visibility = form.get('shared') === 'on' ? 'members' : 'gm';
	return { fromId: from.id, toId: to.id, label, reverseLabel, tone, visibility };
}

export function isGm(campaign: Campaign, viewer: User) {
	return roleIn(campaign, viewer) === 'gm';
}

export function newId(prefix: string) {
	return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function makeRelation(data: LedgerData, viewer: User, input: RelationInput): Relation {
	const now = new Date().toISOString();
	return { id: newId('rel'), ...rowScope(data, input.fromId, input.toId), ...input, createdAt: now, updatedAt: now, updatedBy: viewer.id };
}
