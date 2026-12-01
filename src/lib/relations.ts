import type { EntryKind, RelationTone } from './types';

// Shared by the Relations page, the web and the entry page.

/** Kinds that can be created from the Relations pages: the ones that need nothing but a name. */
export const CREATABLE: EntryKind[] = ['character', 'location', 'faction', 'article'];

export const TONE_INFO: Record<RelationTone, { label: string; hint: string }> = {
	ally: { label: 'Friendly', hint: 'Solid, heavier line' },
	neutral: { label: 'Neutral', hint: 'Thin line' },
	rival: { label: 'Hostile', hint: 'Dashed line' }
};

/** "A label B", plus "B reverse A" when the relation reads both ways. */
export function relationSentence(r: { from: { name: string }; to: { name: string }; label: string; reverseLabel: string | null }): string {
	const one = `${r.from.name} ${r.label} ${r.to.name}`;
	return r.reverseLabel && r.reverseLabel !== r.label ? `${one}; ${r.to.name} ${r.reverseLabel} ${r.from.name}` : one;
}
