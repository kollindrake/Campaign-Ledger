<script lang="ts">
	import { page } from '$app/state';
	import type { EntryRef, SceneArt } from '#lib/types';
	import Art from './Art.svelte';
	import EntryLink from './EntryLink.svelte';
	import Icon from './Icon.svelte';
	import WorldTree from './WorldTree.svelte';
	import type { SidebarEntry, SidebarFolder } from '#lib/server/directory';

	interface NavGroup {
		id: string;
		label: string;
		icon: string;
		items: { kind: string; label: string; icon: string; count: number; href: string }[];
	}

	let {
		campaign,
		nav,
		bookmarks,
		relationCount = 0,
		role,
		worldTree = null,
		mode = 'manage',
		isGm = false,
		canConfigure = false,
		hasCharacter = false,
		collapsed = false,
		inDrawer = false,
		shortcut,
		onSearch,
		onToggle,
		onClose
	}: {
		campaign: { id: string; slug: string; name: string; tagline: string; cover: SceneArt; updatedLabel: string };
		nav: NavGroup[];
		bookmarks: EntryRef[];
		relationCount?: number;
		role: 'gm' | 'player';
		/** the World section (directories from Directory Manager); null when switched off */
		worldTree?: { folders: SidebarFolder[]; loose: SidebarEntry[] } | null;
		mode?: 'manage' | 'player';
		isGm?: boolean;
		/** Game Master (not Assistant): dashboard settings, appearance, Foundry, integrations */
		canConfigure?: boolean;
		hasCharacter?: boolean;
		collapsed?: boolean;
		inDrawer?: boolean;
		shortcut: string;
		onSearch: () => void;
		onToggle?: () => void;
		onClose?: () => void;
	} = $props();

	const base = $derived(`/c/${campaign.slug}`);
	const path = $derived(page.url.pathname);
	const current = (href: string) => (path === href ? 'page' : undefined);
	const rail = $derived(collapsed && !inDrawer);
</script>

