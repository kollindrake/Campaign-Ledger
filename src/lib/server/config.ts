import type { Cookies } from '@sveltejs/kit';
import type { Campaign, LedgerData, User } from '#lib/types';
import { CONFIG_COOKIE, readConfigMemory, visibleConfig, type ConfigGrants } from '#lib/config-nav';
import { may, mayAnywhere } from './access';
import { canManageSecurity } from './auth/permissions';
import { isPreviewing } from './view-mode';
import { kitsFor } from './properties';
import { canImport } from './imports/access';

/**
 * Which parts of the Campaign Settings workspace this viewer sees. Someone
 * previewing as a player sees what a player sees. Navigation only: each page
 * checks again.
 */
export function configGrants(data: LedgerData, viewer: User, campaign: Campaign): ConfigGrants {
	const accounts = may(viewer, campaign, 'manage_accounts');
	const roles = may(viewer, campaign, 'manage_roles');
	const structure = may(viewer, campaign, 'manage_structure');
	return {
		configure: may(viewer, campaign, 'manage_campaign'),
		directories: mayAnywhere(viewer, campaign, 'manage_directories') || roles,
		structure,
		users: accounts || roles,
		roles,
		audit: may(viewer, campaign, 'view_audit_log'),
		security: canManageSecurity(viewer) && !isPreviewing(),
		kits: structure || kitsFor(data, viewer, campaign).length > 0,
		import: canImport(viewer, campaign)
	};
}

export function configNavFor(data: LedgerData, viewer: User, campaign: Campaign) {
	return visibleConfig(configGrants(data, viewer, campaign));
}

export const configMemory = (cookies: Cookies) => readConfigMemory(cookies.get(CONFIG_COOKIE));
