import { error, fail } from '@sveltejs/kit';
import { configContext } from '#lib/server/context';
import { directoryOf, folderOptions } from '#lib/server/directory';
import { discardHomepageDraft, homepageEditorState, publishHomepage, saveHomepageDraft } from '#lib/server/homepage';
import { mutate } from '#lib/server/store';
import { saveBannerUpload } from '#lib/server/themes';
import { pickableEntries } from '#lib/server/relations';
import { visibleEntries } from '#lib/server/access';

// Appearance → Homepage builder (GMs only). Every change is saved as the GM's
// private draft; Publish makes it the campaign's homepage.

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	// Game Masters only (not Assistant Game Masters): see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
	const visible = visibleEntries(data, viewer, campaign);
	// Directories from Directory Manager, then any legacy encyclopedia categories still referenced by blocks.
	const ordered: { id: string; name: string; depth: number }[] = folderOptions(data, viewer, campaign)
		.filter((f) => !f.archived)
		.map((f) => ({ id: f.id, name: f.path.split(' / ').at(-1)!, depth: f.depth }));
	const legacy = directoryOf(campaign);
	if (legacy.enabled) {
		const depth = (id: string | null): number => {
			let d = 0;
			for (let p = legacy.categories.find((c) => c.id === id)?.parentId ?? null; p && d < 6; d++) p = legacy.categories.find((c) => c.id === p)?.parentId ?? null;
			return d;
		};
		const walk = (parent: string | null) => {
			for (const c of legacy.categories.filter((x) => x.parentId === parent)) {
				ordered.push({ id: c.id, name: `${c.name} (old category)`, depth: depth(c.id) });
				walk(c.id);
			}
		};
		walk(null);
	}
	return {
		editor: homepageEditorState(campaign, viewer.id),
		layoutId: campaign.layout,
		entries: pickableEntries(data, viewer, campaign),
		calendars: visible.filter((e) => e.kind === 'calendar').map((e) => ({ id: e.id, name: e.name })),
		categories: ordered,
		directoryEnabled: true,
		tags: [...new Set(visible.flatMap((e) => (e.tags ?? []).map((t) => t.toLocaleLowerCase())))].sort()
	};
};

async function layoutFrom(request: Request) {
	const form = await request.formData();
	try {
		return { layout: JSON.parse(String(form.get('layout') ?? '{}')), activate: form.get('activate') === 'on' };
	} catch {
		return null;
	}
}

export const actions = {
	draft: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const got = await layoutFrom(request);
		if (!got) return fail(400, { message: 'The layout could not be read.' });
		saveHomepageDraft(campaign.id, viewer, got.layout);
		return { done: 'draft' };
	},
	publish: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const got = await layoutFrom(request);
		if (!got) return fail(400, { message: 'The layout could not be read.' });
		publishHomepage(campaign.id, viewer, got.layout);
		if (got.activate) {
			mutate((d) => {
				d.campaigns.find((c) => c.id === campaign.id)!.layout = 'world';
			});
		}
		return { done: 'publish' };
	},
	discard: async ({ params, locals }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		discardHomepageDraft(campaign.id, viewer);
		return { done: 'discard' };
	},
	upload: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const saved = saveBannerUpload(campaign.id, Buffer.from(await file.arrayBuffer()), 8 * 1024 * 1024);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { done: 'upload', file: saved.file };
	}
};
