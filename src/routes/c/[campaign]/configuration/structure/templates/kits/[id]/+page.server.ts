import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { isGm } from '#lib/server/entries';
import { applyKitToEntries, deleteKit, entriesUsingKit, readKitForm, saveKit } from '#lib/server/properties';
import { pickableEntries } from '#lib/server/relations';
import type { PropertyConfig } from '#lib/types';

function gmContext(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (!isGm(ctx.campaign, ctx.viewer)) error(404, 'Not found');
	return ctx;
}

const str = (v: string | number | null) => (v === null ? '' : String(v));

/** Stored config → the string shape the editor binds to. */
function editable(p: PropertyConfig) {
	return {
		name: p.name,
		type: p.type,
		description: p.description,
		visibility: p.visibility,
		pinned: p.pinned,
		icon: p.icon ?? '',
		min: p.min ?? '',
		max: p.max ?? '',
		defaultValue: p.type === 'checkbox' ? (p.defaultValue === true ? 'true' : '') : str(p.defaultValue as string | number | null),
		formula: p.formula ?? '',
		options: p.options.join('\n'),
		random: p.random ?? '',
		value: ''
	};
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = gmContext(params.campaign, locals.viewer);
	const kit = params.id === 'new' ? null : data.propertyKits.find((k) => k.id === params.id && k.campaignId === campaign.id);
	if (kit === undefined) error(404, 'Not found');
	return {
		kit: kit
			? { id: kit.id, name: kit.name, description: kit.description, entryKinds: kit.entryKinds, visibility: kit.visibility, properties: kit.properties.map(editable) }
			: null,
		kinds: Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label })),
		entries: pickableEntries(data, viewer, campaign),
		usedBy: kit ? entriesUsingKit(data, viewer, campaign, kit.id) : []
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const input = readKitForm(form);
		if ('error' in input) return fail(400, { error: input.error });
		const id = saveKit(campaign, viewer, params.id === 'new' ? null : params.id, input);
		redirect(303, `/c/${campaign.slug}/configuration/structure/templates/kits/${id}?saved=1`);
	},
	delete: async ({ params, locals }) => {
		const { campaign } = gmContext(params.campaign, locals.viewer);
		if (!deleteKit(campaign, params.id)) return fail(404, { error: 'That kit no longer exists.' });
		redirect(303, `/c/${campaign.slug}/configuration/structure/templates/kits?deleted=1`);
	},
	apply: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const r = applyKitToEntries(data, campaign, viewer, params.id, form.getAll('ids').map(String), form.get('replace') === 'on');
		if ('error' in r) return fail(400, { applyError: r.error });
		return { applied: r };
	}
};
