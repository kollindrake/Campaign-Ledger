import { PUBLIC_VIEWER, visibleEntries } from '#lib/server/access';
import { card, homeContext, publishedHomepage, resolveHomepage } from '#lib/server/homepage';
import { publicCampaign, publicSettings } from '#lib/server/public-site';
import { db } from '#lib/server/store';
import { KINDS } from '#lib/nav';
import type { EntryKind } from '#lib/types';

const PER_KIND = 6;

// The campaign's front page, for anyone: what Campaign Settings → General →
// Public Site switches on, then the newest published entries of each kind.
export const load = () => {
	const data = db();
	const campaign = publicCampaign(data);
	if (!campaign) return { open: false, tagline: '', intro: '', home: null, groups: [] };
	const s = publicSettings(campaign);
	const ctx = homeContext(data, PUBLIC_VIEWER, campaign);
	const visible = [...visibleEntries(data, PUBLIC_VIEWER, campaign)].sort((a, b) => (b.published?.at ?? '').localeCompare(a.published?.at ?? ''));
	const home = s.useHomepage ? resolveHomepage(data, PUBLIC_VIEWER, campaign, publishedHomepage(campaign)) : null;
	return {
		open: true,
		tagline: s.showTagline ? campaign.tagline : '',
		intro: s.showIntro ? campaign.intro : '',
		home: home?.rows.length ? home : null,
		groups: (Object.keys(KINDS) as EntryKind[])
			.map((kind) => {
				const list = visible.filter((e) => e.kind === kind);
				return { kind, label: KINDS[kind].label, total: list.length, cards: list.slice(0, PER_KIND).map((e) => card(ctx, e)) };
			})
			.filter((g) => g.total > 0)
	};
};
