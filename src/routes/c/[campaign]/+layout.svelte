<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import StatusBanner from '#lib/components/StatusBanner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { accentVars } from '#lib/color';
	import { onMount } from 'svelte';

	let { data, children } = $props();

	// Initial value comes from the cookie so the server renders the right width.
	const initialCollapsed = () => data.navCollapsed;
	let collapsed = $state(initialCollapsed());
	let drawer: HTMLDialogElement;
	let menuButton: HTMLButtonElement;
	let leaveDialog: HTMLDialogElement | undefined = $state();
	let leaveReturnFocus: HTMLElement | null = null;
	let search: SearchDialog;
	let shortcut = $state('Ctrl K');
	let hasArrived = false;
	let dismissedLeftNotice = $state<string | null>(null);
	let dismissedJoinedNotice = $state<string | null>(null);
	let dismissedSteppedDownNotice = $state<string | null>(null);
	let seenSteppedDownNotice = false;
	const leftCampaignNotice = $derived(
		data.leftCampaign && data.leftCampaign !== dismissedLeftNotice ? data.leftCampaign : null
	);
	const joinedCampaignNotice = $derived(
		data.joinedCampaign && data.joinedCampaign !== dismissedJoinedNotice ? data.joinedCampaign : null
	);
	const steppedDownNotice = $derived(
		data.steppedDownCampaign && data.steppedDownCampaign !== dismissedSteppedDownNotice
			? data.steppedDownCampaign
			: null
	);

	onMount(() => {
		if (/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = '⌘K';
	});

	afterNavigate((nav) => {
		if (drawer?.open) drawer.close();
		if (leaveDialog?.open) leaveDialog.close();
		if (hasArrived && nav.from) {
			if (data.leftCampaign) dismissedLeftNotice = data.leftCampaign;
			if (data.joinedCampaign) dismissedJoinedNotice = data.joinedCampaign;
		}
		if (!data.steppedDownCampaign) {
			seenSteppedDownNotice = false;
			dismissedSteppedDownNotice = null;
		} else if (seenSteppedDownNotice && nav.from) {
			dismissedSteppedDownNotice = data.steppedDownCampaign;
		} else {
			seenSteppedDownNotice = true;
		}
		hasArrived = true;
	});

	function toggleCollapse() {
		collapsed = !collapsed;
		document.cookie = `ledger_nav=${collapsed ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
	}

	function openSearch() {
		if (drawer?.open) drawer.close();
		search.open();
	}

	function openLeave() {
		leaveReturnFocus = drawer?.open ? menuButton : (document.activeElement as HTMLElement | null);
		if (drawer?.open) drawer.close();
		leaveDialog?.showModal();
	}

	function closeLeave() {
		leaveDialog?.close();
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

	// The map workspace fills the viewport instead of scrolling like a document.
	const fullBleed = $derived(page.url.pathname === `/c/${data.campaign.slug}/maps`);

	const sidebarProps = $derived({
		campaign: data.campaign,
		campaigns: data.campaigns,
		nav: data.nav,
		bookmarks: data.bookmarks,
		role: data.role,
		viewer: data.viewer,
		shortcut,
		onSearch: openSearch,
		onLeave: data.canLeave ? openLeave : undefined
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

	<main id="main" tabindex="-1" class:full-bleed={fullBleed}>
		{#if !fullBleed && (joinedCampaignNotice || steppedDownNotice || leftCampaignNotice)}
			<div class="notice-wrap">
				{#if joinedCampaignNotice}
					<StatusBanner
						message={`Welcome to ${joinedCampaignNotice}. You’ve joined the campaign.`}
						onDismiss={() => (dismissedJoinedNotice = joinedCampaignNotice)}
					/>
				{/if}
				{#if steppedDownNotice}
					<StatusBanner
						message={`You’ve stepped down as GM. You’re now a player in ${steppedDownNotice}.`}
						onDismiss={() => (dismissedSteppedDownNotice = steppedDownNotice)}
					/>
				{/if}
				{#if leftCampaignNotice}
					<StatusBanner
						message={`You left ${leftCampaignNotice}.`}
						onDismiss={() => (dismissedLeftNotice = leftCampaignNotice)}
					/>
				{/if}
			</div>
		{/if}
		{@render children()}
	</main>

	<SearchDialog bind:this={search} slug={data.campaign.slug} campaignName={data.campaign.name} {shortcut} />

	{#if data.canLeave}
		<dialog
			bind:this={leaveDialog}
			class="leave-dialog panel"
			aria-labelledby="leave-campaign-title"
			aria-describedby="leave-campaign-desc"
			onclick={(e) => e.target === leaveDialog && closeLeave()}
			onclose={() => leaveReturnFocus?.focus?.()}
		>
			<div class="leave-inner">
				<h2 id="leave-campaign-title">Leave {data.campaign.name}?</h2>
				<p id="leave-campaign-desc" class="leave-desc">
					{#if data.role === 'gm'}
						You will step down as GM and lose access to this campaign and its entries, and your bookmarks for this campaign will be cleared. Another GM will need to invite you to rejoin.
					{:else}
						You will lose access to this campaign and its entries, and your bookmarks for this campaign will be cleared. You will need a new invite link from a GM to rejoin.
					{/if}
				</p>
				<div class="leave-actions">
					<button type="button" class="btn ghost" onclick={closeLeave}>Cancel</button>
					<form method="POST" action="/c/{data.campaign.slug}/leave">
						<button class="btn danger">Leave campaign</button>
					</form>
				</div>
			</div>
		</dialog>
	{/if}
</div>

<style>
	.shell {
		min-height: 100vh;
		min-height: 100dvh;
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
	main.full-bleed {
		padding: 0;
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
	}
	.notice-wrap {
		max-width: 92rem;
		margin-bottom: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.layout-directory .notice-wrap {
		max-width: 52rem;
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
		overscroll-behavior: contain;
	}
	.drawer::backdrop {
		background: rgb(20 16 10 / 0.5);
	}
	.leave-dialog {
		width: min(28rem, calc(100vw - 2rem));
		margin: auto;
		padding: 0;
		color: var(--ink);
	}
	.leave-dialog::backdrop {
		background: rgb(20 16 10 / 0.5);
	}
	.leave-inner {
		padding: 1.35rem 1.45rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.leave-inner h2 {
		font-size: 1.3rem;
	}
	.leave-desc {
		color: var(--ink-2);
		font-size: 0.9375rem;
	}
	.leave-actions {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.35rem;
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
			padding: max(0.4rem, env(safe-area-inset-top)) 0.6rem 0.4rem;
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
			padding: 1.1rem clamp(1rem, 4vw, 1.5rem) max(3rem, env(safe-area-inset-bottom));
		}
		main.full-bleed {
			padding: 0;
			height: calc(100dvh - 3.6rem);
		}
	}
</style>
