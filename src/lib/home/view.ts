import type { CalendarDetail, CardVariant, EntryKind, EntryRef, HomeBlockType, HomeRow, HomepageLayout, LeftOpenView, RichBlock } from '#lib/types';

// What the homepage sends to the browser: rows and blocks with everything
// resolved for one viewer. Block settings that point at entries (ids) are
// never sent; only the cards the viewer may open are.

export interface CardData {
	ref: EntryRef;
	summary: string;
	subtitle: string | null;
	tags: string[];
	updatedAt: string;
	createdAt: string;
	player: string | null;
}

export interface CardPage {
	cards: CardData[];
	total: number;
	pageSize: number;
}

export interface ResolvedLink {
	label: string;
	href: string;
	icon: string;
	style: 'primary' | 'secondary';
	external: boolean;
}

export interface DirectoryNode {
	id: string;
	name: string;
	icon: string;
	description: string;
	/** entries in this category itself */
	count: number;
	/** entries here and in every subcategory */
	total: number;
	gmOnly: boolean;
	children: DirectoryNode[];
}

export interface TimelineItem {
	key: string;
	/** the entry it links to, if any (a timeline element can stand alone) */
	ref: EntryRef | null;
	name: string;
	day: number;
	date: string;
	summary: string;
	/** null when the item has no position relative to today (timeline entries) */
	past: boolean | null;
	/** era heading shown before this item (timeline entries) */
	era?: string;
	gmOnly?: boolean;
}

export interface CalendarWidgetView {
	ref: EntryRef;
	calendar: CalendarDetail;
	today: number;
	todayLabel: string;
	todayWeekday: string;
	events: { day: number; ref: EntryRef }[];
	upcoming: { ref: EntryRef; date: string; relative: string }[];
}

export type BlockView =
	| { type: 'banner'; name: string; subtitle: string; author: string; date: string | null; intro: string; buttons: ResolvedLink[]; width: 'full' | 'container'; showLogo: boolean; titleSize: string }
	| { type: 'campaignHeader'; name: string; subtitle: string; author: string; date: string | null; showLogo: boolean; align: string }
	| { type: 'introduction'; body: RichBlock[]; dropCap: boolean; lead: boolean }
	| { type: 'richText'; body: RichBlock[]; measure: string }
	| { type: 'heading'; text: string; subtitle: string; level: number; align: string; ornament: string }
	| { type: 'quote'; text: string; cite: string; style: string }
	| { type: 'callout'; tone: string; heading: string; body: RichBlock[] }
	| { type: 'divider'; style: string }
	| { type: 'spoiler'; label: string; body: RichBlock[] }
	| { type: 'collapsible'; summary: string; body: RichBlock[]; open: boolean }
	| { type: 'worldPrimer'; intro: string; lead: (CardData & { excerpt: RichBlock[] }) | null; items: CardData[]; variant: CardVariant; columns: number }
	| { type: 'featuredEntry'; card: CardData | null; excerpt: RichBlock[]; variant: CardVariant }
	| { type: 'entryGallery' | 'entryList' | 'characterPortraits' | 'recentUpdated' | 'recentCreated' | 'relatedEntries'; page: CardPage; variant: CardVariant; columns: number }
	| { type: 'entryDirectory'; groups: { kind: EntryKind; label: string; page: CardPage }[] }
	| { type: 'worldDirectory'; title: string; nodes: DirectoryNode[]; style: string; showCounts: boolean; showDescriptions: boolean; enabled: boolean }
	| { type: 'randomEntry'; href: string; label: string; preview: CardData | null; pool: number }
	| { type: 'image'; url: string | null; alt: string; caption: string; height: number; focus: string; href: string | null }
	| { type: 'imageGallery'; images: { url: string; alt: string; caption: string }[]; columns: number; shape: string }
	| { type: 'map'; url: string | null; alt: string; mode: string; height: number; href: string | null; markers: { id: string; x: number; y: number; label: string; ref: EntryRef | null; gmOnly: boolean }[] }
	| { type: 'audio'; url: string; description: string; loop: boolean }
	| { type: 'video'; embed: string | null; provider: string | null; caption: string; aspect: string }
	| { type: 'logo'; size: string; align: string; caption: string }
	| { type: 'calendar'; cal: CalendarWidgetView | null; showMonth: boolean }
	| { type: 'timeline'; era: string; calendarName: string | null; items: TimelineItem[]; orientation: string; href: string }
	| { type: 'upcomingEvents'; rows: { ref: EntryRef; date: string; relative: string }[] }
	| { type: 'recentSessions'; rows: { ref: EntryRef; number: number | null; playedOn: string | null; summary: string }[]; showSummary: boolean }
	| { type: 'previouslyOn'; session: { ref: EntryRef; number: number; playedOn: string; summary: string; leftOpen: LeftOpenView | null } | null }
	| { type: 'statistics'; stats: { label: string; count: number; icon: string; href: string | null }[]; style: string }
	| { type: 'quickLinks'; links: ResolvedLink[]; style: string }
	| { type: 'tableOfContents'; items: { id: string; title: string }[]; style: string }
	| { type: 'columns'; gap: string; widths: number[]; columns: { id: string; blocks: ResolvedBlock[] }[] };

export interface ResolvedBlock {
	id: string;
	type: HomeBlockType;
	title: string;
	showTitle: boolean;
	gmOnly: boolean;
	showOn: 'all' | 'desktop' | 'mobile';
	collapsible: boolean;
	startCollapsed: boolean;
	view: BlockView;
}

export interface ResolvedRow extends Omit<HomeRow, 'columns'> {
	gmOnly: boolean;
	columns: { id: string; blocks: ResolvedBlock[] }[];
}

export interface HomepageView {
	rows: ResolvedRow[];
	spacing: HomepageLayout['spacing'];
	width: HomepageLayout['width'];
}
