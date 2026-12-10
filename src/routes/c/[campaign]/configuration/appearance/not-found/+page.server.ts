import { fail } from '@sveltejs/kit';
import { configContext } from '#lib/server/context';
import { bannerArtwork } from '#lib/server/login-page';
import { notFoundAppearance, resetNotFoundAppearance, saveNotFoundAppearance } from '#lib/server/not-found-page';
import { publishedTheme, saveBannerUpload } from '#lib/server/themes';

// Appearance → 404 Page Builder. Same access as the Homepage Builder (Game
// Masters who can configure the campaign, see configContext). Nothing reaches
// the campaign's 404 page until Save; Reset to defaults brings back the default design.

export const load = ({ params, locals }) => {
	const { data, campaign } = configContext(params.campaign, locals.viewer);
	const art = bannerArtwork(data, campaign);
	return {
		saved: notFoundAppearance(campaign),
		banner: {
			source: publishedTheme(data, campaign.id).banner.source,
			url: art ? ('file' in art ? `/c/${campaign.slug}/theme-assets/${art.file}` : art.dataUrl) : null
		}
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign, viewer } = configContext(params.campaign, locals.viewer);
		let input: unknown;
		try {
			input = JSON.parse(String((await request.formData()).get('appearance') ?? '{}'));
		} catch {
			return fail(400, { message: 'The settings could not be read.' });
		}
		return { done: 'save', appearance: saveNotFoundAppearance(campaign.id, viewer, input) };
	},
	reset: ({ params, locals }) => {
		const { campaign } = configContext(params.campaign, locals.viewer);
		resetNotFoundAppearance(campaign.id);
		return { done: 'reset' };
	},
	upload: async ({ params, locals, request }) => {
		const { campaign } = configContext(params.campaign, locals.viewer);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File)) return fail(400, { message: 'Choose an image file.' });
		const saved = saveBannerUpload(campaign.id, Buffer.from(await file.arrayBuffer()), 8 * 1024 * 1024);
		if ('error' in saved) return fail(400, { message: saved.error });
		return { done: 'upload', file: saved.file };
	}
};
