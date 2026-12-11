// The records being imported, as the wizard edits them, and what the user
// decided for each. Values are text by field key; `original` is what the
// file said after mapping, so every change can be compared and reverted.

export interface DraftRecord {
	/** stable id for this import (also the temporary id other records can point at) */
	rid: string;
	/** row in the file (1 = first record), 0 for a row added in the wizard */
	row: number;
	values: Record<string, string>;
	original: Record<string, string>;
	excluded: boolean;
}

export type DuplicateAction = 'skip' | 'create' | 'update' | 'merge' | 'rename' | 'manual';

export const DUPLICATE_ACTION_LABEL: Record<DuplicateAction, string> = {
	skip: 'Skip (keep the existing record)',
	create: 'Create a separate record',
	update: 'Update the existing record',
	merge: 'Merge selected fields',
	rename: 'Rename the imported record',
	manual: 'Resolve manually'
};

export interface Decision {
	action: DuplicateAction;
	/** the existing record to update or merge into */
	targetId?: string;
	/** merge: the fields taken from the import (others keep the existing value) */
	fields?: string[];
	/** rename: the imported record's new name */
	name?: string;
}

/** What to do with a directory path or a reference that matches nothing. */
export type DirectoryFix = { action: 'match'; id: string } | { action: 'create' } | { action: 'remove' };
export type ReferenceFix = { action: 'match'; id: string } | { action: 'create' } | { action: 'remove' } | { action: 'later' };

export interface ImportOptions {
	/** visibility of records that don't say (most restrictive by default) */
	visibility: 'gm' | 'members';
	/** world-level or this campaign only, for records that don't say; null = by kind */
	scope: 'world' | 'campaign' | null;
	/** create directories that don't exist yet (where permitted) */
	createDirectories: boolean;
	/** where records without a directory go: a directory id, null (the World root) or 'auto' (the destination's default) */
	defaultDirectoryId: string | null | 'auto';
	/** day/month order for ambiguous dates such as 03/04/2024 */
	dayFirst: boolean;
	/** keyed by the normalized path ("locations/cities") */
	directoryFixes: Record<string, DirectoryFix>;
	/** keyed by the normalized name of the reference */
	referenceFixes: Record<string, ReferenceFix>;
}

export const defaultOptions = (): ImportOptions => ({
	visibility: 'gm',
	scope: null,
	createDirectories: true,
	defaultDirectoryId: 'auto',
	dayFirst: false,
	directoryFixes: {},
	referenceFixes: {}
});

let seq = 0;
export const newRid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

export function draftRecords(values: Record<string, string>[]): DraftRecord[] {
	return values.map((v, i) => ({ rid: `r${i + 1}`, row: i + 1, values: { ...v }, original: { ...v }, excluded: false }));
}

export const isModified = (r: DraftRecord) => {
	const keys = new Set([...Object.keys(r.values), ...Object.keys(r.original)]);
	for (const k of keys) if ((r.values[k] ?? '') !== (r.original[k] ?? '')) return true;
	return r.row === 0;
};
