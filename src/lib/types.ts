import type { Permission } from './permissions';
import type { CampaignLoginPage } from './login-look';
import type { CampaignNotFoundPage } from './not-found-look';
// Shared types. The shape follows the engineering brief: one `entries` table
// holding every kind of record, with a small per-kind `detail` object, and a
// single visibility predicate (see #lib/server/access.ts) deciding every read.

// 'gm' needs View GM-only Content. Showing an entry to visitors is separate: Entry.published.
export type Visibility = 'members' | 'gm';
export type Role = 'gm' | 'player';

export type EntryKind =
	| 'character'
	| 'location'
	| 'faction'
	| 'article'
	| 'calendar'
	| 'event'
	| 'session'
	| 'timeline';

export type NavGroupId = 'world' | 'time' | 'sessions' | 'config';

// ---------- accounts (data version 10) ----------
// A User is an account: `handle` is the username, `name` the display name.
// Secrets never live on the User object (it is passed around and rendered):
// password hashes are in `credentials`, invitation and session tokens are
// stored only as hashes in `invitations` and `sessions`. See
// docs/authentication.md and #lib/server/auth.

/**
 * What kind of account this is (data version 19), separate from its roles:
 * one Master User per installation, Operator Users (Administrator), and
 * Standard Users. See docs/accounts-and-roles.md.
 */
export type AccountType = 'master_user' | 'operator_user' | 'standard_user';
/** The labels accounts had before version 19. Only history (audit events, import runs) still carries them. */
export type LegacyRole = 'campaign_owner' | 'game_master' | 'assistant_game_master' | 'player';

/** An assignable role (data version 19). See #lib/server/auth/roles for the rules. */
export interface MemberRole {
	/** 'everyone' for the built-in role every signed-in member has */
	id: string;
	name: string;
	/** server-wide grants; anything not listed has no effect on what other roles grant */
	permissions: Permission[];
	/** unique; 0 is @everyone, higher outranks lower */
	position: number;
	/** member names take the colour of their highest role that has one */
	color: string | null;
	/** list its members separately */
	hoist: boolean;
	/** members with this role must use two-factor sign-in */
	requireMfa?: boolean;
	createdAt: string;
	updatedAt: string;
}

/** Allow / Deny for one role or member in one directory. A permission in neither list is inherited. */
export interface DirectoryOverride {
	type: 'role' | 'member';
	id: string;
	allow: Permission[];
	deny: Permission[];
}

export interface DirectoryPermissions {
	/** follow the parent directory's overrides (never true at the top level) */
	synced: boolean;
	/** its own overrides; unused while synced */
	overrides: DirectoryOverride[];
}
/** suspended (data version 15): blocked for now, like disabled, but meant to be temporary */
export type AccountStatus = 'pending' | 'active' | 'suspended' | 'disabled';

export interface User {
	id: string;
	/** display name */
	name: string;
	/** username, lowercase, unique */
	handle: string;
	// ---- added in data version 10; optional so older code paths and test fixtures keep working ----
	email?: string | null;
	accountType?: AccountType;
	/** assigned roles; @everyone is implied */
	roleIds?: string[];
	/** added in data version 22: what this member is allowed or denied by name across the campaign, after their roles; none = everything inherits */
	permissionOverrides?: { allow: Permission[]; deny: Permission[] };
	status?: AccountStatus;
	createdAt?: string;
	lastLoginAt?: string | null;
	// ---- added in data version 12 ----
	/** the account's profile picture: an optional uploaded image (otherwise its identicon) */
	avatar?: StoredAvatar | null;
	// ---- added in data version 14 ----
	/** the account's own settings from Your account → Preferences */
	preferences?: UserPreferences;
	// ---- added in data version 15 ----
	/** staff made two-factor sign-in mandatory for this account (Accounts & Roles → Members → Require 2FA) */
	mfaRequired?: boolean;
}

export interface UserPreferences {
	/** stay signed in after the browser closes (a persistent cookie); off = a cookie that ends with the browser session */
	staySignedIn?: boolean;
	/** after signing in, say how many failed sign-ins there were since the last one */
	signInAlerts?: boolean;
}

/**
 * Stored on the user doc (users.doc in PostgreSQL). With no uploaded image the
 * account shows its DiceBear identicon, drawn from `seed` (#lib/server/identicon-avatar).
 * Accounts saved before the identicons may still carry unused style/palette fields.
 */
export interface StoredAvatar {
	/** uploaded image file in the uploads folder (avatars/<sha256>.<ext>), shown instead of the identicon */
	image: string | null;
	/** ---- added in data version 16 ---- the identicon's seed: ###username### (random digits), made with the first avatar and on "Generate new profile picture" */
	seed?: string;
	updatedAt?: string;
}

export interface Credential {
	userId: string;
	/** PHC string, Argon2id */
	passwordHash: string;
	updatedAt: string;
}

export type InvitationPurpose = 'activate' | 'reset';

export interface Invitation {
	id: string;
	userId: string;
	purpose: InvitationPurpose;
	/** sha256 of the token in the link; the token itself is never stored */
	tokenHash: string;
	createdAt: string;
	createdBy: string | null;
	expiresAt: string;
	usedAt: string | null;
	revokedAt: string | null;
}

export interface AuthSession {
	/** sha256 of the session cookie value */
	id: string;
	userId: string;
	createdAt: string;
	expiresAt: string;
	lastSeenAt: string;
	ip: string | null;
	userAgent: string | null;
	// ---- added in data version 14 ----
	/** signed in with a second factor (authenticator or recovery code) */
	mfa?: boolean;
	/** when the password (and code) were last confirmed in this session: sign-in or a re-check before a sensitive change */
	authAt?: string;
	/** one-time notice shown after sign-in (failed attempts since the last sign-in) */
	notice?: string | null;
}

