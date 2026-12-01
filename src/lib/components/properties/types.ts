import type { EntryRef, Paragraph, PropertyType, PropertyValue } from '#lib/types';

/** A property as the entry page receives it (see propertyViews on the server). */
export interface PropView {
	id: string;
	name: string;
	type: PropertyType;
	typeLabel: string;
	glyph: string;
	description: string;
	display: string;
	value: PropertyValue;
	ref: EntryRef | 'unknown' | null;
	paragraph: Paragraph[] | null;
	error: { code: string; message: string } | null;
	min: number | null;
	max: number | null;
	gmOnly: boolean;
	pinned: boolean;
	icon: string | null;
	options: string[];
	config: { formula: string | null; random: string | null; min: string | null; max: string | null; defaultValue: PropertyValue } | null;
	kit: string | null;
	order: number;
}

export interface PickEntry {
	id: string;
	name: string;
	kind: import('#lib/types').EntryKind;
	gmOnly: boolean;
}
