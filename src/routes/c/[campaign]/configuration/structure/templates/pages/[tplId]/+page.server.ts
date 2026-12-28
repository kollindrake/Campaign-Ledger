import { error, fail, redirect } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { toMarkdown } from '#lib/richtext';
import { addKitsToTemplate, createTemplate, deleteTemplate, readTemplateForm, setTemplateArchived, setTemplateDirectories, templateDirectories, templateUsage, updateTemplate } from '#lib/server/templates';
import { canViewDirectory } from '#lib/server/access';
import { directoriesOf } from '#lib/server/directories';
import { worldConfigContext } from '#lib/server/context';
import type { PropertyConfig, TemplateField } from '#lib/types';

const str = (v: string | number | null) => (v === null ? '' : String(v));

/** Stored field → the string shape the editor binds to (as in the kit editor), plus its key. */
function editable(p: TemplateField | PropertyConfig) {
	return {
		key: 'key' in p ? p.key : '',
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

function context(params: { campaign: string; tplId: string }, viewer: App.Locals['viewer']) {
	const c = worldConfigContext(params.campaign, viewer);
	const t = params.tplId === 'new' ? null : c.data.templates.find((x) => x.id === params.tplId && x.worldId === c.world.id);
	if (t === undefined) error(404, 'Not found');
	return { ...c, t };
}

export const load = ({ params, locals, url }) => {
	const { data, t, world, campaign, viewer } = context(params, locals.viewer);
	const linked = new Set(t ? templateDirectories(data, t.id).map((d) => d.id) : []);
	return {
		world: { id: world.id, name: world.name },
		visibility: t?.visibility ?? '',
		directories: directoriesOf(data, world.id)
			.filter((d) => !d.archivedAt && canViewDirectory(viewer, campaign, d.id))
			.map((d) => ({ id: d.id, name: d.name, checked: linked.has(d.id), other: !!d.defaultTemplateId && !linked.has(d.id) })),
		kits: data.propertyKits
			.filter((k) => k.campaignId === campaign.id && !k.archivedAt)
			.map((k) => ({ id: k.id, name: k.name, count: k.properties.length })),
		template: t
			? { id: t.id, version: t.updatedAt, name: t.name, description: t.description, kind: t.kind, kindLabel: KINDS[t.kind].singular, fields: t.fields.map(editable), body: toMarkdown(t.body), archived: !!t.archivedAt, used: templateUsage(data, t.id) }
			: null,
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind, label: k.singular })),
		saved: url.searchParams.has('saved'),
		copied: url.searchParams.has('copied'),
		synced: url.searchParams.get('synced')
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { data, world, campaign, viewer, t, base } = context(params, locals.viewer);
		const form = await request.formData();
		const input = readTemplateForm(data, world, form, t ?? undefined);
		if ('error' in input) return fail(400, { error: input.error });
		// directories this viewer can't open aren't in the form: they stay as they are, whatever the request says
		const canOpen = (id: string) => canViewDirectory(viewer, campaign, id);
		const dirs = [...form.getAll('directoryIds').map(String).filter(canOpen), ...(t ? templateDirectories(data, t.id).map((d) => d.id).filter((id) => !canOpen(id)) : [])];
		if (!t) {
			const created = createTemplate(world, viewer.id, input);
			setTemplateDirectories(created.id, dirs);
			redirect(303, `${base}/${created.id}?saved=1`);
		}
		const r = updateTemplate(t.id, viewer.id, input);
		setTemplateDirectories(t.id, dirs);
		redirect(303, `${base}/${t.id}?saved=1&synced=${r.pages}`);
	},
	archive: async ({ params, locals, request }) => {
		const { viewer, t } = context(params, locals.viewer);
		if (!t) return fail(404);
		setTemplateArchived(t.id, viewer.id, (await request.formData()).get('restore') !== 'true');
		return { archivedNow: true };
	},
	addKits: async ({ params, locals, request }) => {
		const { data, viewer, t, campaign } = context(params, locals.viewer);
		if (!t) return fail(404);
		const ids = new Set((await request.formData()).getAll('kitId').map(String));
		const kits = data.propertyKits.filter((k) => ids.has(k.id) && k.campaignId === campaign.id && !k.archivedAt);
		const r = addKitsToTemplate(data, t.id, viewer.id, kits);
		if ('error' in r) return fail(400, { kitError: r.error });
		return { kitsAdded: r };
	},
	remove: async ({ params, locals }) => {
		const { data, t, base } = context(params, locals.viewer);
		if (!t) return fail(404);
		const r = deleteTemplate(data, t.id);
		if ('error' in r) return fail(400, { error: r.error });
		redirect(303, `${base}`);
	}
};