<div class="sidebar ledger-sidebar" class:rail>
	<div class="identity">
		<Art art={campaign.cover} class="cover" />
		<div class="identity-text">
			<a class="campaign-name" href={base}>{campaign.name}</a>
			<span class="updated">Updated {campaign.updatedLabel}</span>
		</div>
		{#if inDrawer}
			<button class="icon-btn on-cover" onclick={onClose} aria-label="Close menu"><Icon name="close" /></button>
		{:else}
			<button
				class="icon-btn on-cover"
				onclick={onToggle}
				aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
				aria-expanded={!collapsed}
				aria-controls="desktop-nav"
				title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
			>
				<Icon name="sidebar" />
			</button>
		{/if}
	</div>

	<button class="search-btn" onclick={onSearch} aria-keyshortcuts="Control+K Meta+K /" title="Search ({shortcut})">
		<Icon name="search" size={18} />
		<span class="label">Search</span>
		<kbd class="label">{shortcut}</kbd>
	</button>


	<nav id={inDrawer ? 'drawer-nav' : 'desktop-nav'} aria-label="Campaign">
		<ul class="nav-list">
			<li>
				<a class="ledger-nav-link" href={base} aria-current={current(base)} title={rail ? 'Dashboard' : undefined}>
					<Icon name="home" /><span class="label">Dashboard</span>
				</a>
			</li>
			{#if hasCharacter}
				<li>
					<a class="ledger-nav-link" href="{base}/character" aria-current={path.startsWith(`${base}/character`) ? 'page' : undefined} title={rail ? 'My Character' : undefined}>
						<Icon name="user" /><span class="label">My Character</span>
					</a>
				</li>
			{/if}
			<li>
				<a class="ledger-nav-link" href="{base}/bookmarks" aria-current={current(`${base}/bookmarks`)} title={rail ? 'Bookmarks' : undefined}>
					<Icon name="bookmark" /><span class="label">Bookmarks</span>
					{#if bookmarks.length}<span class="count label">{bookmarks.length}</span>{/if}
				</a>
				{#if !rail && bookmarks.length}
					<ul class="bookmarks" aria-label="Bookmarked entries">
						{#each bookmarks.slice(0, 5) as b (b.id)}
							<li><EntryLink ref={b} thumb showGm={false} /></li>
						{/each}
					</ul>
				{/if}
			</li>
			<li>
				<a class="ledger-nav-link" href="{base}/relations" aria-current={path.startsWith(`${base}/relations`) ? 'page' : undefined} title={rail ? 'Relations' : undefined}>
					<Icon name="web" /><span class="label">Relations</span>
					{#if relationCount}<span class="count label">{relationCount}</span>{/if}
				</a>
			</li>
			<li>
				<a class="ledger-nav-link" href="{base}/maps" aria-current={path.startsWith(`${base}/maps`) ? 'page' : undefined} title={rail ? 'Maps' : undefined}>
					<Icon name="map" /><span class="label">Maps</span>
				</a>
			</li>
			<!-- Session logs sit with the main links, no heading of their own -->
			{#each nav.filter((g) => g.id === 'sessions').flatMap((g) => g.items) as item (item.kind)}
				<li>
					<a class="ledger-nav-link" href={item.href} aria-current={path.startsWith(item.href) ? 'page' : undefined} title={rail ? item.label : undefined}>
						<Icon name={item.icon} /><span class="label">{item.label}</span>
						<span class="count label">{item.count}</span>
					</a>
				</li>
			{/each}
		</ul>

		{#snippet navGroup(group: NavGroup)}
			<div class="group" role="group" aria-labelledby="{inDrawer ? 'd' : 's'}-grp-{group.id}">
				<p class="group-label kicker" id="{inDrawer ? 'd' : 's'}-grp-{group.id}">
					<span class="label">{group.label}</span>
				</p>
				<ul class="nav-list">
					{#each group.items as item (item.kind)}
						{@const href = item.href}
						<li>
							<a class="ledger-nav-link" {href} aria-current={path.startsWith(href) ? 'page' : undefined} title={rail ? item.label : undefined}>
								<Icon name={item.icon} /><span class="label">{item.label}</span>
								<span class="count label">{item.count}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/snippet}

		{#if worldTree}
			<div class="group" role="group" aria-labelledby="{inDrawer ? 'd' : 's'}-grp-world">
				<div class="group-head">
					<p class="group-label kicker" id="{inDrawer ? 'd' : 's'}-grp-world"><span class="label">World</span></p>
					{#if role === 'gm' && !rail}
						<a class="mini label" href="{base}/new" title="New entry" aria-label="New entry"><Icon name="plus" size={15} /></a>
						<a class="mini label" href="{base}/appearance/directory" title="Directory Manager" aria-label="Directory Manager"><Icon name="settings" size={15} /></a>
					{/if}
				</div>
				{#if rail}
					<ul class="nav-list">
						<li>
							<a class="ledger-nav-link" href="{base}/w" aria-current={path.startsWith(`${base}/w`) ? 'page' : undefined} title="World">
								<Icon name="globe" /><span class="label">World</span>
							</a>
						</li>
					</ul>
				{:else}
					<WorldTree tree={worldTree} {base} storageKey="ledger.world.{campaign.id}" idPrefix={inDrawer ? 'd' : 's'} />
					{#if !worldTree.folders.length && !worldTree.loose.length}
						<p class="world-empty">
							{#if role === 'gm'}Nothing here yet. Make your first directory in <a href="{base}/appearance/directory">Directory Manager</a>, or <a href="{base}/new">write an entry</a>.{:else}Nothing shared yet.{/if}
						</p>
					{/if}
				{/if}
			</div>
		{/if}

		{#each nav.filter((g) => g.id !== 'sessions') as group (group.id)}{@render navGroup(group)}{/each}

		{#if role === 'gm'}
			<p class="group-label kicker" id="{inDrawer ? 'd' : 's'}-grp-settings"><span class="label">Campaign settings</span></p>
			<ul class="nav-list" aria-labelledby="{inDrawer ? 'd' : 's'}-grp-settings">
				{#if canConfigure}
				<li>
					<a class="ledger-nav-link" href="{base}/settings" aria-current={current(`${base}/settings`)} title={rail ? 'Dashboard settings' : undefined}>
						<Icon name="settings" /><span class="label">Dashboard settings</span>
					</a>
				</li>
				<li>
					<a class="ledger-nav-link" href="{base}/appearance" aria-current={path.startsWith(`${base}/appearance`) && !path.startsWith(`${base}/appearance/directory`) ? 'page' : undefined} title={rail ? 'Appearance' : undefined}>
						<Icon name="palette" /><span class="label">Appearance</span>
					</a>
				</li>
				{/if}
				<li>
					<a class="ledger-nav-link" href="{base}/appearance/directory" aria-current={path.startsWith(`${base}/appearance/directory`) ? 'page' : undefined} title={rail ? 'Directory Manager' : undefined}>
						<Icon name="list" /><span class="label">Directory Manager</span>
					</a>
				</li>
				{#if canConfigure}
				<li>
					<a class="ledger-nav-link" href="{base}/foundry" aria-current={current(`${base}/foundry`)} title={rail ? 'Foundry and players' : undefined}>
						<Icon name="link" /><span class="label">Foundry and players</span>
					</a>
				</li>
				<li>
					<a class="ledger-nav-link" href="{base}/settings/integrations" aria-current={path.startsWith(`${base}/settings/integrations`) ? 'page' : undefined} title={rail ? 'Integrations and webhooks' : undefined}>
						<Icon name="plug" /><span class="label">Integrations</span>
					</a>
				</li>
				{/if}
			</ul>
		{/if}
	</nav>

</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.9rem;
		min-height: 100%;
	}
	.identity {
		position: relative;
		border-radius: var(--radius);
		overflow: hidden;
		min-height: 7.5rem;
		display: flex;
		align-items: flex-end;
		box-shadow: var(--shadow);
	}
	.identity :global(.cover) {
		position: absolute;
		inset: 0;
	}
	.identity::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(10 8 6 / 0.85), rgb(10 8 6 / 0.05) 75%);
	}
	.identity-text {
		position: relative;
		z-index: 1;
		padding: 0.75rem 0.85rem;
		display: flex;
		flex-direction: column;
		color: #fff;
		min-width: 0;
	}
	.campaign-name {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 600;
		line-height: 1.15;
		color: #fff;
		text-decoration: none;
	}
	.campaign-name:hover {
		text-decoration: underline;
	}
	.campaign-name:focus-visible {
		outline-color: #fff;
	}
	.updated {
		font-size: 0.8rem;
		opacity: 0.88;
	}
	.icon-btn {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: var(--radius-sm);
		border: 1px solid transparent;
		background: var(--surface);
		cursor: pointer;
	}
	.on-cover {
		position: absolute;
		z-index: 2;
		top: 0.5rem;
		right: 0.5rem;
		background: rgb(15 12 8 / 0.55);
		color: #fff;
		border-color: rgb(255 255 255 / 0.25);
	}
	.on-cover:hover {
		background: rgb(15 12 8 / 0.8);
	}
	.on-cover:focus-visible {
		outline-color: #fff;
	}
	.search-btn {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-height: 2.5rem;
		padding: 0.4rem 0.7rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink-2);
		cursor: pointer;
		text-align: left;
	}
	.search-btn:hover {
		border-color: var(--accent);
	}
	.search-btn span {
		flex: 1;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.nav-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.nav-list a {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-height: 2.35rem;
		padding: 0.35rem 0.6rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
		font-weight: 700;
		font-size: 0.9375rem;
	}
	.nav-list a:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.nav-list a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.count {
		margin-left: auto;
		font-size: 0.75rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	.group-label {
		padding: 0 0.6rem 0.2rem;
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: 0.15rem;
	}
	.group-head .group-label {
		flex: 1;
	}
	.mini {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: var(--radius-sm);
		color: var(--ink-3);
	}
	.mini:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.world-empty {
		padding: 0.2rem 0.6rem;
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.bookmarks {
		list-style: none;
		margin: 0.15rem 0 0.25rem 1.4rem;
		padding: 0 0 0 0.6rem;
		border-left: var(--border-w, 1px) solid var(--rule);
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.875rem;
	}
	.bookmarks :global(a) {
		max-width: 100%;
		padding: 0.15rem 0.2rem;
	}
	.bookmarks :global(.thumb) {
		width: 1.4rem !important;
		height: 1.4rem !important;
	}
	/* collapsed desktop rail */
	.rail {
		padding: 0.6rem;
		align-items: center;
	}
	.rail .identity {
		width: 3rem;
		min-height: 3rem;
		height: 3rem;
	}
	.rail .identity-text {
		display: none;
	}
	.rail .on-cover {
		inset: 0;
		width: 100%;
		height: 100%;
		background: rgb(15 12 8 / 0.35);
	}
	.rail .label,
	.rail .group-label {
		display: none;
	}
	.rail .group {
		border-top: var(--border-w, 1px) solid var(--rule);
		padding-top: 0.6rem;
	}
	.rail .search-btn,
	.rail .nav-list a {
		justify-content: center;
		width: 2.75rem;
		padding: 0;
	}
</style>