// ---------- account security (data version 14) ----------

/** Two-factor sign-in with an authenticator app (TOTP, RFC 6238). One row per enrolled account. */
export interface UserMfa {
	userId: string;
	/** the TOTP secret, AES-256-GCM encrypted with the server key (see #lib/server/auth/secret-box); never stored in plain text */
	secret: string;
	enabledAt: string;
	/** the last 30-second step a code was accepted for, so a code can't be used twice */
	lastUsedStep: number | null;
	/** single-use recovery codes, SHA-256 of each (the codes have 80 bits of entropy) */
	recoveryCodes: { hash: string; usedAt: string | null }[];
	recoveryCreatedAt: string;
}

/**
 * Failed sign-in counter with a temporary lock (persistent, so a restart
 * doesn't reset it). key: "acct:<userId>" or "ip:<address>". Rows are
 * pruned once they are quiet and unlocked.
 */
export interface AuthThrottle {
	key: string;
	failures: number;
	firstAt: string;
	lastAt: string;
	lockedUntil: string | null;
}

export type MfaRequirement = 'optional' | 'required';

/** Campaign Settings → Accounts & Roles → Security. One row (id 'security'); missing fields use the defaults in #lib/server/auth/policy. */
export interface SecuritySettings {
	id: 'security';
	/** by account type; the Master User is always required. Roles have their own switch (MemberRole.requireMfa). */
	mfa?: Partial<Record<AccountType, MfaRequirement>>;
	sessionIdleHours?: number;
	sessionDays?: number;
	inviteHours?: number;
	resetHours?: number;
	auditRetentionDays?: number;
	updatedAt?: string;
	updatedBy?: string | null;
}

export interface AuditEvent {
	id: string;
	at: string;
	/** null = a system action */
	actorId: string | null;
	// ---- snapshots taken when the event happened (data version 11), so the
	// log stays accurate after renames, role changes and deletions ----
	/** display name, else username */
	actorName?: string | null;
	/** the actor's account type; events from before version 19 keep the role name of that time */
	actorRole?: AccountType | LegacyRole | null;
	targetName?: string | null;
	action: string;
	targetId: string | null;
	detail: string;
	ip: string | null;
}

export interface Member {
	userId: string;
	role: Role;
}

// ---------- worlds (data version 8) ----------
// A World is the top container. Campaigns live inside a world; content rows
// carry worldId and an optional campaignId (null = shared by every campaign
// in the world). See docs/architecture/world-architecture.md.

export type WorldRole = 'owner' | 'gm' | 'member';

export interface WorldMember {
	userId: string;
	role: WorldRole;
}

export interface World {
	id: string;
	slug: string;
	name: string;
	summary: string;
	/** explicit members; members of the world's campaigns are members too (see #lib/server/worlds) */
	members: WorldMember[];
	createdAt: string;
	updatedAt: string;
	archivedAt: string | null;
}

/** How a directory orders its pages and subdirectories. */
export type DirectorySort = 'manual' | 'name' | 'updated' | 'created';

/**
 * A folder in a world's knowledge base. An organizational record, not a
 * filesystem path: pages point at it by id, so renaming or moving it never
 * changes a page's id, slug, links or relations.
 */
