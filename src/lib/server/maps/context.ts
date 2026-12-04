import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { campaignContext } from '../context';
import { canManageMaps, canViewMap } from './access';
import { findMap } from './maps';

/** The campaign for a map page; 404 for non-members. */
export function mapsContext(slug: string, viewer: User) {
	const ctx = campaignContext(slug, viewer);
	return { ...ctx, canManage: canManageMaps(viewer, ctx.campaign) };
}

/** Map pages that change things: 404 (as for a missing page) unless the viewer may manage maps. */
export function manageContext(slug: string, viewer: User) {
	const ctx = mapsContext(slug, viewer);
	if (!ctx.canManage) error(404, 'Not found');
	return ctx;
}

/** The map from the URL, or 404 when it doesn't exist or this viewer may not see it. */
export function mapContext(slug: string, id: string, viewer: User) {
	const ctx = mapsContext(slug, viewer);
	const map = findMap(ctx.data, ctx.campaign, id);
	if (!map || !canViewMap(viewer, ctx.campaign, map)) error(404, 'Not found');
	return { ...ctx, map };
}
