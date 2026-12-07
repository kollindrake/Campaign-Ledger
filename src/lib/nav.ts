import type { EntryKind, NavGroupId } from './types';

export interface KindInfo {
	kind: EntryKind;
	label: string;
	singular: string;
	icon: IconName;
}

export type { IconName } from './icons/registry';
import type { IconName } from './icons/registry';

/** Icons a GM can pick for timeline markers, eras and properties. */
export const MARKER_ICONS: IconName[] = ['star', 'crown', 'sword', 'shield', 'skull', 'flame', 'anchor', 'wave', 'tower', 'bell', 'gem', 'heart', 'flag', 'scroll', 'book', 'pin', 'user', 'moon', 'sun'];

export const KINDS: Record<EntryKind, KindInfo> = {
	character: { kind: 'character', label: 'Characters', singular: 'Character', icon: 'users' },
	location: { kind: 'location', label: 'Locations', singular: 'Location', icon: 'map-pin' },
	faction: { kind: 'faction', label: 'Factions', singular: 'Faction', icon: 'flag' },
	article: { kind: 'article', label: 'Articles', singular: 'Article', icon: 'scroll' },
	calendar: { kind: 'calendar', label: 'Calendars', singular: 'Calendar', icon: 'calendar-days' },
	event: { kind: 'event', label: 'Events', singular: 'Event', icon: 'clock' },
	session: { kind: 'session', label: 'Session logs', singular: 'Session', icon: 'book-open' },
	timeline: { kind: 'timeline', label: 'Timelines', singular: 'Timeline', icon: 'history' }
};

export const NAV_GROUPS: { id: NavGroupId; label: string; icon: IconName; kinds: EntryKind[] }[] = [
	// the World group is the directory tree from Directory Manager (see sidebarTree), not fixed kinds
	{ id: 'world', label: 'World', icon: 'globe', kinds: [] },
	{ id: 'time', label: 'Time', icon: 'hourglass', kinds: ['calendar', 'timeline', 'event'] },
	{ id: 'sessions', label: 'Sessions', icon: 'dices', kinds: ['session'] },
	// not entry kinds: links to campaign configuration (see navFor)
	{ id: 'config', label: 'Campaign Settings', icon: 'settings', kinds: [] }
];

export const LAYOUT_LABELS = {
	explore: 'Exploration',
	session: 'Session',
	directory: 'Directory',
	world: 'World presentation'
} as const;
