import type { Cookies } from '@sveltejs/kit';
import type { Campaign, LedgerData, User } from '#lib/types';
import { CONFIG_COOKIE, readConfigMemory, visibleConfig, type ConfigGrants } from '#lib/config-nav';
import { can } from './auth/permissions';
import { kitsFor } from './properties';
import { canImport } from './imports/access';

/**
 * Which parts of the Campaign Settings workspace this viewer sees. `role` is the
 * campaign role for this request (roleIn), so a GM previewing as a player
 * sees what a player sees. Navigation only: each page checks again.
 */
export function configGrants(data: LedgerData, viewer: User, campaign: Campaign, role: 'gm' | 'player' | null): ConfigGrants {
	const gm = role === 'gm';
	return {
		configure: gm && can(viewer, 'system.configure'),
		content: gm,
		users: gm && can(viewer, 'users.manage'),
		audit: gm && can(viewer, 'audit.read'),
		security: gm && can(viewer, 'security.manage'),
		kits: gm || (role === 'player' && kitsFor(data, viewer, campaign).length > 0),
		import: canImport(viewer, campaign, role)
	};
}

export function configNavFor(data: LedgerData, viewer: User, campaign: Campaign, role: 'gm' | 'player' | null) {
	return visibleConfig(configGrants(data, viewer, campaign, role));
}

export const configMemory = (cookies: Cookies) => readConfigMemory(cookies.get(CONFIG_COOKIE));
