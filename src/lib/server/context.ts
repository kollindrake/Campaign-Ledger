import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import type { Permission } from '#lib/permissions';
import { isMember, may } from './access';
import { db } from './store';
import { servedCampaign } from './instance';
import { worldAdminContext } from './worlds';

/** Resolve the campaign from the URL for this viewer, or 404 (same for missing and non-member). */
export function campaignContext(slug: string, viewer: User) {
	const data = db();
	const campaign = servedCampaign(data, slug);
	if (!campaign || !isMember(campaign, viewer)) error(404, 'Not found');
	return { data, campaign, viewer };
}

/** The campaign, for a page or endpoint that needs a server-wide permission. Without it: the same 404 as a page that doesn't exist. */
export function permissionContext(slug: string, viewer: User, permission: Permission) {
	const ctx = campaignContext(slug, viewer);
	if (!may(viewer, ctx.campaign, permission)) error(404, 'Not found');
	return ctx;
}

/** Campaign configuration (dashboard settings, theme, homepage, public site, Foundry, integrations): Manage Campaign. */
export function configContext(slug: string, viewer: User) {
	return permissionContext(slug, viewer, 'manage_campaign');
}

/**
 * The campaign's knowledge base (page templates, relationship types) from a
 * Campaign Settings page: a campaign member first (404 otherwise), then the
 * Manage Templates.
 */
export function worldConfigContext(slug: string, viewer: User) {
	const { campaign } = campaignContext(slug, viewer);
	return { ...worldAdminContext(campaign.worldId, viewer), campaign, base: `/c/${campaign.slug}/configuration/structure/templates/pages` };
}
