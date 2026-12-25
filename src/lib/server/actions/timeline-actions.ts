import { fail } from '@sveltejs/kit';
import { deleteElement, deleteEra, readElementForm, readEraForm, reorderElements, reorderEras, saveElement, saveEra, setEraSort } from '../timelines';
import { entryContext, type EntryEvent } from './context';

// Entry page actions for a timeline's eras and elements (Edit Entries only).
function timeline(ev: EntryEvent) {
	const c = entryContext(ev);
	return c?.mayEdit && c.entry.kind === 'timeline' ? c : null;
}

export const timelineActions = {
	eraSave: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		const form = await ev.request.formData();
		const input = readEraForm(form);
		if ('error' in input) return fail(400, { tlError: input.error });
		const id = saveEra(c.data, c.campaign, c.viewer, c.entry.id, String(form.get('id') ?? '') || null, input);
		return id ? { tlSaved: id } : fail(404);
	},
	eraDelete: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		return deleteEra(c.data, c.campaign, c.viewer, c.entry.id, String((await ev.request.formData()).get('id') ?? '')) ? { tlDeleted: true } : fail(404);
	},
	eraReorder: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		reorderEras(c.data, c.campaign, c.viewer, c.entry.id, String((await ev.request.formData()).get('ids') ?? '').split(',').filter(Boolean));
		return { tlSaved: 'order' };
	},
	eraSort: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		const f = await ev.request.formData();
		return setEraSort(c.entry.id, String(f.get('id') ?? ''), f.get('sort') === 'manual' ? 'manual' : 'auto') ? { tlSaved: 'sort' } : fail(404);
	},
	elSave: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		const form = await ev.request.formData();
		const input = readElementForm(c.data, c.viewer, c.campaign, c.entry.id, form);
		if ('error' in input) return fail(400, { tlError: input.error });
		const id = saveElement(c.data, c.campaign, c.viewer, c.entry.id, String(form.get('id') ?? '') || null, input);
		return id ? { tlSaved: id } : fail(404);
	},
	elDelete: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		return deleteElement(c.data, c.campaign, c.viewer, c.entry.id, String((await ev.request.formData()).get('id') ?? '')) ? { tlDeleted: true } : fail(404);
	},
	elReorder: async (ev: EntryEvent) => {
		const c = timeline(ev);
		if (!c) return fail(404);
		const f = await ev.request.formData();
		const ok = reorderElements(c.data, c.campaign, c.viewer, c.entry.id, String(f.get('eraId') ?? '') || null, String(f.get('ids') ?? '').split(',').filter(Boolean));
		return ok ? { tlSaved: 'order' } : fail(404);
	}
};
