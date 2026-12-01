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
	leftOpen?: LeftOpen;
}

/**
 * The one thread the party left unresolved at the end of a session: a clue,
 * who knows about it and where the players might follow it up. Hidden from
 * players unless visibility is 'members'.
 */
export interface LeftOpen {
	clue: string;
	knownById: string | null;
	followUpAtId: string | null;
	visibility: Visibility;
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
	| 'directory-sessions'
	| 'last-session';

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
	// ---- added in data version 4 (see #lib/server/migrations) ----
	themes: CampaignTheme[];
	// ---- added in data version 6 ----
	relations: Relation[];
}

// ---------- relations between entries ----------

/** How the two sides feel about each other. Drawn as line style and colour in the web. */
export type RelationTone = 'ally' | 'neutral' | 'rival';

/**
 * A typed link between two entries of one campaign, read "from <label> to".
 * When reverseLabel is set the link also reads the other way ("to <reverseLabel> from").
 * A player sees a relation only when it is shared AND they can see both ends.
 */
export interface Relation {
	id: string;
	campaignId: string;
	fromId: string;
	toId: string;
	label: string;
	reverseLabel: string | null;
	tone: RelationTone;
	visibility: Visibility;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

// ---------- campaign themes ----------

export type FontId = string;
export type ShadowId = 'none' | 'subtle' | 'raised';
export type DensityId = 'compact' | 'comfortable';

export interface ThemeBanner {
	/** none keeps the dashboard as it was before themes existed */
	source: 'none' | 'cover' | 'upload';
	/** file name under the campaign's theme assets, when source = upload */
	image: string | null;
	focusX: number; // 0..100 (%)
	focusY: number; // 0..100 (%)
	zoom: number; // 1..3, crops in around the focal point
	heightDesktop: number; // px
	heightMobile: number; // px
	overlayColor: string;
	overlayOpacity: number; // 0..90 (%)
	titleAlign: 'start' | 'center';
}

export interface ThemeType {
	headingFont: FontId;
	bodyFont: FontId;
	headingScale: number; // 0.8..1.4
	headingWeight: number; // 400..800
	headingLineHeight: number; // 1..1.6
	bodySize: number; // px, 14..22
	bodyWeight: number; // 300..600
	bodyLineHeight: number; // 1.3..2
}

/** Every colour is optional: null keeps the Ledger default, which follows light/dark mode. */
export interface ThemeColors {
	background: string | null;
	panel: string | null;
	sidebar: string | null;
	heading: string | null;
	text: string | null;
	muted: string | null;
	link: string | null;
	accent: string | null;
	button: string | null;
	buttonText: string | null;
	border: string | null;
	focus: string | null;
}

export interface ThemeShape {
	radius: number; // px
	borderWidth: number; // px
	shadow: ShadowId;
	contentWidth: number; // rem
	spacing: number; // 0.75..1.5 multiplier
	density: DensityId;
}

export interface Theme {
	banner: ThemeBanner;
	type: ThemeType;
	colors: ThemeColors;
	shape: ThemeShape;
	/** GM-authored CSS, exactly as typed. Only the scoped output is ever served. */
	customCss: string;
}

export interface ThemeVersion {
	theme: Theme;
	publishedAt: string;
	publishedBy: string;
}

export interface CampaignTheme {
	campaignId: string;
	published: ThemeVersion | null;
	/** Earlier published versions, newest first (kept for Restore previous). */
	history: ThemeVersion[];
	/** Unpublished drafts, one per editor, visible only to that editor. */
	drafts: { userId: string; theme: Theme; updatedAt: string }[];
}

// ---------- Foundry character view (mock data for visual review) ----------
// The real integration is not built yet. These are the shapes the player
// view is designed around; #lib/server/foundry-mock fills them.

export type SyncStatus = 'pending' | 'ok' | 'offline' | 'error' | 'missing' | 'forbidden';

export interface CharacterSheet {
	name: string;
	portrait: string | null;
	actorType: string;
	systemId: string;
	facts: { label: string; value: string }[];
	stats: { label: string; value: number | null; max?: number | null }[];
	currency: { label: string; amount: number }[] | null;
}

export interface InventoryItem {
	id: string;
	name: string;
	category: string;
	/** null when the system has no quantity for this item; 0 is a real value */
	quantity: number | null;
	equipped: boolean | null;
	weight: number | null;
	weightUnit: string | null;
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

/** A link the viewer may follow, 'unknown' for one they can't see (same rule as rich text), or null when unset. */
export type LeftOpenLink = EntryRef | 'unknown' | null;

/** A relation as one viewer may see it. Both ends are entries the viewer can open. */
export interface RelationView {
	id: string;
	from: EntryRef;
	to: EntryRef;
	label: string;
	reverseLabel: string | null;
	tone: RelationTone;
	gmOnly: boolean;
	/** false when the relation, or either end, is GM only: players don't see it */
	playersSee: boolean;
	updatedAt: string;
}

/** A session's Left open line as one viewer may see it. */
export interface LeftOpenView {
	clue: string;
	knownBy: LeftOpenLink;
	followUpAt: LeftOpenLink;
	gmOnly: boolean;
}
