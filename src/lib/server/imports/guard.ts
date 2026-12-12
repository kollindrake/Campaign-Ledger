import { error } from '@sveltejs/kit';
import type { User } from '#lib/types';
import { campaignContext } from '../context';
import { canImport } from './access';

/** The campaign for a Data Management page or endpoint, or the same 404 as a missing page. */
export function importGuard(slug: string, viewer: User) {
	const ctx = campaignContext(slug, viewer);
	if (!canImport(ctx.viewer, ctx.campaign, ctx.role)) error(404, 'Not found');
	return ctx;
}
