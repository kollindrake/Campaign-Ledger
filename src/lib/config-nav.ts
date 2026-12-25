import type { IconName } from './icons/registry';

// The Campaign Settings workspace (/c/:slug/configuration/<category>/<tab>).
//
// One registry drives everything: the category and tab rows in the
// workspace, which of them a viewer sees, the "last tab" memory and the
// redirects from the old settings URLs. A new category (backups, storage,
// system information) is one entry here plus its route folder under
// src/routes/c/[campaign]/configuration/<category>/<tab>/.
//
// Hiding a tab is only navigation: every page still checks access on the
// server (configContext, adminContext, worldAdminContext, ...).

/**
 * What a tab needs, resolved on the server for the current viewer
 * (see configGrants in #lib/server/config).
 * - configure:   Manage Campaign
 * - directories: Manage Directories in at least one directory, or Manage Roles (their permissions)
 * - structure:   Manage Templates
 * - users:       Manage Accounts or Manage Roles
 * - roles:       Manage Roles
 * - audit:       View Audit Log
 * - security:    the Master User
 * - kits:        Manage Templates, and players when a kit is shared with members
 * - import:      Import Data
 */
export type ConfigAccess = 'configure' | 'directories' | 'structure' | 'users' | 'roles' | 'audit' | 'kits' | 'security' | 'import';
export type ConfigGrants = Record<ConfigAccess, boolean>;

export interface ConfigTab {
	id: string;
	label: string;
	icon: IconName;
	access: ConfigAccess;
	/** a third row of tabs inside this one (/<category>/<tab>/<child>); the tab shows when any child does */
	children?: ConfigTab[];
}

export interface ConfigCategory {
	id: string;
	label: string;
	icon: IconName;
	tabs: ConfigTab[];
}

