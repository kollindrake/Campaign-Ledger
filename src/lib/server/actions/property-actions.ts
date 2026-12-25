import { fail } from '@sveltejs/kit';
import { addProperty, canSeeProperty, applyKitsToEntries, deleteProperty, rerollProperty, reorderProperties, setPropertyValue, togglePin, updateProperty } from '../properties';
import { entryContext, type EntryEvent } from './context';

type Ctx = NonNullable<ReturnType<typeof entryContext>>;
/** A GM-only property answers like one that isn't there to an editor without View GM-only Content. */
const visible = (c: Ctx, id: string) => {
	const p = c.data.properties.find((x) => x.id === id && x.entryId === c.entry.id);
	return !!p && canSeeProperty(c.viewer, c.campaign, c.entry, p);
};

// Entry page actions for the Properties section. Settings need Edit Entries; value
// changes go through setPropertyValue, which also lets a player update the
// character they play.
export const propertyActions = {
	propAdd: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const r = addProperty(c.data, c.campaign, c.viewer, c.entry, await ev.request.formData());
		return 'error' in r ? fail(400, { propError: r.error }) : { propSaved: r.id };
	},
	propUpdate: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const form = await ev.request.formData();
		const id = String(form.get('id') ?? '');
		if (!visible(c, id)) return fail(404);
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
		if (!c?.mayEdit) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		return visible(c, id) && deleteProperty(c.campaign, c.viewer, c.entry, id) ? { propDeleted: id } : fail(404);
	},
	propPin: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		return visible(c, id) && togglePin(c.campaign, c.viewer, c.entry, id) ? { propSaved: id } : fail(404);
	},
	propReorder: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const ids = String((await ev.request.formData()).get('ids') ?? '').split(',').filter(Boolean);
		reorderProperties(c.campaign, c.viewer, c.entry, ids);
		return { propReordered: true };
	},
	propReroll: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const id = String((await ev.request.formData()).get('id') ?? '');
		if (!visible(c, id)) return fail(404);
		const r = rerollProperty(c.data, c.campaign, c.viewer, c.entry, id);
		return 'error' in r ? fail(400, { propError: r.error }) : { propSaved: id };
	},
	kitApply: async (ev: EntryEvent) => {
		const c = entryContext(ev);
		if (!c?.mayEdit) return fail(404);
		const form = await ev.request.formData();
		// one or several kits; a property the page already has is never added twice
		const r = applyKitsToEntries(c.data, c.campaign, c.viewer, form.getAll('kitId').map(String), [c.entry.id], form.get('replace') === 'on');
		return 'error' in r ? fail(400, { propError: r.error }) : { kitApplied: r };
	}
};
