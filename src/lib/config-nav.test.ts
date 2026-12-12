import { describe, expect, it } from 'vitest';
import { activeConfig, categoryLanding, CONFIG_CATEGORIES, legacyConfigPath, readConfigMemory, visibleConfig, writeConfigMemory, type ConfigGrants } from './config-nav';

const all: ConfigGrants = { configure: true, content: true, users: true, audit: true, kits: true, security: true, import: true };
const agm: ConfigGrants = { configure: false, content: true, users: false, audit: false, kits: true, security: false, import: false };
const player: ConfigGrants = { configure: false, content: false, users: false, audit: false, kits: false, security: false, import: false };
const ids = (g: ConfigGrants) => visibleConfig(g).map((c) => `${c.id}:${c.tabs.map((t) => t.id).join(',')}`);

describe('Campaign Settings registry', () => {
	it('has the six categories in order', () => {
		expect(CONFIG_CATEGORIES.map((c) => c.label)).toEqual(['General', 'Structure', 'Appearance', 'User Management', 'Data Management', 'Integrations']);
	});

	it('shows a Game Master everything', () => {
		expect(ids(all)).toEqual([
			'general:campaign,dashboard',
			'structure:directories,templates,relationship-types',
			'appearance:theme,homepage,login,not-found,navigation',
			'users:accounts,permissions,security,audit-log',
			'data:import,history',
			'integrations:foundry,players,webhooks'
		]);
	});

	it('shows an Assistant Game Master only Structure, and Data Management when importing is allowed', () => {
		expect(ids(agm)).toEqual(['structure:directories,templates,relationship-types']);
		expect(ids({ ...agm, import: true })).toEqual(['structure:directories,templates,relationship-types', 'data:import,history']);
	});

	it('shows a player nothing, unless a kit is shared with them', () => {
		expect(ids(player)).toEqual([]);
		expect(ids({ ...player, kits: true })).toEqual(['structure:templates']);
		// ...and inside Templates only Property Kits
		const t = visibleConfig({ ...player, kits: true })[0].tabs[0];
		expect(t.children?.map((c) => c.id)).toEqual(['kits']);
		expect(visibleConfig(all)[1].tabs[1].children?.map((c) => c.label)).toEqual(['Page Templates', 'Property Kits']);
	});

	it('finds the active category and tab, nested pages included', () => {
		expect(activeConfig('/c/x/configuration/structure/templates/tpl-1', 'x')).toEqual({ category: 'structure', tab: 'templates' });
		expect(activeConfig('/c/x/configuration/general', 'x')).toEqual({ category: 'general', tab: null });
		expect(activeConfig('/c/x/configuration/nope/a', 'x')).toBeNull();
		expect(activeConfig('/c/x/settings', 'x')).toBeNull();
	});

	it('remembers the last tab overall and per category', () => {
		const m = readConfigMemory(writeConfigMemory({ last: { category: 'structure', tab: 'templates' }, byCategory: { structure: 'templates', general: 'dashboard' } }));
		expect(m.last).toEqual({ category: 'structure', tab: 'templates' });
		expect(m.byCategory).toEqual({ structure: 'templates', general: 'dashboard' });
		const general = visibleConfig(all).find((c) => c.id === 'general')!;
		expect(categoryLanding(general, m).id).toBe('dashboard');
		// a remembered tab the viewer can no longer open falls back to the first
		expect(categoryLanding(visibleConfig(agm)[0], { last: null, byCategory: { structure: 'nope' } }).id).toBe('directories');
	});

	it('ignores a tampered memory cookie', () => {
		expect(readConfigMemory('../../etc|general/<script>|x')).toEqual({ last: null, byCategory: {} });
		expect(readConfigMemory(undefined)).toEqual({ last: null, byCategory: {} });
	});
});

describe('old settings URLs', () => {
	const cases: [string, string][] = [
		['/c/x/settings', '/c/x/configuration/general/campaign'],
		['/c/x/settings/', '/c/x/configuration/general/campaign'],
		['/c/x/settings/users', '/c/x/configuration/users/accounts'],
		['/c/x/settings/integrations', '/c/x/configuration/integrations/webhooks'],
		['/c/x/appearance', '/c/x/configuration/appearance/theme'],
		['/c/x/appearance/homepage', '/c/x/configuration/appearance/homepage'],
		['/c/x/appearance/directory', '/c/x/configuration/structure/directories'],
		['/c/x/appearance/directory/d-1', '/c/x/configuration/structure/directories/d-1'],
		['/c/x/foundry', '/c/x/configuration/integrations/foundry'],
		['/c/x/kits', '/c/x/configuration/structure/templates/kits'],
		['/c/x/kits/new', '/c/x/configuration/structure/templates/kits/new'],
		['/admin/worlds/w-1/templates', '/c/x/configuration/structure/templates/pages'],
		['/admin/worlds/w-1/templates/tpl-2', '/c/x/configuration/structure/templates/pages/tpl-2'],
		['/admin/worlds/w-1/relationship-types', '/c/x/configuration/structure/relationship-types']
	];
	it.each(cases)('%s → %s', (from, to) => expect(legacyConfigPath(from, '/c/x')).toBe(to));

	it('leaves everything else alone', () => {
		for (const p of ['/c/x', '/c/x/e/abc', '/c/x/configuration/general/campaign', '/c/x/settingsx', '/admin/worlds/w-1/pages/p', '/login']) expect(legacyConfigPath(p, '/c/x')).toBeNull();
		expect(legacyConfigPath('/admin/worlds/w-1/templates', null)).toBeNull();
	});
});
