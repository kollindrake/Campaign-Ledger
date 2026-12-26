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
		rulebookCount = 0,
		can,
		worldTree = null,
		mode = 'manage',
		hasConfig = false,
		hasCharacter = false,
		collapsed = false,
		inDrawer = false,
		shortcut,
		onSearch,
		onToggle
	}: {
		campaign: { id: string; slug: string; name: string; tagline: string; cover: SceneArt; updatedLabel: string };
		nav: NavGroup[];
		bookmarks: EntryRef[];
		relationCount?: number;
		/** rulebooks this viewer can read (Rules library) */
		rulebookCount?: number;
		/** what to offer this viewer; pages and actions check again */
		can: { create: boolean; edit: boolean; directories: boolean; rules: boolean };
		/** the World section (directories from Directory Manager); null when switched off */
		worldTree?: { folders: SidebarFolder[]; loose: SidebarEntry[] } | null;
		mode?: 'manage' | 'player';
		/** the viewer can open at least one Campaign Settings tab (see #lib/config-nav) */
		hasConfig?: boolean;
		hasCharacter?: boolean;
		collapsed?: boolean;
		inDrawer?: boolean;
		shortcut: string;
		onSearch: () => void;
		onToggle?: () => void;
	} = $props();

	const base = $derived(`/c/${campaign.slug}`);
	const path = $derived(page.url.pathname);
	const current = (href: string) => (path === href ? 'page' : undefined);
	const rail = $derived(collapsed && !inDrawer);
</script>

