import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { roleIn } from './access';
import { db } from './store';
import { servedCampaign } from './instance';
import { can } from './auth/permissions';
import { worldAdminContext } from './worlds';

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

/**
 * The campaign's knowledge base (page templates, relationship types) from a
 * Campaign Settings page: a campaign member first (404 otherwise), then the
 * world's own check (its Game Masters and Assistant Game Masters).
 */
export function worldConfigContext(slug: string, viewer: User) {
	const { campaign } = campaignContext(slug, viewer);
	return { ...worldAdminContext(campaign.worldId, viewer), campaign, base: `/c/${campaign.slug}/configuration/structure/templates/pages` };
}
