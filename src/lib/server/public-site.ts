import type { NavItem } from '#lib/server/views';
import { KINDS } from '#lib/nav';
import type { Campaign, Entry, EntryKind, LedgerData, PublicSiteSettings, User } from '#lib/types';
import { isPublic, PUBLIC_VIEWER, visibleEntries } from './access';
import { audit } from './auth/accounts';
import { imagesOf } from './entry-images';
import { publishedHomepage, resolveHomepage } from './homepage';
import { primaryCampaign } from './instance';
import { propertyViews } from './properties';
import { changed, generation, mutate } from './store';
import { publishedTheme } from './themes';
import { timelineView } from './timelines';

// The public site: the campaign's front page at / and the entries staff chose
// to publish, for anyone, signed in or not. It is always drawn for
// PUBLIC_VIEWER (see ./access), who holds no permission and reads only
// published entries, so it never shows a signed-in member more than a visitor.
//
// Publishing is not the @everyone role: @everyone is every signed-in member.

export const PUBLIC_SITE_DEFAULTS: PublicSiteSettings = { enabled: true, showTagline: false, showIntro: false, useHomepage: false };

/**
 * The campaign's public site settings. Without saved ones (every campaign
 * from before the public site) visitors get its name, artwork and whatever
 * staff publish; the tagline, introduction and homepage wait to be switched on.
 */
export const publicSettings = (campaign: Campaign): PublicSiteSettings => ({ ...PUBLIC_SITE_DEFAULTS, ...campaign.publicSite });

/** The campaign whose published entries visitors may read, or null while the public site is off. */
export function publicCampaign(data: LedgerData): Campaign | null {
	const campaign = primaryCampaign(data);
	return campaign && publicSettings(campaign).enabled ? campaign : null;
}

/** Can anyone read this entry right now? */
export const isLive = (campaign: Campaign, entry: Entry): boolean => publicSettings(campaign).enabled && isPublic(entry);

/** The kinds of entry visitors can browse: only those with something published. */
export function publicNav(data: LedgerData, campaign: Campaign): NavItem[] {
	const counts = new Map<EntryKind, number>();
	for (const e of visibleEntries(data, PUBLIC_VIEWER, campaign)) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
	return (Object.keys(KINDS) as EntryKind[])
		.filter((k) => counts.has(k))
		.map((k) => ({ kind: k, label: KINDS[k].label, icon: KINDS[k].icon as string, count: counts.get(k)!, href: `/k/${k}` }));
}

export function savePublicSite(campaignId: string, actor: User, next: PublicSiteSettings) {
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			const before = publicSettings(c);
			const diff = (Object.keys(next) as (keyof PublicSiteSettings)[]).filter((k) => before[k] !== next[k]);
			c.publicSite = next;
			changed('campaigns', c);
			if (diff.length) audit(d, { actor, action: 'campaign.public-site-changed', targetName: c.name, detail: diff.map((k) => `${LABELS[k]} ${next[k] ? 'on' : 'off'}`).join(', ') });
		},
		{ tracked: 'save public site' }
	);
}

const LABELS: Record<keyof PublicSiteSettings, string> = { enabled: 'public site', showTagline: 'tagline', showIntro: 'introduction', useHomepage: 'homepage rows' };

// ---------- images ----------

const FILE = /[a-f0-9]{16,64}\.(?:ico|png|jpe?g|webp|gif|mp4|webm|mp3|m4a|weba|ogg|wav|flac)/g;
let files: { gen: number; data: LedgerData; campaignId: string; names: Set<string> } | null = null;

/**
 * Every uploaded image a page of the public site can show, and nothing else:
 * the published theme's artwork, pictures and images in the readable text of
 * published entries (never one that is only inside a GM secret), and images in
 * the homepage rows marked for the public site.
 */
function publicFiles(data: LedgerData, campaign: Campaign): Set<string> {
	if (files && files.gen === generation() && files.data === data && files.campaignId === campaign.id) return files.names;
	const names = new Set<string>();
	const addAll = (v: unknown) => {
		for (const m of JSON.stringify(v ?? null).matchAll(FILE)) names.add(m[0]);
	};
	addAll(publishedTheme(data, campaign.id));
	const settings = publicSettings(campaign);
	if (settings.enabled) {
		if (settings.useHomepage) addAll(resolveHomepage(data, PUBLIC_VIEWER, campaign, publishedHomepage(campaign)));
		for (const e of visibleEntries(data, PUBLIC_VIEWER, campaign)) {
			for (const [file, secret] of imagesOf(e)) if (!secret) names.add(file);
			// fields and timelines hold formatted text too: read it as a visitor would
			addAll(propertyViews(data, PUBLIC_VIEWER, campaign, e).groups);
			if (e.kind === 'timeline') addAll(timelineView(data, PUBLIC_VIEWER, campaign, e.id)?.groups);
		}
	}
	files = { gen: generation(), data, campaignId: campaign.id, names };
	return names;
}

/** May anyone at all load this uploaded image (/media/:file)? */
export const isPublicFile = (data: LedgerData, campaign: Campaign, file: string): boolean => publicFiles(data, campaign).has(file);

