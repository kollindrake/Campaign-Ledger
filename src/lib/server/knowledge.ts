import type { LedgerData, Relation, World } from '#lib/types';
import { defaultTypesFor, matchingType } from './relationship-types';

// Data version 8 -> 9: knowledge management (Phase 3). Nothing is removed or
// renumbered:
//
// - every world gets the starting relationship types;
// - relations gain typeId, description and metadata; a relation whose
//   description already reads exactly like a starting type (both ways) is
//   linked to it, so its text does not change;
// - page revisions start empty: history begins with the first save;
// - world page templates start empty. Property kits stay as they are and can
//   be copied into templates; pages carry no template until one is chosen.

export function knowledgeUpgrade(d: Record<string, unknown>, now = new Date().toISOString()): Record<string, unknown> {
	const worlds = d.worlds as World[];
	const existing = (d.relationshipTypes as LedgerData['relationshipTypes'] | undefined) ?? [];
	const types = [...existing, ...worlds.filter((w) => !existing.some((t) => t.worldId === w.id)).flatMap((w) => defaultTypesFor(w.id, now))];
	const relations = (d.relations as Partial<Relation>[]).map((r) => {
		const t = r.typeId === undefined ? matchingType(types.filter((x) => x.worldId === r.worldId), r as Relation) : undefined;
		return { ...r, typeId: r.typeId ?? t?.id ?? null, description: r.description ?? '', metadata: r.metadata ?? {} };
	});
	return { ...d, version: 9, relationshipTypes: types, relations, revisions: (d.revisions as unknown[] | undefined) ?? [], templates: (d.templates as unknown[] | undefined) ?? [] };
}
