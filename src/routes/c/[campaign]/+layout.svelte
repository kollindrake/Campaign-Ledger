<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import AccountBox from '#lib/components/AccountBox.svelte';
	import ModeSwitch from '#lib/components/ModeSwitch.svelte';
	import { accentVars } from '#lib/color';
	import { setThemeContext, type PreviewMessage } from '#lib/theme-context';
	import type { ThemeBanner } from '#lib/types';
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	let { data, children } = $props();

	// ---- campaign theme ----
	// The published theme (or, for the editing GM, their draft) arrives as a
	// stylesheet scoped to [data-ledger-theme="<campaign id>"]. Inside the
	// Appearance editor's preview frames the editor posts updated CSS live.
	let live = $state<{ css: string; banner: ThemeBanner } | null>(null);
	const themeCss = $derived(live?.css ?? data.theme.css);
	setThemeContext({
		get banner() {
			return live?.banner ?? data.theme.banner;
		},
		get preview() {
			return data.theme.preview;
		}
	});
	onMount(() => {
		if (!data.theme.preview || window.parent === window) return;
		const onMessage = (e: MessageEvent<PreviewMessage>) => {
			if (e.origin !== location.origin || e.source !== window.parent) return;
			if (e.data?.type !== 'ledger-theme-preview' || typeof e.data.css !== 'string' || e.data.css.includes('<')) return;
			live = { css: e.data.css, banner: e.data.banner };
		};
		window.addEventListener('message', onMessage);
		window.parent.postMessage({ type: 'ledger-theme-preview-ready' }, location.origin);
		return () => window.removeEventListener('message', onMessage);
	});
	// Keep the draft flag on links inside a preview frame, so navigating there keeps the draft.
	afterNavigate(() => {
		if (data.theme.preview) {
			for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/c/"]')) {
				const u = new URL(a.href);
				if (!u.searchParams.has('appearance')) {
					u.searchParams.set('appearance', 'draft');
					a.href = u.pathname + u.search;
				}
			}
		}
	});

	// Admin pages (settings, appearance, Foundry) keep the plain Ledger look,
	// so a broken theme can always be fixed from them.
	const adminPage = $derived(/\/(settings|appearance|foundry|integrations)(\/|$)/.test(page.route.id ?? ''));
	// Presentation mode: no sidebar or admin controls, full-width pages, the
	// campaign's background behind everything. Admin pages always keep the
	// management shell so settings can be reached.
	const presenting = $derived(data.mode === 'present' && !adminPage);
	const previewingAsPlayer = $derived(data.mode === 'player' && data.realRole === 'gm');
	const presentNav = $derived(data.nav.flatMap((g) => g.items));
	const base = $derived(`/c/${data.campaign.slug}`);
	const scope = $derived(data.campaign.id);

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
		nav: data.nav,
		bookmarks: data.bookmarks,
		relationCount: data.relationCount,
		role: data.role,
		directory: data.directory,
		mode: data.mode,
		isGm: data.realRole === 'gm',
		hasCharacter: data.role === 'player',
		shortcut,
		onSearch: openSearch
	});
</script>

