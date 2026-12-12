<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import AccountBox from '#lib/components/AccountBox.svelte';
	import { setThemeContext, type PreviewMessage } from '#lib/theme-context';
	import type { ThemeBanner } from '#lib/types';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import SiteBranding from '#lib/components/SiteBranding.svelte';
	import { brandingHidden } from '#lib/branding';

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
	// Keep the draft flag on links inside a preview frame, so navigating there
	// keeps the draft; keep the plain flag the same way, so a GM fixing a
	// broken theme can move around Campaign Settings without it.
	afterNavigate(() => {
		const flag = data.theme.preview ? 'draft' : data.theme.plain ? 'plain' : null;
		if (flag) {
			for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/c/"]:not([data-appearance-exit])')) {
				const u = new URL(a.href);
				if (!u.searchParams.has('appearance')) {
					u.searchParams.set('appearance', flag);
					a.href = u.pathname + u.search;
				}
			}
		}
	});

	// Campaign Settings and the profile page wear the campaign theme like every
	// other page. ?appearance=plain (linked from Appearance → Theme) shows them,
	// and everything else, without it.
	const adminPage = $derived(/\/(configuration|profile)(\/|$)/.test(page.route.id ?? ''));
	let noticeClosed = $state(false);
	// Campaign Ledger's signature at the foot of <main> (not on the map viewer or in preview frames)
	const branded = $derived(!brandingHidden(page.route.id, page.url.searchParams));
	const previewingAsPlayer = $derived(data.mode === 'player' && data.realRole === 'gm');
	const base = $derived(`/c/${data.campaign.slug}`);
	const scope = $derived(data.campaign.id);

	// Initial value comes from the cookie so the server renders the right width.
	const initialCollapsed = () => data.navCollapsed;
	let collapsed = $state(initialCollapsed());
	let drawer = $state<HTMLDialogElement>()!;
	let menuButton = $state<HTMLButtonElement>();
	let search = $state<SearchDialog>()!;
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
		worldTree: data.worldTree,
		mode: data.mode,
		isGm: data.realRole === 'gm',
		hasConfig: data.hasConfig,
		hasCharacter: data.role === 'player',
		shortcut,
		onSearch: openSearch
	});
</script>

<svelte:window onkeydown={onKeydown} />


<!-- An error page (the campaign 404 page or the app's default error) draws the whole page itself. -->
{#if page.error}
	{@render children()}
{:else}
<div class="shell layout-{data.campaign.layout}" class:collapsed>
	<a class="skip-link" href="#main">Skip to content</a>

	{#if data.signInNotice && !noticeClosed}
		<div class="signin-notice" role="alert">
			<span>{data.signInNotice}</span>
			<a href="/c/{data.campaign.slug}/profile/security">Review security</a>
			<button class="exit" onclick={() => (noticeClosed = true)}>Dismiss</button>
		</div>
	{/if}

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


	<header class="topbar themed" data-ledger-theme={scope}>
		<button bind:this={menuButton} class="top-btn" onclick={() => drawer.showModal()} aria-label="Open menu" aria-haspopup="dialog">
			<Icon name="menu" size="nav" />
		</button>
		<a class="top-name" href="/c/{data.campaign.slug}">{data.campaign.name}</a>
		<button class="top-btn" onclick={openSearch} aria-label="Search {data.campaign.name}">
			<Icon name="search" size="nav" />
		</button>
	</header>

	<aside class="desktop-nav" aria-label="Campaign sidebar">
		<div class="side-scope themed" data-ledger-theme={scope}>
			<Sidebar {...sidebarProps} {collapsed} onToggle={toggleCollapse} />
		</div>
		{#if !collapsed}
			<div class="account-scope themed" data-ledger-theme={scope}>
				<AccountBox viewer={data.viewer} realRole={data.realRole} mode={data.mode} {base} />
			</div>
		{/if}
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
			<div class="account-scope themed" data-ledger-theme={scope}>
				<AccountBox viewer={data.viewer} realRole={data.realRole} mode={data.mode} {base} />
			</div>
		</div>
	</dialog>

	<main
		class:branded
		id="main"
		tabindex="-1"
		class="themed ledger-backdrop"
		class:admin={adminPage}
		data-ledger-theme={scope}
	>
		{#if data.theme.preview}
			<p class="preview-flag">Draft preview, visible only to you</p>
		{:else if data.theme.plain}
			<p class="preview-flag">Showing without the campaign theme · <a href={page.url.pathname} data-appearance-exit data-sveltekit-reload>Turn the theme back on</a></p>
		{/if}
		<div class="page-body">{@render children()}</div>
		{#if branded}<SiteBranding />{/if}
	</main>

	<!-- Campaign theme. Placed after the content so, at equal specificity, custom
	     CSS wins over component styles in both dev and production builds. -->
	{@html `<style data-ledger-theme-css>${themeCss}</style>`}

	<SearchDialog bind:this={search} slug={data.campaign.slug} campaignName={data.campaign.name} {shortcut} />
</div>
{/if}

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
	.side-scope > :global(.sidebar) {
		flex: 1;
	}
	.side-scope {
		flex: 1;
		display: flex;
		flex-direction: column;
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
		/* a column, so the signature sits at the bottom of short pages */
		display: flex;
		flex-direction: column;
	}
	.page-body {
		flex: 1 0 auto;
		min-width: 0;
	}
	/* the signature's own padding takes the place of the bottom padding */
	main.branded {
		padding-bottom: 0;
	}
	main.branded > .page-body {
		padding-bottom: 2.5rem;
	}
	.signin-notice {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		padding: 0.5rem 1rem;
		background: #7a2e0e;
		color: #fff;
	}
	.signin-notice a {
		color: #fff;
		font-weight: 600;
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
	.player-preview .exit,
	.signin-notice .exit {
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
	main:focus {
		outline: none;
	}
	main.admin {
		font-family: var(--font-ui);
	}
	.preview-flag a {
		color: inherit;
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
			gap: 0.25rem;
			min-height: 3.25rem;
			padding: 0.25rem 0.4rem;
			background: color-mix(in srgb, var(--sidebar-bg, var(--surface-2)) 94%, transparent);
			backdrop-filter: blur(8px);
			border-bottom: var(--border-w, 1px) solid var(--rule);
		}
		.top-name {
			flex: 1;
			min-width: 0;
			padding-left: 0.25rem;
			font-family: var(--font-display);
			font-weight: 600;
			font-size: 1.05rem;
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
			border: 0;
			border-radius: var(--radius-sm);
			background: none;
			color: var(--ink-2);
			cursor: pointer;
		}
		.top-btn:hover {
			background: var(--surface-2);
			color: var(--ink);
		}
		main {
			--main-pad-x: 1rem;
			--main-pad-top: 1rem;
			padding: 1rem 1rem 3rem;
		}
		main.branded {
			padding-bottom: 0;
		}
		main.branded > .page-body {
			padding-bottom: 2rem;
		}
	}
</style>
