import { error, fail } from '@sveltejs/kit';
import { coverOptions, saveCover } from '#lib/server/campaign-settings';
import { configContext } from '#lib/server/context';
import { deleteFromLibrary, discardDraft, editorState, libraryFor, publish, restorePrevious, saveBannerUpload, saveDraft, saveToLibrary, stylesheetFor } from '#lib/server/themes';
import { everyoneCanLoad } from '#lib/server/entry-images';
import { listUploads } from '#lib/server/thumbnails';
import { normalizeTheme, FONTS, THEME_SELECTORS } from '#lib/theme';
import { scopeCustomCss } from '#lib/theme-css';
import { applySiteIcon, prepareSiteIcon } from '#lib/server/site-icon';
import { defaultIconLayout } from '#lib/site-icon';

// Appearance editor (GMs only). Drafts are private to the editing GM until
// published. Custom CSS that doesn't parse can't be published.

function gmOnly(slug: string, viewer: App.Locals['viewer']) {
	// needs Manage Campaign: see configContext
	const ctx = configContext(slug, viewer);
	return ctx;
}

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = gmOnly(params.campaign, locals.viewer);
	return {
		editor: editorState(data, campaign.id, viewer.id),
		library: libraryFor(data, campaign.id).map((t) => ({ id: t.id, name: t.name, theme: t.theme, savedAt: t.savedAt, savedBy: t.savedBy })),
		// the stored campaign accent: what Colours → Accent falls back to when unset
		accent: campaign.accent,
		cover: { preset: campaign.coverPreset, options: coverOptions() },
		// uploaded images the sidebar cover can be picked from: only ones every member may already see
		uploads: listUploads(campaign.id).map((u) => u.file).filter((f) => everyoneCanLoad(data, campaign, f)),
		fonts: FONTS,
		selectors: THEME_SELECTORS,
		otherCampaigns: data.campaigns.filter((c) => c.id !== campaign.id && c.members.some((m) => m.userId === viewer.id)).map((c) => c.name)
	};
};

async function themeFrom(request: Request) {
	const form = await request.formData();
	try {
		return normalizeTheme(JSON.parse(String(form.get('theme') ?? '{}')));
	} catch {
		return null;
	}
}

export const actions = {
	preview: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const theme = await themeFrom(request);
		if (!theme) return fail(400, { message: 'The theme could not be read.' });
		saveDraft(campaign.id, viewer, theme);
		const { problems } = stylesheetFor(campaign.id, campaign.accent, theme, `/c/${campaign.slug}/theme-assets`);
		return { done: 'preview', problems };
	},
	publish: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const theme = await themeFrom(request);
		if (!theme) return fail(400, { message: 'The theme could not be read.' });
		const scoped = scopeCustomCss(theme.customCss, campaign.id);
		if (scoped.failed) {
			return fail(400, { message: 'Fix the custom CSS before publishing: it could not be read.', problems: scoped.problems });
		}
		publish(campaign.id, viewer, theme);
		return { done: 'publish', problems: scoped.problems };
	},
	discard: async ({ params, locals }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		discardDraft(campaign.id, viewer);
		return { done: 'discard' };
	},
	restore: async ({ params, locals }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		if (!restorePrevious(campaign.id, viewer)) return fail(400, { message: 'There is no earlier version to restore.' });
		return { done: 'restore' };
	},
	librarySave: async ({ params, locals, request }) => {
		const { campaign, viewer } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		let theme: unknown;
		try {
			theme = JSON.parse(String(form.get('theme') ?? '{}'));
		} catch {
			return fail(400, { message: 'The theme could not be read.' });
		}
		const saved = saveToLibrary(campaign.id, viewer, String(form.get('name') ?? ''), theme);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { done: 'librarySave' };
	},
	libraryDelete: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		deleteFromLibrary(campaign.id, String((await request.formData()).get('id') ?? ''));
		return { done: 'libraryDelete' };
	},
	cover: async ({ params, locals, request }) => {
		// Campaign artwork (sidebar, "Cover art" banner, sign-in page): saved straight away, not part of the theme draft.
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const problem = saveCover(campaign.id, String((await request.formData()).get('cover') ?? ''));
		if (problem) return fail(400, { message: problem.error });
		return { done: 'cover' };
	},
	upload: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const file = form.get('banner');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const bytes = Buffer.from(await file.arrayBuffer());
		if (form.get('kind') === 'favicon') {
			// without the adjustment dialog: ICO as is, anything else fitted on a transparent square
			const prepared = await prepareSiteIcon(campaign.id, bytes);
			if ('error' in prepared) return fail(400, { message: prepared.error });
			const saved = prepared.kind === 'ico' ? prepared : await applySiteIcon(campaign.id, bytes, defaultIconLayout());
			if ('error' in saved) return fail(400, { message: saved.error });
			return { done: 'upload', file: saved.file };
		}
		const saved = saveBannerUpload(campaign.id, bytes);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { done: 'upload', file: saved.file };
	},
	// Site icon, step 1: an ICO is stored as is; any other image comes back as
	// an upright PNG for the adjustment dialog.
	iconPrepare: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const file = (await request.formData()).get('image');
		if (!(file instanceof File) || !file.size) return fail(400, { message: 'Choose an image file.' });
		const prepared = await prepareSiteIcon(campaign.id, Buffer.from(await file.arrayBuffer()));
		if ('error' in prepared) return fail(400, { message: prepared.error });
		return { done: 'iconPrepare', icon: prepared };
	},
	// Site icon, step 2: the prepared PNG and the dialog's adjustments become a multi-size ICO.
	iconApply: async ({ params, locals, request }) => {
		const { campaign } = gmOnly(params.campaign, locals.viewer);
		const form = await request.formData();
		const file = form.get('image');
		if (!(file instanceof File) || !file.size) return fail(400, { message: 'Choose an image file.' });
		let layout: unknown = null;
		try {
			layout = JSON.parse(String(form.get('layout') ?? 'null'));
		} catch {
			// a bad layout falls back to the defaults
		}
		const saved = await applySiteIcon(campaign.id, Buffer.from(await file.arrayBuffer()), layout);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { done: 'iconApply', file: saved.file };
	}
};
