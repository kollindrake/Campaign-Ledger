import { error } from '@sveltejs/kit';
import { visibleRulebooks } from '#lib/server/rulebooks';
import { canViewDirectory, isMember, isStaff, may, mayAnywhere, visibleEntries, visibleRelationCount } from '#lib/server/access';
import { sidebarTree } from '#lib/server/directory';
import { readMode } from '#lib/server/view-mode';
import { changed, db, mutate } from '#lib/server/store';
import { bookmarksFor, navFor } from '#lib/server/views';
import { timeAgo } from '#lib/time';
import { draftFor, publishedTheme, stylesheetFor } from '#lib/server/themes';
import { defaultTheme } from '#lib/theme';
import { hasMockWorld } from '#lib/server/foundry-mock';
import { servedCampaign } from '#lib/server/instance';
import { accountLabel } from '#lib/server/auth/permissions';
import { configNavFor } from '#lib/server/config';
import { avatarSrc } from '#lib/server/avatars';
import { isBundledIcon } from '#lib/icons/registry';
import { normalizeNotFoundAppearance } from '#lib/not-found-look';
import { effectiveAccent } from '#lib/theme';

export const load = ({ params, locals, cookies, url }) => {
	const data = db();
	const viewer = locals.viewer;
	const campaign = servedCampaign(data, params.campaign);
	// Missing campaign and non-member look identical.
	if (!campaign || !isMember(campaign, viewer)) error(404, 'Not found');

	// An unpublished draft is shown only to whoever is making it, only when the
	// Appearance editor asks for it (?appearance=draft, used by its previews).
	const preview = may(viewer, campaign, 'manage_campaign') && url.searchParams.get('appearance') === 'draft';
	// ?appearance=plain drops the theme (colors, fonts and custom CSS) for this
	// page, so a theme that hides or breaks something can always be fixed.
	const plain = !preview && url.searchParams.get('appearance') === 'plain';
	const theme = plain ? defaultTheme() : (preview && draftFor(data, campaign.id, viewer.id)) || publishedTheme(data, campaign.id);
	const { css } = stylesheetFor(campaign.id, campaign.accent, theme, `/c/${campaign.slug}/theme-assets`);

	const rawMode = readMode(cookies, campaign.id);
	const mode = rawMode === 'player' && !isStaff(data, viewer) ? 'manage' : rawMode;
	const visible = visibleEntries(data, viewer, campaign);
	// The World section: the directory tree from Directory Manager, only what this viewer may open.
	// Folders and counts only: a folder's entries load when it is opened (sidebar.json), which keeps
	// this data, sent with every page and after every change, small on large campaigns.
	const world = campaign.navGroups.includes('world') ? sidebarTree(data, viewer, campaign, visible, { skeleton: true }) : null;

	const latest = visible.reduce((t, e) => (e.updatedAt > t ? e.updatedAt : t), '');

	return {
		// what the frame offers this viewer; every page and action checks again
		can: {
			create: mayAnywhere(viewer, campaign, 'create_entries'),
			edit: mayAnywhere(viewer, campaign, 'edit_entries'),
			directories: mayAnywhere(viewer, campaign, 'manage_directories'),
			hidden: may(viewer, campaign, 'view_hidden'),
			rules: may(viewer, campaign, 'manage_rules')
		},
		staff: isStaff(data, viewer),
		mode,
		worldTree: world,
		viewer: { id: viewer.id, name: viewer.name, username: viewer.handle, roleLabel: accountLabel(data, viewer), src: avatarSrc(viewer) },
		// the sidebar's Campaign Settings entry: shown when at least one tab is open to this viewer
		hasConfig: configNavFor(data, viewer, campaign).length > 0,
		campaign: {
			id: campaign.id,
			slug: campaign.slug,
			name: campaign.name,
			tagline: campaign.tagline,
			// the theme's accent, or the stored campaign accent when the theme has none (admin pages, 404s)
			accent: effectiveAccent(theme, campaign.accent),
			cover: campaign.cover,
			layout: campaign.layout,
			updatedLabel: latest ? timeAgo(latest) : 'never'
		},
		nav: navFor(data, viewer, campaign),
		bookmarks: bookmarksFor(data, viewer, campaign),
		relationCount: visibleRelationCount(data, viewer, campaign),
		// the Rules link shows once there is a rulebook to read, and always for whoever manages them
		rulebookCount: visibleRulebooks(viewer, campaign).length,
		navCollapsed: cookies.get('ledger_nav') === 'collapsed',
		theme: { css, banner: theme.banner, sidebar: theme.sidebar, preview, plain },
		// the 404 Page Builder's design for this campaign's 404s (+error.svelte); null = the default design
		notFound: campaign.notFound ? normalizeNotFoundAppearance(campaign.notFound.appearance) : null,
		// shown once after signing in (failed attempts since the last sign-in)
		signInNotice: takeNotice(locals.sessionId),
		foundry: { connected: hasMockWorld(campaign) },
		// directory icons outside the bundled set: +layout.ts loads the full Lucide set before drawing them
		extraIcons: [...new Set(data.directories.filter((d) => d.worldId === campaign.worldId && canViewDirectory(viewer, campaign, d.id) && !isBundledIcon(d.icon)).map((d) => d.icon))]
	};
};

function takeNotice(sessionId: string | null): string | null {
	const s = sessionId ? (db().sessions ?? []).find((x) => x.id === sessionId) : undefined;
	if (!s?.notice) return null;
	const notice = s.notice;
	mutate(
		(d) => {
			const x = d.sessions.find((y) => y.id === sessionId);
			if (x) {
				x.notice = null;
				changed('sessions', x);
			}
		},
		{ tracked: 'sign-in notice shown' }
	);
	return notice;
}
