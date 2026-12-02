import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { roleIn } from './access';
import { db } from './store';
import { servedCampaign } from './instance';

/** Resolve the campaign from the URL for this viewer, or 404 (same for missing and non-member). */
export function campaignContext(slug: string, viewer: User) {
	const data = db();
	const campaign = servedCampaign(data, slug);
	const role = campaign ? roleIn(campaign, viewer) : null;
	if (!campaign || !role) error(404, 'Not found');
	return { data, campaign, role, viewer };
}
