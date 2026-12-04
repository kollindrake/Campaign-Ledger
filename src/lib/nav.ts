import type { EntryKind, NavGroupId } from './types';

export interface KindInfo {
	kind: EntryKind;
	label: string;
	singular: string;
	icon: IconName;
}

export type IconName =
	| 'home'
	| 'bookmark'
	| 'bookmark-fill'
	| 'search'
	| 'user'
	| 'users'
	| 'pin'
	| 'flag'
	| 'scroll'
	| 'calendar'
	| 'clock'
	| 'book'
	| 'settings'
	| 'chevron'
	| 'menu'
	| 'close'
	| 'sidebar'
	| 'globe'
	| 'hourglass'
	| 'dice'
	| 'swap'
	| 'eye-off'
	| 'external'
	| 'palette'
	| 'link'
	| 'refresh'
	| 'bag'
	| 'alert'
	| 'check'
	| 'web'
	| 'plus'
	| 'download'
	| 'fit'
	| 'image'
	| 'file'
	| 'trash'
	| 'edit'
	| 'list'
	| 'star'
	| 'crown'
	| 'sword'
	| 'skull'
	| 'flame'
	| 'anchor'
	| 'wave'
	| 'tower'
	| 'bell'
	| 'shield'
	| 'gem'
	| 'heart'
	| 'grip'
	| 'timeline'
	| 'kit'
	| 'plug'
	| 'up'
	| 'down'
	| 'moon'
	| 'sun';

/** Icons a GM can pick for timeline markers, eras and properties. */
export const MARKER_ICONS: IconName[] = ['star', 'crown', 'sword', 'shield', 'skull', 'flame', 'anchor', 'wave', 'tower', 'bell', 'gem', 'heart', 'flag', 'scroll', 'book', 'pin', 'user', 'moon', 'sun'];

export const KINDS: Record<EntryKind, KindInfo> = {
	character: { kind: 'character', label: 'Characters', singular: 'Character', icon: 'user' },
	location: { kind: 'location', label: 'Locations', singular: 'Location', icon: 'pin' },
	faction: { kind: 'faction', label: 'Factions', singular: 'Faction', icon: 'flag' },
	article: { kind: 'article', label: 'Articles', singular: 'Article', icon: 'scroll' },
	calendar: { kind: 'calendar', label: 'Calendars', singular: 'Calendar', icon: 'calendar' },
	event: { kind: 'event', label: 'Events', singular: 'Event', icon: 'clock' },
	session: { kind: 'session', label: 'Session logs', singular: 'Session', icon: 'book' },
	timeline: { kind: 'timeline', label: 'Timelines', singular: 'Timeline', icon: 'timeline' }
};

export const NAV_GROUPS: { id: NavGroupId; label: string; icon: IconName; kinds: EntryKind[] }[] = [
	// the World group is the directory tree from Directory Manager (see sidebarTree), not fixed kinds
	{ id: 'world', label: 'World', icon: 'globe', kinds: [] },
	{ id: 'time', label: 'Time', icon: 'hourglass', kinds: ['calendar', 'timeline', 'event'] },
	{ id: 'sessions', label: 'Sessions', icon: 'dice', kinds: ['session'] },
	// not entry kinds: links to campaign configuration (see navFor)
	{ id: 'config', label: 'Configuration', icon: 'kit', kinds: [] }
];

export const LAYOUT_LABELS = {
	explore: 'Exploration',
	session: 'Session',
	directory: 'Directory',
	world: 'World presentation'
} as const;
