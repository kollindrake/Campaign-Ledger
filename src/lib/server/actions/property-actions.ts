import { fail } from '@sveltejs/kit';
import { addProperty, applyKitsToEntries, deleteProperty, rerollProperty, reorderProperties, setPropertyValue, togglePin, updateProperty } from '../properties';
import { entryContext, type EntryEvent } from './context';

// Entry page actions for the Properties section. Settings are GM-only; value
// changes go through setPropertyValue, which also lets a player update the
// character they play.
export const propertyActions = {
	propAdd: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const r = addProperty(c.data, c.campaign, c.viewer, c.entry, await ev.request.formData());
		return 'error' in r ? fail(400, { propError: r.error }) : { propSaved: r.id };
	},
	propUpdate: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const form = await ev.request.formData();
		const id = String(form.get('id') ?? '');
		const r = updateProperty(c.data, c.campaign, c.viewer, c.entry, id, form);
		return 'error' in r ? fail(400, { propError: r.error, propId: id }) : { propSaved: id };
	},
	propValue: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c) return fail(404);
		const form = await ev.request.formData();
		const id = String(form.get('id') ?? '');
		const raw = form.has('value') ? String(form.get('value')) : null;
		const r = setPropertyValue(c.data, c.campaign, c.viewer, c.entry, id, raw);
		return 'error' in r ? fail(400, { propError: r.error, propId: id }) : { propSaved: id };
	},
	propDelete: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		return deleteProperty(c.campaign, c.viewer, c.entry, id) ? { propDeleted: id } : fail(404);
	},
	propPin: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		return togglePin(c.campaign, c.viewer, c.entry, id) ? { propSaved: id } : fail(404);
	},
	propReorder: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const ids = String((await ev.request.formData()).get('ids') ?? '').split(',').filter(Boolean);
		reorderProperties(c.campaign, c.viewer, c.entry, ids);
		return { propReordered: true };
	},
	propReroll: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		const r = rerollProperty(c.data, c.campaign, c.viewer, c.entry, id);
		return 'error' in r ? fail(400, { propError: r.error }) : { propSaved: id };
	},
	kitApply: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.gm) return fail(404);
		const form = await ev.request.formData();
		// one or several kits; a property the page already has is never added twice
		const r = applyKitsToEntries(c.data, c.campaign, c.viewer, form.getAll('kitId').map(String), [c.entry.id], form.get('replace') === 'on');
		return 'error' in r ? fail(400, { propError: r.error }) : { kitApplied: r };
	}
};
