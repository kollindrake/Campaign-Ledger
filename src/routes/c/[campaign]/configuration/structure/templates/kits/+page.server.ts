import { error, fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { campaignContext } from '#lib/server/context';
import { isGm } from '#lib/server/entries';
import { duplicateKit, entriesUsingKit, kitsFor, kitUsage, setKitArchived } from '#lib/server/properties';
import { previewFields, uploadedText } from '#lib/server/template-library';
import { importKits, KIT_FORMAT, readExportFile } from '#lib/server/templates';

// Campaign Settings → Structure → Templates → Property Kits. Game Masters and
// Assistant Game Masters manage kits; players see the kits shared with
// members (read only, GM-only properties left out).
export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = campaignContext(params.campaign, locals.viewer);
	const gm = isGm(campaign, viewer);
	const base = `/c/${campaign.slug}/configuration/structure/templates/kits`;
	return {
		isGm: gm,
		base,
		kits: kitsFor(data, viewer, campaign, undefined, { includeArchived: gm }).map((k) => ({
			id: k.id,
			name: k.name,
			description: k.description,
			href: gm ? `${base}/${k.id}` : null,
			kinds: k.entryKinds as string[],
			fields: previewFields(gm ? k.properties : k.properties.filter((p) => p.visibility !== 'gm')),
			used: gm ? kitUsage(data, k.id) : entriesUsingKit(data, viewer, campaign, k.id).length,
			createdAt: k.createdAt ?? null,
			updatedAt: k.updatedAt,
			archived: !!k.archivedAt,
			gmOnly: k.visibility === 'gm'
		})),
		kinds: Object.values(KINDS).map((k) => ({ value: k.kind as string, label: k.singular }))
	};
};

function gmContext(slug: string, viewer: App.Locals['viewer']) {
	const ctx = campaignContext(slug, viewer);
	if (!isGm(ctx.campaign, ctx.viewer)) error(404, 'Not found');
	return ctx;
}

export const actions = {
	duplicate: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const id = duplicateKit(campaign, viewer, String((await request.formData()).get('id') ?? ''));
		if (!id) return fail(404, { error: 'That kit no longer exists.' });
		return { message: 'Kit duplicated. The copy has not been applied anywhere.' };
	},
	archive: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const archive = form.get('restore') !== 'true';
		const k = setKitArchived(campaign, viewer, String(form.get('id') ?? ''), archive);
		if (!k) return fail(404, { error: 'That kit no longer exists.' });
		return { message: archive ? `Archived “${k.name}”. Properties it added stay on their pages; it can't be applied until restored.` : `Restored “${k.name}”.` };
	},
	import: async ({ params, locals, request }) => {
		const { data, campaign, viewer } = gmContext(params.campaign, locals.viewer);
		const text = await uploadedText(await request.formData());
		if (typeof text !== 'string') return fail(400, text);
		const items = readExportFile(text, KIT_FORMAT);
		if ('error' in items) return fail(400, items);
		const r = importKits(data, campaign, viewer, items);
		if ('error' in r) return fail(400, r);
		return { message: `Imported ${r.imported} ${r.imported === 1 ? 'kit' : 'kits'}.` };
	}
};