export interface Directory {
	id: string;
	worldId: string;
	parentId: string | null;
	name: string;
	slug: string;
	icon: string;
	color: string | null;
	description: string;
	/** landing page text shown above the automatic index */
	landing: DocNode;
	/** list the directory's pages and subdirectories on its landing page */
	showIndex: boolean;
	sort: DirectorySort;
	/** position among siblings (manual order) */
	order: number;
	/** kind preselected for new pages created here */
	defaultKind: EntryKind | null;
	/** template for new pages here (data version 9) */
	defaultTemplateId?: string | null;
	/** who may do what here (data version 19): see #lib/server/auth/roles */
	permissions?: DirectoryPermissions;
	archivedAt: string | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

/** An old slug kept after a rename so published URLs keep working. */
export interface SlugRedirect {
	worldId: string;
	type: 'page' | 'directory';
	slug: string;
	targetId: string;
	createdAt: string;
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

export type MediaKind = 'video' | 'audio';

/** A picture's settings; also a video's or an audio player's, with its title as alt. */
export interface ImageAttrs {
	src: string;
	alt: string;
	caption?: string;
	align?: 'center' | 'wide' | 'left' | 'right';
}

// Rich text, a Tiptap-compatible document. A reference stores only the target id;
// the title is resolved at read time for the viewer. Block node names follow
// Tiptap's (heading, bulletList, orderedList, listItem, taskList, taskItem,
// blockquote, codeBlock, image, table/tableRow/tableHeader/tableCell,
// horizontalRule, details, hardBreak) and so do the marks (bold, italic,
// underline, strike, code, highlight, superscript, subscript, link); callout,
// spoiler, secret, columns, media and footnote are Ledger extensions with the same
// shape. There is no HTML node: every document is structured data, rendered by
// Svelte templates. Authors edit it as Markdown (see #lib/richtext).
export type MarkType = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'highlight' | 'superscript' | 'subscript' | 'link';
/** A mark. Only `link` has attributes: an http(s), mailto, in-app (/...) or #anchor address. */
export interface Mark {
	type: MarkType;
	attrs?: { href: string };
}
export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type InlineNode =
	| { type: 'text'; text: string; marks?: Mark[] }
	| { type: 'ref'; attrs: { entryId: string | null; label: string | null } }
	| { type: 'hardBreak' }
	/** a footnote; its text lives where it is cited and is listed at the end when read */
	| { type: 'footnote'; content: InlineNode[] };
export interface ParagraphNode {
	type: 'paragraph';
	attrs?: { textAlign?: TextAlign };
	content: InlineNode[];
}
export interface HeadingNode {
	type: 'heading';
	attrs: { level: 2 | 3 | 4; textAlign?: TextAlign };
	content: InlineNode[];
}
export interface ListItemNode {
	type: 'listItem';
	content: BlockNode[];
}
export interface TaskItemNode {
	type: 'taskItem';
	attrs: { checked: boolean };
	content: BlockNode[];
}
export interface TableCellNode {
	type: 'tableCell' | 'tableHeader';
	content: ParagraphNode[];
}
export interface TableRowNode {
	type: 'tableRow';
	content: TableCellNode[];
}
export interface ColumnNode {
	type: 'column';
	content: BlockNode[];
}
export type CalloutTone = 'note' | 'lore' | 'warning' | 'danger' | 'success';
/** Defaults (right, not foldable) are left out of stored data. */
export interface InfoboxAttrs {
	title: string;
	side?: 'left' | 'full';
	/** readers can hide and show the whole box; `closed` starts it hidden */
	fold?: 'open' | 'closed';
}
export type BlockNode =
	| ParagraphNode
	| HeadingNode
	| { type: 'bulletList'; content: ListItemNode[] }
	| { type: 'orderedList'; attrs?: { start?: number }; content: ListItemNode[] }
	| { type: 'taskList'; content: TaskItemNode[] }
	| { type: 'blockquote'; attrs?: { cite?: string }; content: BlockNode[] }
	| { type: 'codeBlock'; attrs?: { language?: string }; content: { type: 'text'; text: string }[] }
	/** src is the file name of an image uploaded to this campaign (never a URL) */
	| { type: 'image'; attrs: ImageAttrs }
	/** a video or audio player; src is the file name of an upload, whose extension says which (see #lib/media) */
	| { type: 'media'; attrs: ImageAttrs }
	| { type: 'table'; content: TableRowNode[] }
	| { type: 'callout'; attrs: { tone: CalloutTone; title?: string }; content: BlockNode[] }
	| { type: 'spoiler'; attrs: { label: string }; content: BlockNode[] }
	/** only the GM ever receives what is inside */
	| { type: 'secret'; content: BlockNode[] }
	| { type: 'details'; attrs: { summary: string; open?: boolean }; content: BlockNode[] }
	/** a box of facts or links beside the text: headings and `details` are its sections, table rows its label/value lines */
	| { type: 'infobox'; attrs: InfoboxAttrs; content: BlockNode[] }
	| { type: 'horizontalRule' }
	| { type: 'columns'; content: ColumnNode[] }
	/** another page shown inline as a card: `![[id]]` (data version 9) */
	| { type: 'embed'; attrs: { entryId: string } }
	/** the page's headings as a list of links: `[TOC]` (data version 9) */
	| { type: 'toc' };
export interface DocNode {
	type: 'doc';
	content: BlockNode[];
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
	// ---- optional since data version 7; absent keeps the old behaviour ----
	/** false: the year after -1 is 1 (no year zero). Default true. */
	yearZero?: boolean;
	/** text for {suffix} / s, e.g. "AD" */
	suffix?: string;
	/** 'kanka' reads single-letter tokens (d M m y E s); default reads {braces} */
	formatStyle?: 'braces' | 'kanka';
	/** another calendar whose reminders this one shows (not copies) */
	parentId?: string | null;
	/** this calendar's own present day; null/absent follows the campaign day */
	currentDay?: number | null;
	seasons?: CalendarSeason[];
	moons?: CalendarMoon[];
	leapRules?: LeapRule[];
	/** index into weekdays that month grids start on (default 0) */
	firstWeekday?: number;
	autoAdvance?: AutoAdvance;
}

export interface CalendarSeason {
	name: string;
	/** 1-based month and day the season starts */
	month: number;
	day: number;
	color?: string;
}

export interface CalendarMoon {
	name: string;
	/** days from new moon to new moon; may be fractional */
	cycle: number;
	/** days into the cycle on campaign day 0 */
	offset: number;
	color?: string;
}

/** Adds `days` to month `month` (1-based) in every year where (year - offset) is divisible by `every`. Days may be negative (Gregorian century rule). */
export interface LeapRule {
	month: number;
	days: number;
	every: number;
	offset: number;
}

export interface AutoAdvance {
	enabled: boolean;
	/** last UTC date (YYYY-MM-DD) the calendar was advanced automatically */
	lastAdvancedOn: string | null;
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
	worldId: string;
	/** null: world-level, shared by every campaign in the world */
	campaignId: string | null;
	/** unique within the world; old slugs live in slugRedirects */
	slug: string;
	directoryId: string | null;
	/** parent page, independent of the directory */
	parentId: string | null;
	/** position among siblings when the directory is sorted by hand */
	order?: number;
	/** world template that shapes this page's fields (data version 9); unset means none */
	templateId?: string | null;
	kind: EntryKind;
	name: string;
	summary: string;
	body: DocNode;
	visibility: Visibility;
	/** on the public site since then (data version 19); unset or null = signed-in members only. See canView. */
	published?: { at: string; by: string } | null;
	deletedAt?: string | null;
	image?: Art;
	/** an uploaded picture (file name in the campaign's uploads), shown instead of the generated art */
	picture?: string | null;
	/** how the picture is described and shown on the entry page (optional; see #lib/entry-figure) */
	figure?: EntryFigure | null;
	/** the banner across the top of the entry page (optional, only non-default settings; see #lib/entry-banner) */
	banner?: Partial<EntryBanner> | null;
	tags?: string[];
	character?: CharacterDetail;
	calendar?: CalendarDetail;
	event?: EventDetail;
	session?: SessionDetail;
	timeline?: TimelineDetail;
	/** the import that created this entry and its ID in the source file (data version 17, optional) */
	source?: { importId: string; externalId: string | null } | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

export type FigureLayout = 'left' | 'right' | 'center' | 'full' | 'hidden';
export type FigureSize = 'small' | 'medium' | 'large';
export type FigureAspect = 'original' | 'square' | 'portrait' | 'landscape';
export type FigureFocus = 'top' | 'center' | 'bottom';

/** An entry picture's description and display settings. Every field is optional in stored data; normalizeFigure fills defaults. */
export interface EntryFigure {
	layout: FigureLayout;
	size: FigureSize;
	aspect: FigureAspect;
	fit: 'contain' | 'cover';
	/** which part stays in view when cropped, and where a contained image sits in its frame */
	focus: FigureFocus;
	border: boolean;
	radius: 'none' | 'theme' | 'round';
	alt: string;
	caption: string;
	credit: string;
	sourceUrl: string;
	showCaption: boolean;
	showCredit: boolean;
}

/** The wide banner at the top of an entry's page. Every field is optional in stored data; normalizeBanner fills defaults. */
export interface EntryBanner {
	/** uploaded image (file name); null shows the entry's generated landscape or the campaign's banner artwork */
	image: string | null;
	show: boolean;
	height: 'short' | 'medium' | 'tall';
	/** the part of the image kept in view, in percent */
	focusX: number;
	focusY: number;
	/** the entry's name in large letters on the banner */
	showName: boolean;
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

/** 'world' is the World Presentation homepage, built in Appearance → Homepage builder. */
export type LayoutId = 'explore' | 'session' | 'directory' | 'world';

export interface Campaign {
	id: string;
	worldId: string;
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
	/** Homepage builder layout (optional; a missing value means "use the default preset"). */
	homepage?: CampaignHomepage;
	/** World encyclopedia directory (optional; off when missing). */
	directory?: WorldDirectory;
	/** World map settings (data version 13; missing means the defaults). */
	maps?: CampaignMapSettings;
	/** Login Page Builder settings (optional; missing keeps the built-in sign-in page). */
	login?: CampaignLoginPage;
	/** 404 Page Builder settings (optional; missing uses the default 404 design). */
	notFound?: CampaignNotFoundPage;
	/** the public presentation page at / (optional; missing = the defaults in #lib/server/public-site) */
	publicSite?: PublicSiteSettings;
	/** Rules library: PDF rulebooks players read in the app (optional; missing = none). See #lib/server/rulebooks. */
	rulebooks?: Rulebook[];
}

/**
 * A PDF in the campaign's rules library. The file itself lives in the upload
 * store (uploads/rulebooks/<campaign id>/<content hash>.pdf) and is served
 * only to viewers who may see a rulebook that uses it.
 */
export interface Rulebook {
	id: string;
	title: string;
	/** a line or two shown on the library card */
	description: string;
	/** free-text shelf, such as "Core rules" or "Supplements"; '' = no shelf */
	shelf: string;
	/** content-hash file name of the PDF */
	file: string;
	bytes: number;
	/** page count, read in the browser at upload; null when unknown */
	pages: number | null;
	/** content-hash file name of a JPEG of the first page, or null */
	cover: string | null;
	/** members = players can read it; gm = only roles with View GM-only Content */
	visibility: Visibility;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

/** Campaign Settings → General → Public Site. Everything not switched on here stays private. */
export interface PublicSiteSettings {
	/** off: visitors see only the campaign's name and the Log in button */
	enabled: boolean;
	showTagline: boolean;
	showIntro: boolean;
	/** also draw the homepage builder's rows whose "Show on the public site" is on */
	useHomepage: boolean;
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
	// ---- added in data version 8 (worlds) ----
	worlds: World[];
	directories: Directory[];
	slugRedirects: SlugRedirect[];
	campaigns: Campaign[];
	entries: Entry[];
	entryPlaces: EntryPlace[];
	gmNotes: GmNote[];
	bookmarks: Bookmark[];
	// ---- added in data version 4 (see #lib/server/migrations) ----
	themes: CampaignTheme[];
	// ---- added in data version 6 ----
	relations: Relation[];
	// ---- added in data version 7 (timelines, reminders, properties, webhooks) ----
	properties: EntryProperty[];
	propertyKits: PropertyKit[];
	reminders: Reminder[];
	timelineEras: TimelineEra[];
	timelineElements: TimelineElement[];
	webhooks: Webhook[];
	webhookDeliveries: WebhookDelivery[];
	// ---- added in data version 9 (knowledge management) ----
	relationshipTypes: RelationshipType[];
	revisions: Revision[];
	templates: PageTemplate[];
	// ---- added in data version 10 (accounts and sign-in) ----
	credentials: Credential[];
	invitations: Invitation[];
	sessions: AuthSession[];
	/** data version 19 */
	roles: MemberRole[];
	auditLog: AuditEvent[];
	// ---- added in data version 13 (world maps) ----
	maps: LedgerMap[];
	mapFolders: MapFolder[];
	mapMarkerCategories: MapMarkerCategory[];
	mapMarkers: MapMarker[];
	// ---- added in data version 14 (account security) ----
	mfa: UserMfa[];
	authThrottles: AuthThrottle[];
	securitySettings: SecuritySettings[];
	// ---- added in data version 17 (data import) ----
	imports: ImportRun[];
	importPresets: ImportPreset[];
}

export interface TemplateField extends PropertyConfig {
	/** stable: pages keep their values by key when a field is renamed or moved */
	key: string;
}

/** A world's page template: fields (with section headings) and starting text for one kind of page. */
export interface PageTemplate {
	id: string;
	worldId: string;
	name: string;
	description: string;
	kind: EntryKind;
	fields: TemplateField[];
	/** starting text for new pages */
	body: DocNode;
	/** who new pages made from it may be seen by; unset = the page form decides (added without a data version bump: optional) */
	visibility?: Visibility;
	archivedAt: string | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

/** A saved version of a page's text (GM only: the body includes secrets). */
export interface Revision {
	id: string;
	worldId: string;
	entryId: string;
	/** 1, 2, 3… per page */
	number: number;
	name: string;
	summary: string;
	body: DocNode;
	createdAt: string;
	createdBy: string;
	/** set when this version was made by restoring an older one */
	restoredFrom?: number;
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
	worldId: string;
	/** null when both ends are world-level */
	campaignId: string | null;
	fromId: string;
	toId: string;
	label: string;
	reverseLabel: string | null;
	tone: RelationTone;
	visibility: Visibility;
	// ---- added in data version 9 ----
	/** relationship type; null for a free-text relation */
	typeId: string | null;
	/** longer note on this one relation */
	description: string;
	/** values for the type's fields, by field key */
	metadata: Record<string, RelationFieldValue>;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

export type RelationFieldType = 'text' | 'number' | 'date' | 'dropdown' | 'checkbox';
export type RelationFieldValue = string | number | boolean;

export interface RelationField {
	/** stable: values are stored by key, so a field can be renamed */
	key: string;
	label: string;
	type: RelationFieldType;
	options: string[];
}

/** A world's named kind of relation ("member of" / "has member"), with its own fields. */
export interface RelationshipType {
	id: string;
	worldId: string;
	name: string;
	/** how it reads from the other end; null when it reads one way only */
	inverseName: string | null;
	tone: RelationTone;
	/** kinds allowed at each end; empty allows any */
	fromKinds: EntryKind[];
	toKinds: EntryKind[];
	fields: RelationField[];
	order: number;
	archivedAt: string | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

// ---------- campaign themes ----------

export type FontId = string;
export type ShadowId = 'none' | 'subtle' | 'raised' | 'hard';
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
	titleAlign: 'start' | 'center' | 'end';
	// ---- added with the homepage builder (all optional in stored data) ----
	/** gradient that fades the artwork into the page */
	gradient: 'none' | 'bottom' | 'top' | 'both' | 'radial';
	gradientColor: string | null; // null = page background
	gradientStrength: number; // 0..100 (%)
	border: 'none' | 'line' | 'double' | 'frame';
	/** uploaded campaign logo (file name), shown on the banner and the Logo block */
	logo: string | null;
	/** uploaded browser-tab icon (file name); null uses the Ledger default favicon */
	favicon: string | null;
}

/** The picture behind the campaign name at the top of the sidebar. */
export interface ThemeSidebar {
	/** uploaded image (file name); null shows the campaign's cover art */
	image: string | null;
	focusX: number; // 0..100 (%)
	focusY: number; // 0..100 (%)
}

export interface ThemeBackground {
	/** uploaded image (file name) behind the campaign pages, or null */
	image: string | null;
	position: 'center' | 'top' | 'bottom' | 'left' | 'right';
	repeat: 'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y';
	size: 'cover' | 'contain' | 'auto';
	fixed: boolean;
	overlayColor: string;
	overlayOpacity: number; // 0..95 (%)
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
	/** interface font (menus, lists, buttons); 'ledger' = follow the body font choice */
	uiFont: FontId;
	headingTracking: number; // em, -0.05..0.2
	bodyTracking: number; // em, -0.02..0.1
}

/** Every colour is optional: null keeps the Ledger default. */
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
	primary: string | null;
	secondary: string | null;
}

export interface ThemeShape {
	radius: number; // px
	borderWidth: number; // px
	shadow: ShadowId;
	contentWidth: number; // rem
	spacing: number; // 0.75..1.5 multiplier
	density: DensityId;
	cardOpacity: number; // 40..100 (%)
	navStyle: 'plain' | 'pill' | 'underline' | 'solid';
	buttonStyle: 'solid' | 'outline' | 'soft';
	buttonShape: 'rounded' | 'pill' | 'square';
}

export interface Theme {
	banner: ThemeBanner;
	/** added after the first themes: read stored data through normalizeTheme */
	sidebar: ThemeSidebar;
	type: ThemeType;
	colors: ThemeColors;
	shape: ThemeShape;
	background: ThemeBackground;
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
	/** Named themes saved by GMs of this campaign (optional in stored data). */
	library?: SavedTheme[];
}

export interface SavedTheme {
	id: string;
	name: string;
	theme: Theme;
	savedAt: string;
	savedBy: string;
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
	/** the page address in its world (/worlds/:world/pages/:slug) */
	slug?: string;
	name: string;
	kind: EntryKind;
	image?: Art;
	/** uploaded picture file name (served by /c/:slug/theme-assets/:file), shown instead of image */
	picture?: string;
	visibility: Visibility;
}

export type Segment =
	| { t: 'text'; text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; code?: boolean; highlight?: boolean; sup?: boolean; sub?: boolean; href?: string }
	| { t: 'link'; ref: EntryRef; label: string }
	| { t: 'hidden'; label: string | null }
	| { t: 'br' }
	/** a footnote marker; n is its number in the notes listed after the text */
	| { t: 'fn'; n: number };

export type Paragraph = Segment[];

/** A rich-text block as one viewer may see it (references resolved, hidden ones stripped). */
export type RichBlock =
	| { t: 'p'; align?: TextAlign; segs: Segment[] }
	| { t: 'h'; level: 2 | 3 | 4; align?: TextAlign; segs: Segment[]; anchor: string }
	| { t: 'ul'; items: RichBlock[][] }
	| { t: 'ol'; start: number; items: RichBlock[][] }
	| { t: 'quote'; cite?: string; blocks: RichBlock[] }
	| { t: 'img'; url: string; alt: string; caption?: string; align: 'center' | 'wide' | 'left' | 'right' }
	| { t: 'media'; kind: MediaKind; url: string; title: string; caption?: string; align: 'center' | 'wide' | 'left' | 'right' }
	| { t: 'table'; rows: { header: boolean; cells: Segment[][] }[] }
	| { t: 'callout'; tone: CalloutTone; title?: string; blocks: RichBlock[] }
	| { t: 'spoiler'; label: string; blocks: RichBlock[] }
	| { t: 'details'; summary: string; open: boolean; blocks: RichBlock[] }
	| { t: 'infobox'; title: string; side: 'left' | 'right' | 'full'; fold: 'none' | 'open' | 'closed'; blocks: RichBlock[] }
	| { t: 'hr' }
	| { t: 'cols'; cols: RichBlock[][] }
	| { t: 'tasks'; items: { checked: boolean; blocks: RichBlock[] }[] }
	| { t: 'code'; text: string; lang?: string }
	/** GM-only text; never sent to players */
	| { t: 'secret'; blocks: RichBlock[] }
	/** another page shown as a card; left out when the reader can't see it */
	| { t: 'embed'; ref: EntryRef; summary: string }
	/** the document's headings, in order */
	| { t: 'toc'; items: { level: 2 | 3 | 4; anchor: string; text: string }[] }
	/** footnotes, always last */
	| { t: 'notes'; items: Segment[][] };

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
	typeId: string | null;
	typeName: string | null;
	description: string;
	/** the type's fields with this relation's values, in the type's order */
	details: { label: string; value: string }[];
	metadata: Record<string, RelationFieldValue>;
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

// ---------- worldbuilding (data version 7) ----------
// Every table below carries campaignId so it maps onto its own PostgreSQL
// table with a campaign foreign key; rows reference entries by id only.

/** A date inside one calendar. Month is 1-based, year is the displayed year. */
export interface CalendarDateParts {
	year: number;
	month: number;
	day: number;
}

export type ReminderRecurrence = 'none' | 'yearly' | 'monthly' | 'weekly';

export interface Reminder {
	id: string;
	worldId: string;
	campaignId: string;
	calendarId: string;
	title: string;
	description: string;
	start: CalendarDateParts;
	/** inclusive; null for a single day */
	end: CalendarDateParts | null;
	entryId: string | null;
	recurrence: ReminderRecurrence;
	color: string | null;
	visibility: Visibility;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

export interface TimelineDetail {
	/** free text, e.g. "World history", "Dynasty" */
	type: string;
	relatedIds: string[];
}

export interface TimelineEra {
	id: string;
	worldId: string;
	campaignId: string | null;
	timelineId: string;
	name: string;
	abbreviation: string;
	description: string;
	startYear: number | null;
	endYear: number | null;
	order: number;
	color: string | null;
	icon: string | null;
	visibility: Visibility;
	/** 'manual' once a GM drags elements into their own order */
	sort: 'auto' | 'manual';
}

export interface TimelineElement {
	id: string;
	worldId: string;
	campaignId: string | null;
	timelineId: string;
	eraId: string | null;
	name: string;
	description: string;
	/** numeric year used for automatic ordering */
	year: number | null;
	/** shown instead of the year when set, e.g. "Late spring, 1207" */
	dateLabel: string;
	entryId: string | null;
	calendarDate: (CalendarDateParts & { calendarId: string }) | null;
	color: string | null;
	icon: string | null;
	visibility: Visibility;
	order: number;
	createdAt: string;
	updatedAt: string;
}

export type PropertyType = 'text' | 'paragraph' | 'number' | 'checkbox' | 'section' | 'dropdown' | 'formula' | 'entry' | 'random';
export type PropertyValue = string | number | boolean | null;

/** Configuration shared by entry properties and kit templates. */
export interface PropertyConfig {
	name: string;
	type: PropertyType;
	description: string;
	visibility: Visibility;
	pinned: boolean;
	icon: string | null;
	/** number or expression, e.g. "0" or "{MaxHP}" */
	min: string | null;
	max: string | null;
	defaultValue: PropertyValue;
	formula: string | null;
	options: string[];
	/** random: "1-100" or "Common, Uncommon, Rare" */
	random: string | null;
}

export interface EntryProperty extends PropertyConfig {
	id: string;
	worldId: string;
	/** follows the entry: null on world-level entries */
	campaignId: string | null;
	entryId: string;
	value: PropertyValue;
	order: number;
	/** kit that added it, so "re-apply kit" can find it later */
	kitId: string | null;
	/** the template field it fills (data version 9); kept when the field leaves the template */
	fieldKey?: string | null;
	updatedAt: string;
	updatedBy: string;
}

export interface PropertyKit {
	id: string;
	campaignId: string;
	name: string;
	description: string;
	entryKinds: EntryKind[];
	properties: PropertyConfig[];
	visibility: Visibility;
	/** archived kits stay readable and keep their applied properties, but can't be applied (optional, no data version bump) */
	archivedAt?: string | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

export type WebhookEvent =
	| 'entry.created'
	| 'entry.updated'
	| 'entry.deleted'
	| 'property.updated'
	| 'calendar.advanced'
	| 'reminder.created'
	| 'timeline.updated';

export interface Webhook {
	id: string;
	campaignId: string;
	name: string;
	description: string;
	url: string;
	enabled: boolean;
	events: WebhookEvent[];
	/** empty = every kind */
	entryKinds: EntryKind[];
	/** empty = any tags */
	tags: string[];
	type: 'message' | 'payload';
	template: string;
	/** HMAC-SHA256 key; never sent back to the browser */
	secret: string;
	/** off by default: GM-only subjects are skipped */
	includePrivate: boolean;
	lastDeliveryAt: string | null;
	lastStatus: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface WebhookAttempt {
	at: string;
	status: number | null;
	error: string | null;
	ms: number;
}

export interface WebhookDelivery {
	id: string;
	webhookId: string;
	campaignId: string;
	event: WebhookEvent | 'webhook.test';
	subject: string;
	body: string;
	state: 'pending' | 'success' | 'failed';
	attempts: WebhookAttempt[];
	nextAttemptAt: string | null;
	createdAt: string;
}

// ---------- campaign homepage (World Presentation layout) ----------
// Stored on the campaign as optional fields, so older data files need no
// migration: a campaign without `homepage` uses the default preset built from
// its own entries. Every block's settings are validated by #lib/home/registry.

export type HomeBlockType =
	// text
	| 'richText'
	| 'heading'
	| 'introduction'
	| 'quote'
	| 'callout'
	| 'divider'
	| 'spoiler'
	| 'collapsible'
	// presentation
	| 'banner'
	| 'campaignHeader'
	// entries
	| 'featuredEntry'
	| 'entryGallery'
	| 'entryList'
	| 'characterPortraits'
	| 'entryDirectory'
	| 'recentCreated'
	| 'recentUpdated'
	| 'randomEntry'
	| 'relatedEntries'
	| 'worldPrimer'
	| 'worldDirectory'
	// media
	| 'image'
	| 'imageGallery'
	| 'audio'
	| 'video'
	| 'map'
	| 'logo'
	// campaign
	| 'calendar'
	| 'timeline'
	| 'upcomingEvents'
	| 'recentSessions'
	| 'previouslyOn'
	| 'statistics'
	| 'quickLinks'
	| 'tableOfContents'
	// layout
	| 'columns';

export type CardVariant = 'standard' | 'featured' | 'overlay' | 'compact' | 'portrait' | 'horizontal' | 'text';

export interface HomeBlock {
	id: string;
	type: HomeBlockType;
	title: string;
	showTitle: boolean;
	visibility: Visibility;
	showOn: 'all' | 'desktop' | 'mobile';
	collapsible: boolean;
	startCollapsed: boolean;
	/** per-type options, validated by the block registry */
	settings: Record<string, unknown>;
	/** Only on a 'columns' block: nested columns (one level deep; they never hold another 'columns' block). */
	widths?: number[];
	columns?: HomeColumn[];
}

export interface HomeColumn {
	id: string;
	blocks: HomeBlock[];
}

export interface HomeRow {
	id: string;
	/** relative column widths, e.g. [2, 1]; one entry per column */
	widths: number[];
	columns: HomeColumn[];
	visibility: Visibility;
	/** also shown on the public site, when Public Site uses the homepage (never for GM-only rows) */
	public?: boolean;
	/** edge to edge (outside the content container) */
	bleed: boolean;
	gap: 'none' | 'small' | 'medium' | 'large';
	/** space above the row */
	space: 'none' | 'small' | 'medium' | 'large';
	align: 'start' | 'stretch' | 'center';
}

export type HomePresetId = 'encyclopedia' | 'dashboard' | 'adventure' | 'archive' | 'characters' | 'blank';

export interface HomepageLayout {
	rows: HomeRow[];
	spacing: 'compact' | 'comfortable' | 'airy';
	width: 'container' | 'wide' | 'full';
	preset: HomePresetId | null;
}

export interface CampaignHomepage {
	published: { layout: HomepageLayout; publishedAt: string; publishedBy: string } | null;
	/** one private draft per editing GM */
	drafts: { userId: string; layout: HomepageLayout; updatedAt: string }[];
}

// ---------- world directory ----------

/** A category in the world encyclopedia. It references entries; it never copies them. */
export interface DirectoryCategory {
	id: string;
	parentId: string | null;
	name: string;
	icon: string;
	description: string;
	/** hand-picked entries, in order */
	entryIds: string[];
	/** also include every entry of these kinds / with these tags */
	autoKinds: EntryKind[];
	autoTags: string[];
	visibility: Visibility;
}

export interface WorldDirectory {
	enabled: boolean;
	title: string;
	showInSidebar: boolean;
	/** sibling order is array order */
	categories: DirectoryCategory[];
}

// ---------- world maps (data version 13) ----------
// Image-based maps of the world, with markers that link to entries. Maps,
// folders, marker categories and markers are world-level rows (campaignId
// null means shared by every campaign of the world), like entries. Marker
// positions are normalized (0..1 of the image width and height), so they stay
// put when the image is replaced by a larger or smaller copy. Visibility is
// decided on the server in #lib/server/maps/access. See docs/maps.md.

export type MapKind = 'world' | 'region' | 'settlement' | 'interior' | 'dungeon' | 'hex';
export type MapGridType = 'none' | 'square' | 'hex';

export interface MapImage {
	/** content-hash file name in the map asset store (#lib/server/maps/assets) */
	file: string;
	/** natural size in pixels, read from the file on upload */
	width: number;
	height: number;
	bytes: number;
	/** small preview for map lists (made in the browser on upload); null = use the image */
	thumb: string | null;
}

export interface MapGrid {
	type: MapGridType;
	/** cell width as a fraction of the image width (0.005..0.5) */
	size: number;
	/** hex grids: flat-topped or pointy-topped */
	orientation: 'flat' | 'pointy';
	color: string;
	/** 0..1 */
	opacity: number;
	/** shown when the map opens (viewers can still toggle it) */
	visible: boolean;
}

export interface LedgerMap {
	id: string;
	worldId: string;
	/** null: world-level, shared by every campaign in the world */
	campaignId: string | null;
	/** map category (folder); null = top level */
	folderId: string | null;
	name: string;
	summary: string;
	kind: MapKind;
	image: MapImage | null;
	visibility: Visibility;
	/** what the full image width measures, e.g. 1200 miles; null = no scale */
	scale: { across: number; unit: string } | null;
	/** how far the map may be panned past its edges (fraction of its size) and the zoom range relative to "fit" */
	bounds: { padding: number; minZoom: number; maxZoom: number };
	grid: MapGrid;
	/** position among siblings in its folder */
	order: number;
	archivedAt: string | null;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

/** A map category: nested folders that organise maps. */
export interface MapFolder {
	id: string;
	worldId: string;
	parentId: string | null;
	name: string;
	order: number;
	createdAt: string;
	updatedAt: string;
}

/** A kind of marker (Settlements, Quests…): its default icon and colour, shown in the legend and filters. */
export interface MapMarkerCategory {
	id: string;
	worldId: string;
	name: string;
	description: string;
	icon: string;
	color: string;
	order: number;
	createdAt: string;
	updatedAt: string;
}

export interface MapMarkerProperty {
	name: string;
	value: string;
}

export interface MapMarker {
	id: string;
	worldId: string;
	campaignId: string | null;
	mapId: string;
	/** normalized position: 0 = left/top edge, 1 = right/bottom edge */
	x: number;
	y: number;
	/** shown to everyone who can see the marker; empty falls back to the linked entry's name for viewers who can see it */
	name: string;
	description: string;
	/** overrides the category's icon / colour */
	icon: string | null;
	color: string | null;
	/** uploaded image (map asset store) */
	image: string | null;
	entryId: string | null;
	categoryId: string | null;
	tags: string[];
	properties: MapMarkerProperty[];
	visibility: Visibility;
	createdAt: string;
	updatedAt: string;
	updatedBy: string;
}

export interface CampaignMapSettings {
	/** opened from the sidebar's Maps link and the dashboard */
	defaultMapId: string | null;
}

// ---------- data import (data version 17) ----------
// Campaign Settings → Data Management. Each committed import is an ImportRun:
// what was asked for, what happened to every record, and enough of the
// previous state to roll it back. See #lib/server/imports.

export type ImportRunStatus = 'completed' | 'completed-with-errors' | 'failed' | 'rolled-back' | 'partly-rolled-back';

export interface ImportRunItem {
	/** row in the file (1 = first record; 0 = added in the wizard) */
	row: number;
	entryId: string;
	name: string;
	action: 'created' | 'updated' | 'merged' | 'stub';
	/** the entry's updatedAt right after the import: a later value means someone edited it since */
	stamp: string;
	/**
	 * Fingerprint of the entry's fields and GM note right after the import. Editing a field
	 * value or a GM note does not move the entry's updatedAt, so rollback compares this too.
	 * Missing on imports made before it existed.
	 */
	extras?: string;
	/** updated and merged records: the entry, its fields and GM notes as they were before */
	before?: { entry: Entry; properties: EntryProperty[]; gmNote: GmNote | null };
	/** set when a rollback restored or removed it */
	rolledBack?: boolean;
}

export interface ImportRun {
	id: string;
	campaignId: string;
	worldId: string;
	startedAt: string;
	finishedAt: string;
	durationMs: number;
	actorId: string;
	actorName: string;
	actorRole: AccountType | LegacyRole;
	fileName: string;
	format: string;
	destination: { key: string; label: string; kind: EntryKind | null; templateId: string | null };
	options: { visibility: Visibility; duplicates: string; createDirectories: boolean };
	counts: { total: number; created: number; updated: number; merged: number; skipped: number; failed: number; excluded: number; directories: number; relations: number };
	status: ImportRunStatus;
	/** the field mapping, for "reuse mapping" */
	mapping: unknown;
	columns: string[];
	items: ImportRunItem[];
	createdDirectoryIds: string[];
	createdRelationIds: string[];
	/** references left for later: record name, field, text */
	unresolved: { row: number; name: string; field: string; text: string }[];
	/** refined.csv and errors.csv are kept in the uploads folder */
	files: boolean;
	rolledBackAt?: string | null;
	rolledBackBy?: string | null;
}

/** A saved field mapping, reusable on files with the same columns. */
export interface ImportPreset {
	id: string;
	campaignId: string;
	name: string;
	destinationKey: string;
	mapping: unknown;
	createdAt: string;
	createdBy: string;
	updatedAt: string;
}
