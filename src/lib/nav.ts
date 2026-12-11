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
	| 'map'
	| 'hand'
	| 'target'
	| 'brush'
	| 'line'
	| 'eraser'
	| 'eyedropper'
	| 'marquee'
	| 'bucket'
	| 'undo'
	| 'redo'
	| 'grid'
	| 'hash'
	| 'lock'
	| 'unlock'
	| 'pin-off'
	| 'plus'
	| 'download'
	| 'trash'
	| 'hexagon'
	| 'castle'
	| 'border'
	| 'sliders'
	| 'edit'
	| 'check';

export const KINDS: Record<EntryKind, KindInfo> = {
	character: { kind: 'character', label: 'Characters', singular: 'Character', icon: 'user' },
	location: { kind: 'location', label: 'Locations', singular: 'Location', icon: 'pin' },
	faction: { kind: 'faction', label: 'Factions', singular: 'Faction', icon: 'flag' },
	article: { kind: 'article', label: 'Articles', singular: 'Article', icon: 'scroll' },
	calendar: { kind: 'calendar', label: 'Calendars', singular: 'Calendar', icon: 'calendar' },
	event: { kind: 'event', label: 'Events', singular: 'Event', icon: 'clock' },
	session: { kind: 'session', label: 'Session logs', singular: 'Session', icon: 'book' }
};

export const NAV_GROUPS: { id: NavGroupId; label: string; icon: IconName; kinds: EntryKind[] }[] = [
	{ id: 'world', label: 'World', icon: 'globe', kinds: ['character', 'location', 'faction', 'article'] },
	{ id: 'time', label: 'Timekeeping', icon: 'hourglass', kinds: ['calendar', 'event'] },
	{ id: 'sessions', label: 'Session material', icon: 'dice', kinds: ['session'] }
];

export const LAYOUT_LABELS = {
	explore: 'Exploration',
	session: 'Session',
	directory: 'Directory'
} as const;
