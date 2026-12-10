import { defaultNotFoundAppearance, normalizeNotFoundAppearance, type NotFoundAppearance } from '#lib/not-found-look';
import type { Campaign, User } from '#lib/types';
import { changed, mutate } from './store';

// The campaign's 404 page (404 Page Builder). Settings are saved on the
// campaign; without them the campaign's 404s use the default design. Only
// members ever see it (the campaign layout must load first), so its images use
// the members-only theme-assets URLs.

export function notFoundAppearance(campaign: Campaign): { appearance: NotFoundAppearance; saved: boolean; savedAt: string | null; savedBy: string | null } {
	const s = campaign.notFound;
	return s
		? { appearance: normalizeNotFoundAppearance(s.appearance), saved: true, savedAt: s.savedAt, savedBy: s.savedBy }
		: { appearance: defaultNotFoundAppearance(), saved: false, savedAt: null, savedBy: null };
}

export function saveNotFoundAppearance(campaignId: string, user: User, input: unknown): NotFoundAppearance {
	const appearance = normalizeNotFoundAppearance(input);
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			c.notFound = { appearance, savedAt: new Date().toISOString(), savedBy: user.name };
			changed('campaigns', c);
		},
		{ tracked: 'save 404 page' }
	);
	return appearance;
}

export function resetNotFoundAppearance(campaignId: string) {
	mutate(
		(d) => {
			const c = d.campaigns.find((x) => x.id === campaignId)!;
			delete c.notFound;
			changed('campaigns', c);
		},
		{ tracked: 'reset 404 page' }
	);
}
