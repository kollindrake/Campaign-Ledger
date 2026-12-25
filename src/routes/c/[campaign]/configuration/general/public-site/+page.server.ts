import { PUBLIC_VIEWER, visibleEntries } from '#lib/server/access';
import { configContext } from '#lib/server/context';
import { publishedHomepage } from '#lib/server/homepage';
import { publicSettings, savePublicSite } from '#lib/server/public-site';
import { toRef } from '#lib/server/views';

export const load = ({ params, locals }) => {
	const { data, campaign } = configContext(params.campaign, locals.viewer);
	return {
		settings: publicSettings(campaign),
		has: { tagline: !!campaign.tagline, intro: !!campaign.intro },
		publicRows: publishedHomepage(campaign).rows.filter((r) => r.public).length,
		published: visibleEntries(data, PUBLIC_VIEWER, campaign)
			.map((e) => ({ ref: toRef(e), at: e.published!.at }))
			.sort((a, b) => b.at.localeCompare(a.at))
	};
};

export const actions = {
	save: async ({ params, locals, request }) => {
		const { campaign, viewer } = configContext(params.campaign, locals.viewer);
		const form = await request.formData();
		const on = (k: string) => form.get(k) === 'on';
		savePublicSite(campaign.id, viewer, { enabled: on('enabled'), showTagline: on('showTagline'), showIntro: on('showIntro'), useHomepage: on('useHomepage') });
		return { saved: true };
	}
};
