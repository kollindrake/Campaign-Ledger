import { fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { templateFromKit, templatesOf, templateUsage } from '#lib/server/templates';
import { campaignsOfWorld } from '#lib/server/worlds';
import { worldConfigContext } from '#lib/server/context';
import type { EntryKind } from '#lib/types';

// A world's page templates, and the campaign kits that can be copied into one.
export const load = ({ params, locals }) => {
	const { data, world } = worldConfigContext(params.campaign, locals.viewer);
	const campaigns = new Map(campaignsOfWorld(data, world.id).map((c) => [c.id, c.name]));
	return {
		world: { id: world.id, name: world.name },
		templates: templatesOf(data, world.id, { includeArchived: true }).map((t) => ({
			id: t.id,
			name: t.name,
			description: t.description,
			kind: KINDS[t.kind].singular,
			fields: t.fields.filter((f) => f.type !== 'section').length,
			used: templateUsage(data, t.id),
			archived: !!t.archivedAt
		})),
		kits: data.propertyKits
			.filter((k) => campaigns.has(k.campaignId))
			.map((k) => ({ id: k.id, name: k.name, campaign: campaigns.get(k.campaignId)!, kinds: k.entryKinds, count: k.properties.length })),
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular }))
	};
};

export const actions = {
	fromKit: async ({ params, locals, request }) => {
		const { data, world, viewer, base } = worldConfigContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const kit = data.propertyKits.find((k) => k.id === form.get('kitId') && data.campaigns.some((c) => c.id === k.campaignId && c.worldId === world.id));
		const kind = String(form.get('kind') ?? '') as EntryKind;
		if (!kit) return fail(400, { kitError: 'Pick a kit from a campaign in this world.' });
		if (!(kind in KINDS)) return fail(400, { kitError: 'Pick the kind of page the template is for.' });
		const t = templateFromKit(data, world, viewer.id, kit, kind);
		redirect(303, `${base}/templates/${t.id}?copied=1`);
	}
};
