import { error } from '@sveltejs/kit';
import { activeConfig, categoryLanding, CONFIG_COOKIE, configHref, findTab, writeConfigMemory } from '#lib/config-nav';
import { campaignContext } from '#lib/server/context';
import { configMemory, configNavFor } from '#lib/server/config';

// The Campaign Settings workspace: category tabs, then the category's tabs, then
// the page. Viewers with nothing to configure get the same 404 as a missing
// page. The last tab opened is remembered (cookie ledger_config) so the
// sidebar's Campaign Settings link and each category tab return to it.
export const load = ({ params, locals, cookies, url }) => {
	const { data, campaign, role, viewer } = campaignContext(params.campaign, locals.viewer);
	const nav = configNavFor(data, viewer, campaign, role);
	if (!nav.length) error(404, 'Not found');

	const memory = configMemory(cookies);
	const active = activeConfig(url.pathname, campaign.slug);
	if (active?.tab && findTab(nav, active.category, active.tab)) {
		memory.last = { category: active.category, tab: active.tab };
		memory.byCategory[active.category] = active.tab;
		cookies.set(CONFIG_COOKIE, writeConfigMemory(memory), { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: false });
	}

	return {
		configNav: nav.map((c) => ({
			id: c.id,
			label: c.label,
			icon: c.icon,
			href: configHref(campaign.slug, c.id, categoryLanding(c, memory).id),
			tabs: c.tabs.map((t) => {
				const href = configHref(campaign.slug, c.id, t.id);
				return { id: t.id, label: t.label, icon: t.icon, href: t.children ? `${href}/${t.children[0].id}` : href, base: href, children: (t.children ?? []).map((k) => ({ id: k.id, label: k.label, icon: k.icon, href: `${href}/${k.id}` })) };
			})
		}))
	};
};