<div class="sidebar ledger-sidebar" class:rail class:mobile={inDrawer}>
	{#if !inDrawer}
		<div class="identity">
			<Art art={campaign.cover} class="cover" />
			<div class="identity-text">
				<a class="campaign-name" href={base}>{campaign.name}</a>
				<span class="updated">Updated {campaign.updatedLabel}</span>
			</div>
			<button
				class="icon-btn on-cover"
				onclick={onToggle}
				aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
				aria-expanded={!collapsed}
				aria-controls="desktop-nav"
				title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
			>
				<Icon name="panel-left" size="nav" />
			</button>
		</div>
	{/if}

	<button class="search-btn" onclick={onSearch} aria-keyshortcuts="Control+K Meta+K /" title="Search ({shortcut})">
		<Icon name="search" size="md" />
		<span class="label">Search</span>
		{#if !inDrawer}<kbd class="label">{shortcut}</kbd>{/if}
	</button>


	<nav id={inDrawer ? 'drawer-nav' : 'desktop-nav'} aria-label="Campaign">
		<ul class="nav-list">
			<li>
				<a class="ledger-nav-link" href={base} aria-current={current(base)} title={rail ? 'Dashboard' : undefined}>
					<Icon name="layout-dashboard" size="nav" /><span class="label">Dashboard</span>
				</a>
			</li>
			{#if hasCharacter}
				<li>
					<a class="ledger-nav-link" href="{base}/character" aria-current={path.startsWith(`${base}/character`) ? 'page' : undefined} title={rail ? 'My Character' : undefined}>
						<Icon name="user" size="nav" /><span class="label">My Character</span>
					</a>
				</li>
			{/if}
			<li>
				<a class="ledger-nav-link" href="{base}/bookmarks" aria-current={current(`${base}/bookmarks`)} title={rail ? 'Bookmarks' : undefined}>
					<Icon name="bookmark" size="nav" /><span class="label">Bookmarks</span>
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
					<Icon name="network" size="nav" /><span class="label">Relations</span>
					{#if relationCount}<span class="count label">{relationCount}</span>{/if}
				</a>
			</li>
			<li>
				<a class="ledger-nav-link" href="{base}/maps" aria-current={path.startsWith(`${base}/maps`) ? 'page' : undefined} title={rail ? 'Maps' : undefined}>
					<Icon name="map" size="nav" /><span class="label">Maps</span>
				</a>
			</li>
			{#if rulebookCount || can.rules}
				<li>
					<a class="ledger-nav-link" href="{base}/rules" aria-current={path.startsWith(`${base}/rules`) ? 'page' : undefined} title={rail ? 'Rules' : undefined}>
						<Icon name="library" size="nav" /><span class="label">Rules</span>
						{#if rulebookCount}<span class="count label">{rulebookCount}</span>{/if}
					</a>
				</li>
			{/if}
			<!-- Session logs sit with the main links, no heading of their own -->
			{#each nav.filter((g) => g.id === 'sessions').flatMap((g) => g.items) as item (item.kind)}
				<li>
					<a class="ledger-nav-link" href={item.href} aria-current={path.startsWith(item.href) ? 'page' : undefined} title={rail ? item.label : undefined}>
						<Icon name={item.icon} size="nav" /><span class="label">{item.label}</span>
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
								<Icon name={item.icon} size="nav" /><span class="label">{item.label}</span>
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
					{#if !rail}
						{#if can.create}<a class="mini label" href="{base}/new" title="New entry" aria-label="New entry"><Icon name="file-plus" size="sm" /></a>{/if}
						{#if can.directories}<a class="mini label" href="{base}/configuration/structure/directories" title="Directory Manager" aria-label="Directory Manager"><Icon name="settings" size="sm" /></a>{/if}
					{/if}
				</div>
				{#if rail}
					<ul class="nav-list">
						<li>
							<a class="ledger-nav-link" href="{base}/w" aria-current={path.startsWith(`${base}/w`) ? 'page' : undefined} title="World">
								<Icon name="globe" size="nav" /><span class="label">World</span>
							</a>
						</li>
					</ul>
				{:else}
					<WorldTree tree={worldTree} {base} storageKey="ledger.world.{campaign.id}" idPrefix={inDrawer ? 'd' : 's'} {can}>
						{#snippet tools()}
							<div class="big-buttons">
								<a class="big" href="{base}/w" aria-current={path === `${base}/w` ? 'page' : undefined} aria-label="World index" data-tip="World index"><Icon name="library" size={inDrawer ? 'md' : 'lg'} />{#if inDrawer}<span>World index</span>{/if}</a>
								<a class="big" href="{base}/random" aria-label="Random entry" data-tip="Random entry" data-sveltekit-reload><Icon name="dices" size={inDrawer ? 'md' : 'lg'} />{#if inDrawer}<span>Random entry</span>{/if}</a>
							</div>
						{/snippet}
					</WorldTree>
					{#if !worldTree.folders.length && !worldTree.loose.length}
						<p class="world-empty">
							{#if can.directories && can.create}Nothing here yet. Make your first directory in <a href="{base}/configuration/structure/directories">Directory Manager</a>, or <a href="{base}/new">write an entry</a>.{:else}Nothing shared yet.{/if}
						</p>
					{/if}
				{/if}
			</div>
		{/if}

		{#each nav.filter((g) => g.id !== 'sessions') as group (group.id)}{@render navGroup(group)}{/each}

		{#if hasConfig && !inDrawer}
			<!-- Every setting lives in the Campaign Settings workspace; this is its only sidebar entry. -->
			<ul class="nav-list config-link">
				<li>
					<a class="ledger-nav-link" href="{base}/configuration" aria-current={path.startsWith(`${base}/configuration`) ? 'page' : undefined} title={rail ? 'Campaign Settings' : undefined}>
						<Icon name="settings" size="nav" /><span class="label">Campaign Settings</span>
					</a>
				</li>
			</ul>
		{/if}
	</nav>

	{#if inDrawer}
		<!-- phone drawer footer: quick links and, for those who can write, a full-width Create -->
		<div class="drawer-foot">
			<div class="foot-icons">
				<a class="foot-btn" href="{base}/profile/preferences" aria-label="Your preferences"><Icon name="sliders-horizontal" size="md" /><span>Preferences</span></a>
				{#if hasConfig}
					<a class="foot-btn" href="{base}/configuration" aria-label="Campaign Settings"><Icon name="settings" size="md" /><span>Settings</span></a>
				{/if}
			</div>
			{#if can.create}
				<a class="create" href="{base}/new"><Icon name="plus" size="md" /><span>Create</span></a>
			{/if}
		</div>
	{/if}
</div>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.9rem;
		min-height: 100%;
	}
	.mobile {
		min-height: auto;
		padding: 0.65rem;
	}
	.mobile .big {
		grid-auto-flow: column;
		justify-content: center;
		gap: 0.35rem;
		padding-inline: 0.25rem;
		font-size: 0.8rem;
		text-decoration: none;
		text-align: center;
	}
	.mobile .mini {
		width: 2.75rem;
		height: 2.75rem;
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
		background: linear-gradient(to top, rgb(10 8 6 / 0.88), rgb(10 8 6 / 0.12) 72%);
	}
	.identity-text {
		position: relative;
		z-index: 1;
		padding: 2.5rem 0.85rem 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		width: 100%;
		color: #fff;
		min-width: 0;
	}
	.campaign-name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 600;
		line-height: 1.15;
		color: #fff;
		text-decoration: none;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.campaign-name:hover {
		text-decoration: underline;
	}
	.campaign-name:focus-visible {
		outline-color: #fff;
	}
	.updated {
		font-size: 0.78rem;
		opacity: 0.9;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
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
	.config-link {
		margin-top: 0.25rem;
		padding-top: 0.6rem;
		border-top: var(--border-w, 1px) solid var(--rule);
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
	.big-buttons {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.35rem;
		margin-bottom: 0.15rem;
	}
	.big {
		display: grid;
		place-items: center;
		height: 2.9rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: var(--border-w, 1px) solid var(--rule);
		color: var(--ink-2);
	}
	.big:hover {
		color: var(--ink);
		border-color: var(--rule-strong);
		background: var(--surface);
	}
	.big[aria-current='page'] {
		color: var(--accent);
		border-color: var(--accent);
	}
	.drawer-foot {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-top: 0.75rem;
	}
	.foot-icons {
		display: flex;
		gap: 0.25rem;
	}
	.foot-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 2.75rem;
		padding-inline: 0.45rem;
		border-radius: var(--radius-sm);
		color: var(--ink-3);
		font-size: 0.85rem;
		text-decoration: none;
	}
	.foot-btn:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.create {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 2.9rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: var(--border-w, 1px) solid var(--rule);
		color: var(--ink);
		font-weight: 700;
		text-decoration: none;
	}
	.create:hover {
		border-color: var(--accent);
		color: var(--accent);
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
