<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import SearchDialog from '$lib/components/SearchDialog.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { accentVars } from '$lib/color';
	import { onMount } from 'svelte';

	let { data, children } = $props();

	// Initial value comes from the cookie so the server renders the right width.
	const initialCollapsed = () => data.navCollapsed;
	let collapsed = $state(initialCollapsed());
	let drawer: HTMLDialogElement;
	let menuButton: HTMLButtonElement;
	let search: SearchDialog;
	let shortcut = $state('Ctrl K');

	onMount(() => {
		if (/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = '⌘K';
	});

	afterNavigate(() => {
		if (drawer?.open) drawer.close();
	});

	function toggleCollapse() {
		collapsed = !collapsed;
		document.cookie = `ledger_nav=${collapsed ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
	}

	function openSearch() {
		if (drawer?.open) drawer.close();
		search.open();
	}

	function onKeydown(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		const typing = t.closest('input, textarea, select, [contenteditable="true"]');
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			openSearch();
		} else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
			e.preventDefault();
			openSearch();
		}
	}

	const sidebarProps = $derived({
		campaign: data.campaign,
		campaigns: data.campaigns,
		nav: data.nav,
		bookmarks: data.bookmarks,
		role: data.role,
		viewer: data.viewer,
		viewers: data.viewers,
		shortcut,
		onSearch: openSearch
	});
</script>

<svelte:window onkeydown={onKeydown} />

<div class="shell themed layout-{data.campaign.layout}" class:collapsed style={accentVars(data.campaign.accent)}>
	<a class="skip-link" href="#main">Skip to content</a>

	<header class="topbar">
		<button bind:this={menuButton} class="top-btn" onclick={() => drawer.showModal()} aria-label="Open menu" aria-haspopup="dialog">
			<Icon name="menu" />
		</button>
		<a class="top-name" href="/c/{data.campaign.slug}">{data.campaign.name}</a>
		<button class="top-btn" onclick={openSearch} aria-label="Search {data.campaign.name}">
			<Icon name="search" />
		</button>
	</header>

	<aside class="desktop-nav" aria-label="Campaign sidebar">
		<Sidebar {...sidebarProps} {collapsed} onToggle={toggleCollapse} />
	</aside>

	<dialog
		bind:this={drawer}
		class="drawer"
		aria-label="Campaign menu"
		onclick={(e) => e.target === drawer && drawer.close()}
		onclose={() => menuButton?.focus()}
	>
		<Sidebar {...sidebarProps} inDrawer onClose={() => drawer.close()} />
	</dialog>

	<main id="main" tabindex="-1">
		{@render children()}
	</main>

	<SearchDialog bind:this={search} slug={data.campaign.slug} campaignName={data.campaign.name} {shortcut} />
</div>

<style>
	.shell {
		min-height: 100vh;
		display: grid;
		grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
		transition: grid-template-columns 0.18s ease;
	}
	.shell.collapsed {
		grid-template-columns: var(--rail-w) minmax(0, 1fr);
	}
	.desktop-nav {
		position: sticky;
		top: 0;
		height: 100vh;
		overflow-y: auto;
		border-right: 1px solid var(--rule);
		background: color-mix(in srgb, var(--surface-2) 55%, var(--paper));
	}
	main {
		min-width: 0;
		padding: clamp(1rem, 2.5vw, 2rem) clamp(1rem, 3vw, 2.5rem) 4rem;
	}
	main:focus {
		outline: none;
	}
	.topbar {
		display: none;
	}
	.drawer {
		margin: 0;
		padding: 0;
		width: min(20rem, 88vw);
		max-width: none;
		height: 100%;
		max-height: none;
		border: 0;
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 0 40px rgb(0 0 0 / 0.35);
	}
	.drawer::backdrop {
		background: rgb(20 16 10 / 0.5);
	}

	@media (max-width: 860px) {
		.shell,
		.shell.collapsed {
			grid-template-columns: minmax(0, 1fr);
		}
		.desktop-nav {
			display: none;
		}
		.topbar {
			position: sticky;
			top: 0;
			z-index: 20;
			display: flex;
			align-items: center;
			gap: 0.5rem;
			padding: 0.4rem 0.6rem;
			background: color-mix(in srgb, var(--paper) 92%, transparent);
			backdrop-filter: blur(8px);
			border-bottom: 1px solid var(--rule);
		}
		.top-name {
			flex: 1;
			min-width: 0;
			font-family: var(--font-display);
			font-weight: 600;
			font-size: 1.1rem;
			color: var(--ink);
			text-decoration: none;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.top-btn {
			display: grid;
			place-items: center;
			width: 2.75rem;
			height: 2.75rem;
			border: 1px solid var(--rule);
			border-radius: var(--radius-sm);
			background: var(--surface);
			cursor: pointer;
		}
		main {
			padding: 1rem 1rem 3rem;
		}
	}
</style>
