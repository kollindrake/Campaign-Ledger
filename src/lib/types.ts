// Shared types. The shape follows the engineering brief: one `entries` table
// holding every kind of record, with a small per-kind `detail` object, and a
// single visibility predicate (see #lib/server/access.ts) deciding every read.

// First release per the brief: no public/guest access. Non-members see nothing.
export type Visibility = 'members' | 'gm';
export type Role = 'gm' | 'player';

export type EntryKind =
	| 'character'
	| 'location'
	| 'faction'
	| 'article'
	| 'calendar'
	| 'event'
	| 'session';

export type NavGroupId = 'world' | 'time' | 'sessions';

export interface User {
	id: string;
	name: string;
	handle: string;
	email?: string;
	passwordHash?: string;
}

export interface Invite {
	token: string;
	campaignId: string;
	createdBy: string;
	createdAt: string;
	expiresAt: string;
	usedBy?: string | null;
	usedAt?: string | null;
	revokedAt?: string | null;
}

export interface Member {
	userId: string;
	role: Role;
}

// ---------- artwork (generated SVG, see #lib/art) ----------

export interface PortraitArt {
	type: 'portrait';
	bg: [string, string];
	skin: string;
	hair: string;
	hairStyle: 'crop' | 'swept' | 'long' | 'bun' | 'bald' | 'braid' | 'curls' | 'mohawk' | 'bob';
	eyes: string;
	brow?: 'flat' | 'arched' | 'heavy';
	mouth?: 'neutral' | 'smile' | 'smirk' | 'stern';
	beard?: 'full' | 'goatee' | 'stubble';
	mustache?: 'handlebar' | 'thin';
	hat?: 'tricorn' | 'cap' | 'hood' | 'scarf' | 'beret' | 'circlet';
	hatColor?: string;
	glasses?: 'round' | 'monocle' | 'goggles';
	clothes: string;
	trim?: string;
	collar: 'high' | 'v' | 'robe' | 'armor' | 'coat';
	mark?: 'scar' | 'freckles' | 'tattoo' | 'lines';
	earring?: boolean;
	focus?: number; // vertical crop focus 0..1 (0.38 = eyes)
}

export interface EmblemArt {
	type: 'emblem';
	field: string[];
	division: 'plain' | 'pale' | 'fess' | 'bend' | 'quarter' | 'chevron' | 'bordure';
	charge: 'star' | 'sun' | 'gear' | 'anchor' | 'wheel' | 'tower' | 'lamp' | 'wave' | 'bell' | 'key' | 'book' | 'rail' | 'wing';
	chargeColor: string;
}

export interface SceneArt {
	type: 'scene';
	preset: 'river-city' | 'harbor' | 'prairie' | 'observatory' | 'rail' | 'parliament' | 'lighthouse' | 'canyon';
	sky: [string, string];
	far: string;
	mid: string;
	near: string;
	sun: string;
	seed?: string;
}

export type Art = PortraitArt | EmblemArt | SceneArt;

// ---------- entries ----------

export interface CharacterDetail {
	role: 'pc' | 'ally' | 'npc';
	playerId?: string;
	title?: string;
	affiliationId?: string;
}

/** Character-at-location links live in their own table (brief: entry_places). */
export interface EntryPlace {
	entryId: string;
	locationId: string;
}

/** GM-only notes live apart from entries and are read only by a GM-only function. */
export interface GmNote {
	entryId: string;
	text: string;
}

// Rich text, a Tiptap-compatible subset. A reference stores only the target id;
// the title is resolved at read time for the viewer.
export type InlineNode =
	| { type: 'text'; text: string; marks?: { type: 'bold' | 'italic' }[] }
	| { type: 'ref'; attrs: { entryId: string | null; label: string | null } };
export interface ParagraphNode {
	type: 'paragraph';
	content: InlineNode[];
}
export interface DocNode {
	type: 'doc';
	content: ParagraphNode[];
}

export interface CalendarMonth {
	name: string;
	days: number;
}

export interface CalendarDetail {
	months: CalendarMonth[];
	weekdays: string[];
	/** year number on campaign day 0 */
	yearAtEpoch: number;
	/** zero-based day of year on campaign day 0 */
	dayOfYearAtEpoch: number;
	/** index into weekdays on campaign day 0 */
	weekdayAtEpoch: number;
	/** e.g. "{day} {month} {year} H.R." — tokens: {day} {ordinal} {month} {year} */
	format: string;
	era: string;
}

