import { fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { TONE_INFO } from '#lib/relations';
import { createType, deleteType, FIELD_TYPES, readTypeForm, setTypeArchived, typesOf, updateType, usageCounts } from '#lib/server/relationship-types';
import { worldConfigContext } from '#lib/server/context';
import type { EntryKind } from '#lib/types';

// A world's relationship types: names both ways, allowed kinds, fields.
export const load = ({ params, locals }) => {
	const { data, world } = worldConfigContext(params.campaign, locals.viewer);
	const used = usageCounts(data, world.id);
	return {
		world: { id: world.id, name: world.name },
		types: typesOf(data, world.id, { includeArchived: true }).map((t) => ({
			id: t.id,
			name: t.name,
			inverseName: t.inverseName,
			tone: t.tone,
			fromKinds: t.fromKinds,
			toKinds: t.toKinds,
			fields: t.fields,
			archived: !!t.archivedAt,
			used: used.get(t.id) ?? 0
		})),
		kinds: (Object.keys(KINDS) as EntryKind[]).map((k) => ({ value: k, label: KINDS[k].label })),
		fieldTypes: FIELD_TYPES,
		tones: Object.entries(TONE_INFO).map(([value, t]) => ({ value, label: t.label }))
	};
};

function typeIn(params: { campaign: string }, viewer: App.Locals['viewer'], id: string) {
	const c = worldConfigContext(params.campaign, viewer);
	const t = c.data.relationshipTypes.find((x) => x.id === id && x.worldId === c.world.id);
	return { ...c, t };
}

export const actions = {
	create: async ({ params, locals, request }) => {
		const { data, world, viewer } = worldConfigContext(params.campaign, locals.viewer);
		const input = readTypeForm(data, world, await request.formData());
		if ('error' in input) return fail(400, { typeError: input.error, typeId: 'new' });
		const t = createType(data, world, viewer.id, input);
		return { saved: t.name, typeId: t.id };
	},
	update: async ({ params, locals, request }) => {
		const form = await request.formData();
		const { data, world, viewer, t } = typeIn(params, locals.viewer, String(form.get('id') ?? ''));
		if (!t) return fail(404);
		const input = readTypeForm(data, world, form, t);
		if ('error' in input) return fail(400, { typeError: input.error, typeId: t.id });
		const { relabelled } = updateType(t.id, viewer.id, input);
		return { saved: input.name, typeId: t.id, relabelled };
	},
	archive: async ({ params, locals, request }) => {
		const form = await request.formData();
		const { viewer, t } = typeIn(params, locals.viewer, String(form.get('id') ?? ''));
		if (!t) return fail(404);
		const archive = form.get('restore') !== 'true';
		setTypeArchived(t.id, viewer.id, archive);
		return { archived: archive ? t.name : null, restored: archive ? null : t.name };
	},
	remove: async ({ params, locals, request }) => {
		const form = await request.formData();
		const { data, t } = typeIn(params, locals.viewer, String(form.get('id') ?? ''));
		if (!t) return fail(404);
		const r = deleteType(data, t.id);
		if ('error' in r) return fail(400, { typeError: r.error, typeId: t.id });
		return { removed: t.name };
	}
};
