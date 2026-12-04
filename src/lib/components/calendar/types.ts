import type { EntryRef, ReminderRecurrence } from '#lib/types';

export interface Item {
	key: string;
	type: 'reminder' | 'event';
	id: string;
	title: string;
	description: string;
	start: number;
	end: number;
	color: string | null;
	gmOnly: boolean;
	recurrence: ReminderRecurrence | null;
	ref: EntryRef | 'removed' | null;
	inheritedFrom: EntryRef | null;
	calendarId: string;
}

export const RECURRENCE_LABEL: Record<ReminderRecurrence, string> = { none: '', yearly: 'every year', monthly: 'every month', weekly: 'every week' };