<svelte:head>
	<!-- The GM's uploaded site icon (Appearance → Banner). Without one, app.html's default favicon.ico stays. -->
	{#if data.theme.banner.favicon}
		<link rel="icon" href="/c/{data.campaign.slug}/theme-assets/{data.theme.banner.favicon}" />
	{/if}
</svelte:head>

<svelte:window onkeydown={onKeydown} />


<div class="shell layout-{data.campaign.layout}" class:collapsed class:presenting class:ledger-presentation={presenting}>
	<a class="skip-link" href="#main">Skip to content</a>

	{#if previewingAsPlayer}
		<div class="player-preview" role="status">
			<span><strong>Player preview.</strong> You're seeing {data.campaign.name} with player permissions: GM-only entries, notes and controls are hidden.</span>
			<form method="POST" action="{base}/mode">
				<input type="hidden" name="mode" value="manage" />
				<input type="hidden" name="back" value={page.url.pathname} />
				<button class="exit">Exit player preview</button>
			</form>
		</div>
	{/if}

	{#if presenting}
		<header class="present-bar themed" data-ledger-theme={scope}>
			<a class="present-name" href={base}>{data.campaign.name}</a>
			<nav class="present-nav" aria-label="Campaign">
				<a href={base} aria-current={page.url.pathname === base ? 'page' : undefined}>Home</a>
				{#if data.directory}<a href="{base}/w" aria-current={page.url.pathname.startsWith(`${base}/w`) ? 'page' : undefined}>{data.directory.title}</a>{/if}
				{#each presentNav as item (item.kind)}
					<a href="{base}/k/{item.kind}" aria-current={page.url.pathname === `${base}/k/${item.kind}` ? 'page' : undefined}>{item.label}</a>
				{/each}
				{#if data.relationCount}<a href="{base}/relations" aria-current={page.url.pathname.startsWith(`${base}/relations`) ? 'page' : undefined}>Relations</a>{/if}
			</nav>
			<button class="top-btn present-search" onclick={openSearch} aria-label="Search {data.campaign.name}"><Icon name="search" /></button>
			<ModeSwitch slug={data.campaign.slug} mode={data.mode} isGm={data.realRole === 'gm'} compact />
		</header>
	{/if}

	<header class="topbar themed" data-ledger-theme={scope}>
		<button bind:this={menuButton} class="top-btn" onclick={() => drawer.showModal()} aria-label="Open menu" aria-haspopup="dialog">
			<Icon name="menu" />
		</button>
		<a class="top-name" href="/c/{data.campaign.slug}">{data.campaign.name}</a>
		<button class="top-btn" onclick={openSearch} aria-label="Search {data.campaign.name}">
			<Icon name="search" />
		</button>
	</header>

	<aside class="desktop-nav" aria-label="Campaign sidebar">
		<div class="side-scope themed" data-ledger-theme={scope}>
			<Sidebar {...sidebarProps} {collapsed} onToggle={toggleCollapse} />
		</div>
		{#if !collapsed}<AccountBox viewer={data.viewer} viewers={data.viewers} role={data.role} idPrefix="s" />{/if}
	</aside>

	<dialog
		bind:this={drawer}
		class="drawer"
		aria-label="Campaign menu"
		onclick={(e) => e.target === drawer && drawer.close()}
		onclose={() => menuButton?.focus()}
	>
		<div class="drawer-inner">
			<div class="side-scope themed" data-ledger-theme={scope}>
				<Sidebar {...sidebarProps} inDrawer onClose={() => drawer.close()} />
			</div>
			<AccountBox viewer={data.viewer} viewers={data.viewers} role={data.role} idPrefix="d" />
		</div>
	</dialog>

	<main
		id="main"
		tabindex="-1"
		class="themed"
		class:ledger-backdrop={!adminPage}
		class:admin={adminPage}
		data-ledger-theme={adminPage ? undefined : scope}
		style={adminPage ? accentVars(data.campaign.accent) : undefined}
	>
		{#if data.theme.preview}
			<p class="preview-flag">Draft preview, visible only to you</p>
		{/if}
		{@render children()}
	</main>

	<!-- Campaign theme. Placed after the content so, at equal specificity, custom
	     CSS wins over component styles in both dev and production builds. -->
	{@html `<style data-ledger-theme-css>${themeCss}</style>`}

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
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--rule);
	}
	.side-scope {
		flex: 1;
		background: var(--sidebar-bg, color-mix(in srgb, var(--surface-2) 55%, var(--paper)));
		color: var(--ink);
	}
	.drawer-inner {
		min-height: 100%;
		display: flex;
		flex-direction: column;
	}
	main {
		--main-pad-x: clamp(1rem, 3vw, 2.5rem);
		--main-pad-top: clamp(1rem, 2.5vw, 2rem);
		min-width: 0;
		background: var(--paper);
		color: var(--ink);
		padding: var(--main-pad-top) var(--main-pad-x) 4rem;
		container: main / inline-size;
	}
	/* ---- presentation mode ---- */
	.presenting,
	.presenting.collapsed {
		grid-template-columns: minmax(0, 1fr);
	}
	.presenting .desktop-nav,
	.presenting .topbar {
		display: none;
	}
	.presenting main {
		--main-pad-x: clamp(1rem, 5vw, 4rem);
	}
	.presenting :global(.gm-marker),
	.presenting :global([data-admin]) {
		display: none !important;
	}
	.present-bar {
		position: sticky;
		top: 0;
		z-index: 25;
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0.5rem clamp(1rem, 5vw, 4rem);
		background: color-mix(in srgb, var(--paper) 88%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.present-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1.15rem;
		color: var(--heading, var(--ink));
		text-decoration: none;
		white-space: nowrap;
	}
	.present-nav {
		flex: 1;
		display: flex;
		gap: 0.25rem;
		overflow-x: auto;
		scrollbar-width: thin;
	}
	.present-nav a {
		padding: 0.35rem 0.65rem;
		border-radius: 999px;
		color: var(--ink-2);
		text-decoration: none;
		font-weight: 700;
		font-size: 0.875rem;
		white-space: nowrap;
	}
	.present-nav a:hover {
		color: var(--ink);
		background: var(--surface-2);
	}
	.present-nav a[aria-current='page'] {
		color: var(--accent);
		background: var(--accent-soft);
	}
	.present-search {
		display: grid !important;
		flex: none;
	}
	.player-preview {
		grid-column: 1 / -1;
		position: sticky;
		top: 0;
		z-index: 40;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		padding: 0.45rem 1rem;
		background: #3b2a5a;
		color: #fff;
		font-size: 0.875rem;
	}
	.player-preview .exit {
		border: 1px solid rgb(255 255 255 / 0.7);
		background: transparent;
		color: #fff;
		border-radius: 999px;
		padding: 0.2rem 0.75rem;
		font-weight: 700;
		cursor: pointer;
	}
	.shell:has(.player-preview) {
		grid-template-rows: auto 1fr;
	}
	.present-bar {
		grid-column: 1 / -1;
	}
	main:focus {
		outline: none;
	}
	main.admin {
		font-family: var(--font-ui);
	}
	.preview-flag {
		position: sticky;
		top: 0;
		z-index: 30;
		margin: -0.5rem 0 1rem;
		padding: 0.35rem 0.75rem;
		width: fit-content;
		border-radius: 999px;
		background: #1d1a16;
		color: #fff;
		font: 700 0.75rem/1.4 'Atkinson Hyperlegible', system-ui, sans-serif;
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
			border-bottom: var(--border-w, 1px) solid var(--rule);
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
			border: var(--border-w, 1px) solid var(--rule);
			border-radius: var(--radius-sm);
			background: var(--surface);
			cursor: pointer;
		}
		main {
			--main-pad-x: 1rem;
			--main-pad-top: 1rem;
			padding: 1rem 1rem 3rem;
		}
		.present-bar {
			flex-wrap: wrap;
			gap: 0.4rem 0.75rem;
		}
		.present-nav {
			order: 3;
			flex-basis: 100%;
		}
	}
</style>
