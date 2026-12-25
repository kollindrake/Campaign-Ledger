import { gmSetupEnabled } from '#lib/server/auth/config';
import { ownerExists } from '#lib/server/auth/accounts';
import { campaignBase, primaryCampaign } from '#lib/server/instance';
import { publicCampaign, publicNav } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { publishedTheme, stylesheetFor } from '#lib/server/themes';
import { defaultTheme } from '#lib/theme';

// The frame of the public site: the campaign's name and theme, the kinds of
// entry with something published, and Log in (or, for someone signed in, the
// way back to the campaign). See #lib/server/public-site.
export const load = ({ locals }) => {
	const data = db();
	const campaign = primaryCampaign(data);
	const open = publicCampaign(data);
	const theme = campaign ? publishedTheme(data, campaign.id) : defaultTheme();
	return {
		/** entry links and images on these pages use the public addresses (see #lib/site-links) */
		publicSite: true as const,
		site: {
			scope: campaign?.id ?? 'ledger',
			name: campaign?.name ?? 'Campaign Ledger',
			cover: campaign?.cover ?? null,
			nav: open ? publicNav(data, open) : [],
			css: campaign ? stylesheetFor(campaign.id, campaign.accent, theme, '/media').css : '',
			banner: theme.banner
		},
		/** where a signed-in visitor goes back to; null shows Log in */
		campaignHref: locals.user ? campaignBase(data) : null,
		// only while setup is on and there is no Master User yet
		setupLink: gmSetupEnabled() && !ownerExists(data)
	};
};
