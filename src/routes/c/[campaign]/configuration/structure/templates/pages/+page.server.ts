import { canViewDirectory } from '#lib/server/access';
import { fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { toMarkdown } from '#lib/richtext';
import { worldConfigContext } from '#lib/server/context';
import { previewFields, uploadedText } from '#lib/server/template-library';
import {
	duplicateTemplate,
	importTemplates,
	readExportFile,
	setTemplateArchived,
	TEMPLATE_FORMAT,
	templateDirectories,
	templateFromKit,
	templatesOf,
	templateUsage
} from '#lib/server/templates';
import { campaignsOfWorld } from '#lib/server/worlds';
import type { EntryKind } from '#lib/types';

// Campaign Settings → Structure → Templates → Page Templates: the world's page
// templates (list, preview, duplicate, archive, import, export), and the
// campaign kits that can be copied into a new one. Needs
// Manage Templates (worldConfigContext).
export const load = ({ params, locals }) => {
	const { data, world, campaign, viewer, base } = worldConfigContext(params.campaign, locals.viewer);
	const campaigns = new Map(campaignsOfWorld(data, world.id).map((c) => [c.id, c.name]));
	return {
		world: { id: world.id, name: world.name },
		templates: templatesOf(data, world.id, { includeArchived: true }).map((t) => ({
			id: t.id,
			name: t.name,
			description: t.description,
			href: `${base}/${t.id}`,
			kinds: [t.kind],
			fields: previewFields(t.fields),
			used: templateUsage(data, t.id),
			createdAt: t.createdAt,
			updatedAt: t.updatedAt,
			archived: !!t.archivedAt,
			gmOnly: t.visibility === 'gm',
			directories: templateDirectories(data, t.id)
				.filter((d) => canViewDirectory(viewer, campaign, d.id))
				.map((d) => d.name),
			body: toMarkdown(t.body)
		})),
		kits: data.propertyKits
			.filter((k) => campaigns.has(k.campaignId) && !k.archivedAt)
			.map((k) => ({ id: k.id, name: k.name, campaign: campaigns.get(k.campaignId)!, kinds: k.entryKinds, count: k.properties.length })),
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind as string, label: k.singular })),
		base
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
		redirect(303, `${base}/${t.id}?copied=1`);
	},
	duplicate: async ({ params, locals, request }) => {
		const { data, world, viewer } = worldConfigContext(params.campaign, locals.viewer);
		const t = duplicateTemplate(data, world, viewer.id, String((await request.formData()).get('id') ?? ''));
		if (!t) return fail(404, { error: 'That template no longer exists.' });
		return { message: `Made “${t.name}”. Pages stay on the original.` };
	},
	archive: async ({ params, locals, request }) => {
		const { data, world, viewer } = worldConfigContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const t = data.templates.find((x) => x.id === form.get('id') && x.worldId === world.id);
		if (!t) return fail(404, { error: 'That template no longer exists.' });
		const archive = form.get('restore') !== 'true';
		setTemplateArchived(t.id, viewer.id, archive);
		return { message: archive ? `Archived “${t.name}”. Pages that use it keep it; new pages can't pick it.` : `Restored “${t.name}”.` };
	},
	import: async ({ params, locals, request }) => {
		const { data, world, viewer } = worldConfigContext(params.campaign, locals.viewer);
		const text = await uploadedText(await request.formData());
		if (typeof text !== 'string') return fail(400, text);
		const items = readExportFile(text, TEMPLATE_FORMAT);
		if ('error' in items) return fail(400, items);
		const r = importTemplates(data, world, viewer.id, items);
		if ('error' in r) return fail(400, r);
		return { message: `Imported ${r.imported} ${r.imported === 1 ? 'template' : 'templates'}.` };
	}
};
