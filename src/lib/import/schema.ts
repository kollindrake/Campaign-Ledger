import type { CalendarDetail, EntryKind } from '#lib/types';

// What an import can write to, described as data so the wizard, the
// downloadable templates and the server's checks all read the same list.
// The server builds it from the campaign's real structure (entry kinds, page
// templates and their fields, directories, calendars); see
// #lib/server/imports/schema. Field values are always text in the wizard and
// are turned into Campaign Ledger values only when the import is committed.

export type FieldType =
	| 'id'
	| 'text'
	| 'markdown'
	| 'tags'
	| 'visibility'
	| 'directory'
	| 'reference'
	| 'references'
	| 'number'
	| 'date'
	| 'boolean'
	| 'choice'
	| 'image'
	| 'scope'
	| 'kind'
	| 'identifier';

export interface ImportField {
	/** stable key: name, summary, body, … or prop:<template field key> */
	key: string;
	label: string;
	type: FieldType;
	required: boolean;
	/** one line for the template guide and tooltips */
	help: string;
	/** accepted values, for choice, visibility, kind and boolean fields */
	accepted?: string[];
	/** other column names that mean this field (matched case-insensitively) */
	aliases: string[];
	example: string;
	/** longest value in characters */
	max?: number;
	/** which kinds of entry a reference may point at; empty = any */
	refKinds?: EntryKind[];
	/** core fields come first in mapping lists */
	group: 'core' | 'kind' | 'template';
}

export interface ImportDestination {
	/** kind:<kind>, preset:<id>, template:<id> or mixed */
	key: string;
	label: string;
	/** one line under the label */
	description: string;
	icon: string;
	/** null for the mixed destination, where each row says its kind */
	kind: EntryKind | null;
	templateId: string | null;
	/** tags added to every record unless the row says otherwise */
	defaultTags: string[];
	/** the directory new records go to unless a row says otherwise */
	defaultDirectoryId: string | null;
	fields: ImportField[];
}

export interface DirectoryRef {
	id: string;
	name: string;
	parentId: string | null;
	/** "Locations / Cities" (without World) */
	path: string;
	depth: number;
	archived: boolean;
	gmOnly: boolean;
	/** live subdirectories, for the per-level limit */
	children: number;
}

export interface ExistingRecord {
	id: string;
	name: string;
	kind: EntryKind;
	directoryId: string | null;
	/** Source ID this record was imported with, if any */
	externalId: string | null;
	/** the entry's unique identifier (its address) */
	identifier?: string;
	summary: string;
	tags: string[];
	visibility: 'members' | 'gm';
	updatedAt: string;
}

export interface CalendarRef {
	id: string;
	name: string;
	detail: CalendarDetail;
}

export interface ImportLimits {
	maxFileBytes: number;
	maxRecords: number;
	maxColumns: number;
	zipMaxEntries: number;
	zipMaxBytes: number;
	zipMaxRatio: number;
	dirChildMax: number;
	dirDepthMax: number;
	nameMax: number;
	summaryMax: number;
	bodyMax: number;
	tagMax: number;
	tagLength: number;
	/** records per request when sending an import to the server */
	batchSize: number;
}

/** Everything the wizard needs from the server to map, check and preview an import. */
export interface ImportContext {
	campaign: { id: string; slug: string; name: string };
	destinations: ImportDestination[];
	directories: DirectoryRef[];
	existing: ExistingRecord[];
	calendars: CalendarRef[];
	players: { id: string; handle: string; name: string }[];
	relationTypes: { id: string; name: string; inverseName: string | null }[];
	/** file names of images uploaded to this campaign */
	images: string[];
	tags: string[];
	limits: ImportLimits;
	/** may create directories that don't exist yet */
	canCreateDirectories: boolean;
}

export const VISIBILITY_VALUES = ['GM', 'Players'];
export const KIND_VALUES: Record<string, EntryKind> = {
	character: 'character',
	characters: 'character',
	npc: 'character',
	pc: 'character',
	location: 'location',
	locations: 'location',
	place: 'location',
	faction: 'faction',
	factions: 'faction',
	organization: 'faction',
	organisation: 'faction',
	organizations: 'faction',
	group: 'faction',
	article: 'article',
	articles: 'article',
	lore: 'article',
	item: 'article',
	items: 'article',
	quest: 'article',
	quests: 'article',
	note: 'article',
	session: 'session',
	sessions: 'session',
	event: 'event',
	events: 'event'
};
