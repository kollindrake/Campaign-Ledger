import { error } from '@sveltejs/kit';
import { campaignsFor, realRoleIn, roleIn, visibleEntries } from '#lib/server/access';
import { directoryOf, directoryTree } from '#lib/server/directory';
import { readMode } from '#lib/server/view-mode';
import { db } from '#lib/server/store';
import { bookmarksFor, navFor } from '#lib/server/views';
import { timeAgo } from '#lib/time';
import { draftFor, publishedTheme, stylesheetFor } from '#lib/server/themes';
import { hasMockWorld } from '#lib/server/foundry-mock';
import { relationsFor } from '#lib/server/relations';

export const load = ({ params, locals, cookies, url }) => {
	const data = db();
	const viewer = locals.viewer;
	const campaign = data.campaigns.find((c) => c.slug === params.campaign);
	const role = campaign && roleIn(campaign, viewer);
	// Missing campaign and non-member look identical.
	if (!campaign || !role) error(404, 'Not found');

	// A GM's unpublished draft is shown only to that GM, only when the
	// Appearance editor asks for it (?appearance=draft, used by its previews).
	const preview = role === 'gm' && url.searchParams.get('appearance') === 'draft';
	const theme = (preview && draftFor(data, campaign.id, viewer.id)) || publishedTheme(data, campaign.id);
	const { css } = stylesheetFor(campaign.id, campaign.accent, theme, `/c/${campaign.slug}/theme-assets`);

	const rawMode = readMode(cookies, campaign.id);
	const mode = rawMode === 'player' && realRoleIn(campaign, viewer) !== 'gm' ? 'manage' : rawMode;
	const dir = directoryOf(campaign);
	const directory = dir.enabled ? { title: dir.title, showInSidebar: dir.showInSidebar, nodes: directoryTree(data, viewer, campaign) } : null;

	const latest = visibleEntries(data, viewer, campaign).reduce((t, e) => (e.updatedAt > t ? e.updatedAt : t), '');

	return {
		role,
		realRole: realRoleIn(campaign, viewer)!,
		mode,
		directory,
		viewer: { id: viewer.id, name: viewer.name },
		viewers: data.users.map((u) => ({
			id: u.id,
			name: u.name,
			roles: data.campaigns.some((c) => roleIn(c, u) === 'gm') ? 'GM' : 'player'
		})),
		campaign: {
			id: campaign.id,
			slug: campaign.slug,
			name: campaign.name,
			tagline: campaign.tagline,
			accent: campaign.accent,
			cover: campaign.cover,
			layout: campaign.layout,
			updatedLabel: latest ? timeAgo(latest) : 'never'
		},
		campaigns: campaignsFor(data, viewer).map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, cover: c.cover, layout: c.layout })),
		nav: navFor(data, viewer, campaign),
		bookmarks: bookmarksFor(data, viewer, campaign),
		relationCount: relationsFor(data, viewer, campaign).length,
		world: (() => {
			const w = data.worlds.find((x) => x.id === campaign.worldId && !x.archivedAt);
			return w ? { slug: w.slug, name: w.name } : null;
		})(),
		navCollapsed: cookies.get('ledger_nav') === 'collapsed',
		theme: { css, banner: theme.banner, preview },
		foundry: { connected: hasMockWorld(campaign) }
	};
};
