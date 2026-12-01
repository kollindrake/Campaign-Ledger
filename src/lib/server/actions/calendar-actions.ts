import { fail } from '@sveltejs/kit';
import { advanceCalendar, createReminder, deleteReminder, readReminderForm, setCalendarDate, updateReminder } from '../calendars';
import { entryContext, type EntryEvent } from './context';

// Entry page actions for calendars and reminders. Reminders can be added from
// any entry page (about that entry) or from a calendar page.
export const calendarActions = {
	reminderSave: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const form = await ev.request.formData();
		const input = readReminderForm(c.data, c.viewer, c.campaign, form);
		if ('error' in input) return fail(400, { reminderError: input.error });
		const id = String(form.get('id') ?? '');
		if (id) {
			const own = c.data.reminders.find((r) => r.id === id && r.campaignId === c.campaign.id);
			if (!own) return fail(404);
			updateReminder(c.campaign, c.viewer, id, input);
			return { reminderSaved: id };
		}
		return { reminderSaved: createReminder(c.data, c.campaign, c.viewer, input).id };
	},
	reminderDelete: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		// on a calendar page only that calendar's own reminders can be deleted
		const ok = deleteReminder(c.campaign, id, c.entry.kind === 'calendar' ? c.entry.id : null);
		return ok ? { reminderDeleted: id } : fail(400, { reminderError: 'That reminder belongs to another calendar. Delete it there.' });
	},
	calAdvance: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm || !c.entry.calendar) return fail(404);
		const days = Number((await ev.request.formData()).get('days'));
		const r = advanceCalendar(c.data, c.campaign, c.viewer, c.entry.id, days);
		return 'error' in r ? fail(400, { calError: r.error }) : { advanced: days, synced: r.synced };
	},
	calSetDate: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm || !c.entry.calendar) return fail(404);
		const f = await ev.request.formData();
		const r = setCalendarDate(c.data, c.campaign, c.viewer, c.entry.id, { year: Number(f.get('year')), month: Number(f.get('month')), day: Number(f.get('day')) });
		return 'error' in r ? fail(400, { calError: r.error }) : { dateSet: true };
	}
};