export interface EventDetail {
	day: number;
	calendarIds: string[];
}

export interface SessionDetail {
	number: number;
	playedOn: string; // ISO date (real world)
}

export interface Entry {
	id: string;
	campaignId: string;
	kind: EntryKind;
	name: string;
	summary: string;
	body: DocNode;
	visibility: Visibility;
	deletedAt?: string | null;
	image?: Art;
	tags?: string[];
	character?: CharacterDetail;
	calendar?: CalendarDetail;
	event?: EventDetail;
	session?: SessionDetail;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

// ---------- campaign & dashboard configuration ----------

export type SectionType =
	| 'intro'
	| 'feature'
	| 'activity'
	| 'roster'
	| 'calendars'
	| 'directory-characters'
	| 'directory-sessions';

export interface SectionConfig {
	id: string;
	type: SectionType;
	title: string;
	enabled: boolean;
	/** extra options per section type */
	characterRole?: 'pc' | 'ally' | 'npc';
	entryIds?: string[];
}

export type LayoutId = 'explore' | 'session' | 'directory';

export interface Campaign {
	id: string;
	slug: string;
	name: string;
	tagline: string;
	intro: string;
	layout: LayoutId;
	sections: SectionConfig[];
	navGroups: NavGroupId[];
	cover: SceneArt;
	coverPreset: string;
	accent: string;
	featureId?: string;
	calendarIds?: string[];
	currentDay?: number;
	members: Member[];
}

export interface Bookmark {
	userId: string;
	campaignId: string;
	entryId: string;
	createdAt: string;
}

export interface LedgerData {
	version: number;
	users: User[];
	campaigns: Campaign[];
	entries: Entry[];
	entryPlaces: EntryPlace[];
	gmNotes: GmNote[];
	bookmarks: Bookmark[];
	invites?: Invite[];
	maps: HexMap[];
	customTiles: CustomTile[];
	tileGroups: TileGroup[];
}

// ---------- view models sent to the browser ----------

export interface EntryRef {
	id: string;
	name: string;
	kind: EntryKind;
	image?: Art;
	visibility: Visibility;
}

export type Segment =
	| { t: 'text'; text: string; bold?: boolean; italic?: boolean }
	| { t: 'link'; ref: EntryRef; label: string }
	| { t: 'hidden'; label: string | null };

export type Paragraph = Segment[];

// ---------- hex maps ----------

/** Which layer a tile paints: terrain fills a hex, icons sit on top of terrain. */
export type TileLayer = 'terrain' | 'icon';

/** A GM-defined tile. Built-in tiles live in #lib/hexmap/tiles and are not stored. */
export interface CustomTile {
	id: string;
	campaignId: string;
	layer: TileLayer;
	name: string;
	/** fill colour behind the image (terrain tiles) */
	color: string;
	/** small PNG/JPEG/SVG data URL, already downscaled in the browser */
	image?: string;
	/** texture: image fills the hex; icon: image drawn centred over the colour */
	mode: 'texture' | 'icon';
	groupId: string | null;
}

export interface TileGroup {
	id: string;
	campaignId: string;
	layer: TileLayer;
	name: string;
}

/** One side of a hex. Edge e runs from corner e to corner e+1 (flat-top, clockwise from east). */
export interface HexBorder {
	c: number;
	r: number;
	e: number;
	color: string;
}

export type PinShape = 'pin' | 'circle' | 'diamond' | 'star' | 'flag';

export interface MapPin {
	id: string;
	/** position in hex-radius units from the map origin */
	x: number;
	y: number;
	label: string;
	shape: PinShape;
	color: string;
	/** 0.6 – 2 */
	size: number;
	/** linked campaign entry; read through the visibility predicate */
	entryId: string | null;
}

export interface HexMap {
	id: string;
	campaignId: string;
	name: string;
	cols: number;
	rows: number;
	defaultTile: string;
	/** "col,row" → terrain tile id (cells equal to the default are omitted) */
	cells: Record<string, string>;
	/** "col,row" → location icon tile id */
	icons: Record<string, string>;
	borders: HexBorder[];
	pins: MapPin[];
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}
