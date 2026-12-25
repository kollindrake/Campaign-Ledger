import { error, fail } from '@sveltejs/kit';
import { KINDS } from '#lib/nav';
import { directoryOptions } from '#lib/server/directories';
import { parentLoop, updatePagePlacement, type PageMove } from '#lib/server/pages';
import { canView, mayEdit, placementBlocked } from '#lib/server/access';
import { setPageTemplate, templatesOf } from '#lib/server/templates';
import { campaignsOfWorld, worldAdminContext } from '#lib/server/worlds';
import { entryKey } from '#lib/entry-url';

// Where a page lives: its address, directory, parent page and who shares it.
// The text itself is edited in a campaign (the same editor everywhere).
function context(params: { worldId: string; pageId: string }, viewer: App.Locals['viewer']) {
	const c = worldAdminContext(params.worldId, viewer);
	const page = c.data.entries.find((e) => e.id === params.pageId && e.worldId === c.world.id && !e.deletedAt);
	// the campaign whose rules apply: one where this viewer may edit the entry
	const campaign = page && campaignsOfWorld(c.data, c.world.id).find((x) => mayEdit(viewer, x, page));
	if (!page || !campaign) error(404, 'Not found');
	return { ...c, page, campaign };
}

export const load = ({ params, locals, url }) => {
	const { data, world, page, viewer, campaign } = context(params, locals.viewer);
	const campaigns = campaignsOfWorld(data, world.id);
	const editIn = campaigns.filter((c) => mayEdit(viewer, c, page));
	return {
		created: url.searchParams.get('created') === '1',
		page: {
			id: page.id,
			name: page.name,
			kind: KINDS[page.kind].singular,
			slug: page.slug,
			directoryId: page.directoryId,
			parentId: page.parentId,
			campaignId: page.campaignId,
			visibility: page.visibility,
			templateId: page.templateId ?? null
		},
		templates: templatesOf(data, world.id, { kind: page.kind, includeArchived: true })
			.filter((t) => !t.archivedAt || t.id === page.templateId)
			.map((t) => ({ id: t.id, name: t.name, archived: !!t.archivedAt })),
		directories: directoryOptions(data, world.id).filter((d) => d.id === page.directoryId || !placementBlocked(viewer, campaign, d.id)),
		parents: data.entries
			.filter((e) => e.worldId === world.id && !e.deletedAt && e.id !== page.id && canView(viewer, campaign, e) && !parentLoop(data, page.id, e.id))
			.sort((a, b) => a.name.localeCompare(b.name))
			.map((e) => ({ id: e.id, name: e.name })),
		campaigns: campaigns.map((c) => ({ id: c.id, name: c.name })),
		editIn: editIn.map((c) => ({ name: c.name, href: `/c/${c.slug}/e/${entryKey(page)}?mode=edit` })),
		oldAddresses: data.slugRedirects.filter((r) => r.type === 'page' && r.targetId === page.id).map((r) => r.slug)
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { data, page, viewer, campaign } = context(params, locals.viewer);
		const form = await request.formData();
		const s = (k: string) => String(form.get(k) ?? '').trim();
		const change: PageMove = {
			slug: s('slug'),
			directoryId: s('directoryId') || null,
			parentId: s('parentId') || null,
			scope: { campaignId: s('scope') && s('scope') !== 'world' ? s('scope') : null }
		};
		if (change.directoryId !== page.directoryId) {
			const blocked = placementBlocked(viewer, campaign, change.directoryId ?? null);
			if (blocked) return fail(400, { error: blocked });
		}
		const parent = change.parentId && change.parentId !== page.parentId ? data.entries.find((e) => e.id === change.parentId) : null;
		if (parent && !mayEdit(viewer, campaign, parent)) return fail(400, { error: 'Pick a parent page you can edit.' });
		const r = updatePagePlacement(data, viewer.id, page.id, change);
		if ('error' in r) return fail(400, { error: r.error });
		return { saved: true };
	},
	template: async ({ params, locals, request }) => {
		const { data, page, viewer } = context(params, locals.viewer);
		const id = String((await request.formData()).get('templateId') ?? '') || null;
		const r = setPageTemplate(data, viewer.id, page.id, id);
		if ('error' in r) return fail(400, { templateError: r.error });
		return { templateSaved: true, added: r.added };
	}
};
