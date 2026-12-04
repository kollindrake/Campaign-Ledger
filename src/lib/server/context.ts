import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { roleIn } from './access';
import { db } from './store';
import { servedCampaign } from './instance';
import { can } from './auth/permissions';

/** Resolve the campaign from the URL for this viewer, or 404 (same for missing and non-member). */
export function campaignContext(slug: string, viewer: User) {
	const data = db();
	const campaign = servedCampaign(data, slug);
	const role = campaign ? roleIn(campaign, viewer) : null;
	if (!campaign || !role) error(404, 'Not found');
	return { data, campaign, role, viewer };
}

/**
 * Campaign configuration (dashboard settings, theme, homepage, Foundry,
 * integrations): Game Masters only. Assistant Game Masters and players get
 * the same 404 as a page that doesn't exist.
 */
export function configContext(slug: string, viewer: User) {
	const ctx = campaignContext(slug, viewer);
	if (ctx.role !== 'gm' || !can(viewer, 'system.configure')) error(404, 'Not found');
	return ctx;
}