export const CONFIG_CATEGORIES: ConfigCategory[] = [
	{
		id: 'general',
		label: 'General',
		icon: 'settings',
		tabs: [
			{ id: 'campaign', label: 'Campaign Details', icon: 'settings', access: 'configure' },
			{ id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', access: 'configure' },
			{ id: 'public-site', label: 'Public Site', icon: 'globe', access: 'configure' }
		]
	},
	{
		id: 'structure',
		label: 'Structure',
		icon: 'folder',
		tabs: [
			{ id: 'directories', label: 'Directory Manager', icon: 'folder', access: 'directories' },
			{
				id: 'templates',
				label: 'Templates',
				icon: 'layout-template',
				access: 'kits',
				children: [
					{ id: 'pages', label: 'Page Templates', icon: 'file-text', access: 'structure' },
					{ id: 'kits', label: 'Property Kits', icon: 'layers', access: 'kits' }
				]
			},
			{ id: 'relationship-types', label: 'Relationship Types', icon: 'network', access: 'structure' }
		]
	},
	{
		id: 'appearance',
		label: 'Appearance',
		icon: 'palette',
		tabs: [
			{ id: 'theme', label: 'Theme', icon: 'palette', access: 'configure' },
			{ id: 'homepage', label: 'Homepage Builder', icon: 'house', access: 'configure' },
			{ id: 'login', label: 'Login Page Builder', icon: 'log-in', access: 'configure' },
			{ id: 'not-found', label: '404 Page Builder', icon: 'circle-help', access: 'configure' },
			{ id: 'navigation', label: 'Navigation', icon: 'menu', access: 'configure' }
		]
	},
	{
		id: 'users',
		label: 'Accounts & Roles',
		icon: 'users-round',
		tabs: [
			{ id: 'accounts', label: 'Members', icon: 'users-round', access: 'users' },
			{ id: 'roles', label: 'Roles', icon: 'shield-check', access: 'roles' },
			{ id: 'security', label: 'Security', icon: 'lock', access: 'security' },
			{ id: 'audit-log', label: 'Audit Log', icon: 'history', access: 'audit' }
		]
	},
	{
		id: 'data',
		label: 'Data Management',
		icon: 'database',
		tabs: [
			{ id: 'import', label: 'Import Data', icon: 'file-up', access: 'import' },
			{ id: 'history', label: 'Import History', icon: 'rotate-ccw-clock', access: 'import' }
		]
	},
	{
		id: 'integrations',
		label: 'Integrations',
		icon: 'plug',
		tabs: [
			{ id: 'foundry', label: 'Foundry VTT', icon: 'link', access: 'configure' },
			{ id: 'players', label: 'Players', icon: 'user', access: 'configure' },
			{ id: 'webhooks', label: 'Webhooks', icon: 'plug', access: 'configure' }
		]
	}
];

export const configBase = (slug: string) => `/c/${slug}/configuration`;
export const configHref = (slug: string, category: string, tab: string) => `${configBase(slug)}/${category}/${tab}`;

/** The categories and tabs this viewer may open; empty categories are left out. */
export function visibleConfig(grants: ConfigGrants): ConfigCategory[] {
	const tabs = (list: ConfigTab[]): ConfigTab[] =>
		list
			.filter((t) => grants[t.access])
			.map((t) => (t.children ? { ...t, children: tabs(t.children) } : t))
			.filter((t) => !t.children || t.children.length > 0);
	return CONFIG_CATEGORIES.map((c) => ({ ...c, tabs: tabs(c.tabs) })).filter((c) => c.tabs.length > 0);
}

/** Which category and tab a path is in (nested pages such as a template's editor count as their tab). */
export function activeConfig(pathname: string, slug: string): { category: string; tab: string | null } | null {
	const prefix = `${configBase(slug)}/`;
	if (!pathname.startsWith(prefix)) return null;
	const [category, tab] = pathname.slice(prefix.length).split('/');
	const cat = CONFIG_CATEGORIES.find((c) => c.id === category);
	if (!cat) return null;
	return { category: cat.id, tab: cat.tabs.some((t) => t.id === tab) ? tab : null };
}

/** Where a tab is in the list of visible categories, or null when the viewer can't see it. */
export function findTab(nav: ConfigCategory[], category: string, tab: string | null | undefined) {
	const cat = nav.find((c) => c.id === category);
	const t = cat?.tabs.find((x) => x.id === tab);
	return cat && t ? { category: cat, tab: t } : null;
}

// ---- remembering the last tab (cookie ledger_config) ----
// "category/tab" of the last tab opened, then the last tab of each category:
// "structure/templates|general/dashboard|structure/templates".

export const CONFIG_COOKIE = 'ledger_config';

export interface ConfigMemory {
	last: { category: string; tab: string } | null;
	byCategory: Record<string, string>;
}

export function readConfigMemory(raw: string | undefined): ConfigMemory {
	const pairs = (raw ?? '')
		.split('|')
		.map((p) => p.split('/'))
		.filter((p): p is [string, string] => p.length === 2 && CONFIG_CATEGORIES.some((c) => c.id === p[0] && c.tabs.some((t) => t.id === p[1])));
	const [last, ...rest] = pairs;
	const byCategory: Record<string, string> = {};
	for (const [c, t] of rest) byCategory[c] = t;
	return { last: last ? { category: last[0], tab: last[1] } : null, byCategory };
}

export function writeConfigMemory(m: ConfigMemory): string {
	const parts = [m.last ? `${m.last.category}/${m.last.tab}` : '', ...Object.entries(m.byCategory).map(([c, t]) => `${c}/${t}`)];
	return parts.join('|');
}

/** Where a category's tab links to: its last-opened tab when still visible, else its first. */
export function categoryLanding(cat: ConfigCategory, memory: ConfigMemory): ConfigTab {
	return cat.tabs.find((t) => t.id === memory.byCategory[cat.id]) ?? cat.tabs[0];
}

// ---- old URLs ----

const LEGACY: [RegExp, string][] = [
	[/^\/settings\/users\/?$/, 'users/accounts'],
	[/^\/configuration\/users\/permissions\/?$/, 'users/roles'],
	[/^\/settings\/integrations\/?$/, 'integrations/webhooks'],
	[/^\/settings\/?$/, 'general/campaign'],
	[/^\/appearance\/directory(\/.*)?$/, 'structure/directories$1'],
	[/^\/appearance\/homepage\/?$/, 'appearance/homepage'],
	[/^\/appearance\/?$/, 'appearance/theme'],
	[/^\/foundry\/?$/, 'integrations/foundry'],
	[/^\/kits(\/.*)?$/, 'structure/templates/kits$1']
];
const LEGACY_WORLD: [RegExp, string][] = [
	[/^\/admin\/worlds\/[^/]+\/templates(\/.*)?$/, 'structure/templates/pages$1'],
	[/^\/admin\/worlds\/[^/]+\/relationship-types\/?$/, 'structure/relationship-types']
];

/**
 * The Campaign Settings address for a settings page's old URL, or null.
 * `home` is the served campaign's base (/c/:slug), used for the old
 * /admin/worlds/:id pages, which had no campaign in their path.
 */
export function legacyConfigPath(pathname: string, home: string | null): string | null {
	const m = pathname.match(/^\/c\/([^/]+)(\/.*)$/);
	if (m) {
		for (const [re, to] of LEGACY) {
			if (re.test(m[2])) return `${configBase(m[1])}/${m[2].replace(re, to).replace(/\/$/, '')}`;
		}
		return null;
	}
	if (!home) return null;
	for (const [re, to] of LEGACY_WORLD) {
		if (re.test(pathname)) return `${home}/configuration/${pathname.replace(re, to).replace(/\/$/, '')}`;
	}
	return null;
}
