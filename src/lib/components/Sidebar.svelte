<script lang="ts">
	import { page } from '$app/state';
	import type { EntryRef, LayoutId, SceneArt } from '#lib/types';
	import Art from './Art.svelte';
	import CampaignSwitcher from './CampaignSwitcher.svelte';
	import EntryLink from './EntryLink.svelte';
	import Icon from './Icon.svelte';

	interface NavGroup {
		id: string;
		label: string;
		icon: string;
		items: { kind: string; label: string; icon: string; count: number }[];
	}

	let {
		campaign,
		campaigns,
		nav,
		bookmarks,
		role,
		viewer,
		collapsed = false,
		inDrawer = false,
		shortcut,
		onSearch,
		onLeave,
		onToggle,
		onClose
	}: {
		campaign: { slug: string; name: string; tagline: string; cover: SceneArt; updatedLabel: string };
		campaigns: { slug: string; name: string; tagline: string; cover: SceneArt; layout: LayoutId }[];
		nav: NavGroup[];
		bookmarks: EntryRef[];
		role: 'gm' | 'player';
		viewer: { id: string; name: string; email?: string };
		collapsed?: boolean;
		inDrawer?: boolean;
		shortcut: string;
		onSearch: () => void;
		onLeave?: () => void;
		onToggle?: () => void;
		onClose?: () => void;
	} = $props();

	const base = $derived(`/c/${campaign.slug}`);
	const path = $derived(page.url.pathname);
	const current = (href: string) => (path === href ? 'page' : undefined);
	const rail = $derived(collapsed && !inDrawer);
</script>

<div class="sidebar" class:rail>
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

	{#if !rail}
		<CampaignSwitcher {campaigns} current={campaign.slug} />
	{/if}

	<button class="search-btn" onclick={onSearch} aria-keyshortcuts="Control+K Meta+K /" title="Search ({shortcut})">
		<Icon name="search" size={18} />
		<span class="label">Search</span>
		<kbd class="label">{shortcut}</kbd>
	</button>

	<nav id={inDrawer ? 'drawer-nav' : 'desktop-nav'} aria-label="Campaign">
		<ul class="nav-list">
			<li>
				<a href={base} aria-current={current(base)} title={rail ? 'Dashboard' : undefined}>
					<Icon name="home" /><span class="label">Dashboard</span>
				</a>
			</li>
			<li>
				<a href="{base}/bookmarks" aria-current={current(`${base}/bookmarks`)} title={rail ? 'Bookmarks' : undefined}>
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
				<a href="{base}/maps" aria-current={current(`${base}/maps`)} title={rail ? 'Maps' : undefined}>
					<Icon name="map" /><span class="label">Maps</span>
				</a>
			</li>
		</ul>

		{#each nav as group (group.id)}
			<div class="group" role="group" aria-labelledby="{inDrawer ? 'd' : 's'}-grp-{group.id}">
				<p class="group-label kicker" id="{inDrawer ? 'd' : 's'}-grp-{group.id}">
					<span class="label">{group.label}</span>
				</p>
				<ul class="nav-list">
					{#each group.items as item (item.kind)}
						{@const href = `${base}/k/${item.kind}`}
						<li>
							<a {href} aria-current={current(href)} title={rail ? item.label : undefined}>
								<Icon name={item.icon} /><span class="label">{item.label}</span>
								<span class="count label">{item.count}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/each}

		{#if role === 'gm'}
			<div class="group gm-group" role="group" aria-labelledby="{inDrawer ? 'd' : 's'}-grp-gm">
				<p class="group-label kicker" id="{inDrawer ? 'd' : 's'}-grp-gm">
					<span class="label">GM tools</span>
				</p>
				<ul class="nav-list">
					<li>
						<a href="{base}/settings" aria-current={current(`${base}/settings`)} title={rail ? 'Campaign configuration' : undefined}>
							<Icon name="settings" /><span class="label">Campaign configuration</span>
						</a>
					</li>
				</ul>
			</div>
		{/if}
	</nav>

	{#if !rail}
		<div class="account">
			<div class="account-meta">
				<span class="account-name">{viewer.name}</span>
				<span class="account-role">{role === 'gm' ? 'Game master' : 'Player'}</span>
			</div>
			<p class="viewer-note">{role === 'gm' ? 'Sees GM-only entries and notes.' : 'GM-only entries are hidden.'}</p>
			<div class="account-actions">
				{#if onLeave}
					<button type="button" class="btn ghost danger-text account-btn" onclick={onLeave}>
						Leave campaign
					</button>
				{/if}
				<form method="POST" action="/logout">
					<button class="btn ghost account-btn">Sign out</button>
				</form>
			</div>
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
		color: #fff;
		min-width: 0;
		width: 100%;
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
		background: rgb(15 12 8 / 0.58);
		color: #fff;
		border-color: rgb(255 255 255 / 0.25);
	}
	.on-cover:hover {
		background: rgb(15 12 8 / 0.82);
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
		border: 1px solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink-2);
		cursor: pointer;
		text-align: left;
	}
	.search-btn:hover {
		border-color: var(--accent);
		color: var(--ink);
	}
	.search-btn span {
		flex: 1;
		min-width: 0;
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
		gap: 2px;
	}
	.nav-list a {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-height: 2.4rem;
		padding: 0.35rem 0.6rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
		font-weight: 700;
		font-size: 0.9375rem;
		min-width: 0;
	}
	.nav-list a :global(svg) {
		flex: none;
	}
	.nav-list .label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
	.nav-list a[aria-current='page'] .count {
		color: var(--accent);
	}
	.count {
		margin-left: auto;
		flex: none;
		font-size: 0.75rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	.group-label {
		padding: 0 0.6rem 0.2rem;
	}
	.gm-group {
		padding-top: 0.65rem;
		border-top: 1px solid var(--rule);
	}
	.bookmarks {
		list-style: none;
		margin: 0.15rem 0 0.25rem 1.4rem;
		padding: 0 0 0 0.6rem;
		border-left: 1px solid var(--rule);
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
	.account {
		margin-top: auto;
		padding-top: 0.75rem;
		border-top: 1px solid var(--rule);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.account-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.4rem;
	}
	.account-name {
		font-weight: 700;
		font-size: 0.9rem;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.account-role {
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ink-3);
		flex: none;
	}
	.account-actions {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-top: 0.2rem;
	}
	.account-btn {
		width: 100%;
		justify-content: center;
		min-height: 2.2rem;
		padding: 0.25rem 0.65rem;
		font-size: 0.84rem;
	}
	.viewer-note {
		font-size: 0.78rem;
		color: var(--ink-3);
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
		border-top: 1px solid var(--rule);
		padding-top: 0.6rem;
	}
	.rail .search-btn,
	.rail .nav-list a {
		justify-content: center;
		width: 2.75rem;
		padding: 0;
	}
	.rail .nav-list a[aria-current='page'] {
		box-shadow: inset 0 0 0 1.5px var(--accent-rule);
	}
</style>
