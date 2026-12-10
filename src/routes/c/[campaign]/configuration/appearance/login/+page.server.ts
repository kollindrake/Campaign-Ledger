import { fail } from '@sveltejs/kit';
import { configContext } from '#lib/server/context';
import { bannerArtwork, campaignLogo, loginAppearance, resetLoginAppearance, saveLoginAppearance } from '#lib/server/login-page';
import { publishedTheme, saveBannerUpload } from '#lib/server/themes';

// Appearance → Login Page Builder. Same access as the Homepage Builder (Game
// Masters who can configure the campaign, see configContext). Nothing reaches
// /login until Save; Reset to defaults brings back the built-in sign-in page.

export const load = ({ params, locals }) => {
	const { data, campaign, viewer } = configContext(params.campaign, locals.viewer);
	const saved = loginAppearance(campaign);
	const art = bannerArtwork(data, campaign);
	const logo = campaignLogo(data, campaign);
	const assets = `/c/${campaign.slug}/theme-assets`;
	return {
		saved,
		// the campaign banner as it is now, for the previews (members' URLs)
		banner: {
			source: publishedTheme(data, campaign.id).banner.source,
			url: art ? ('file' in art ? `${assets}/${art.file}` : art.dataUrl) : null
		},
		logoUrl: logo ? `${assets}/${logo}` : null,
		viewerName: viewer.name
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
		const appearance = saveLoginAppearance(campaign.id, viewer, input);
		return { done: 'save', appearance };
	},
	reset: ({ params, locals }) => {
		const { campaign } = configContext(params.campaign, locals.viewer);
		resetLoginAppearance(campaign.id);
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
