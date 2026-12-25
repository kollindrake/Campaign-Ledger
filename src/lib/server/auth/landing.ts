import type { LedgerData, User } from '#lib/types';
import { canView, canViewDirectory } from '../access';
import { configNavFor } from '../config';
import { entryByKey } from '../identifiers';
import { campaignBase, primaryCampaign } from '../instance';
import { safeNext } from './request';

/**
 * Where an account goes after signing in: the page it was trying to reach when
 * it may open that page, else the campaign's own front page. Pages not checked
 * here open for every member, or answer for themselves.
 */
export function landingFor(data: LedgerData, user: User, next: unknown): string {
	const home = campaignBase(data);
	const to = safeNext(next, home);
	const campaign = primaryCampaign(data);
	const path = to.split(/[?#]/)[0];
	// "/" is the public front page: signing in from there means going to the campaign
	if (path === '/' || !campaign) return home;
	if (!path.startsWith('/c/')) return to;
	const [, , slug, area, a, b] = path.split('/').map((s) => {
		try {
			return decodeURIComponent(s);
		} catch {
			return s;
		}
	});
	if (slug !== campaign.slug) return home;
	if (area === 'e' && a) {
		const entry = entryByKey(data, campaign, a);
		return entry && canView(user, campaign, entry) ? to : home;
	}
	if (area === 'w' && a) {
		const dir = data.directories.find((d) => d.worldId === campaign.worldId && d.slug === a);
		// an old address may still redirect to a directory: let that page decide
		return !dir || canViewDirectory(user, campaign, dir.id) ? to : home;
	}
	if (area === 'configuration') {
		const nav = configNavFor(data, user, campaign);
		const group = a ? nav.find((g) => g.id === a) : nav[0];
		return group && (!b || group.tabs.some((t) => t.id === b)) ? to : home;
	}
	return to;
}
