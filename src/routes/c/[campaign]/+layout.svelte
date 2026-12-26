<script lang="ts">
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import SearchDialog from '#lib/components/SearchDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import AccountBox from '#lib/components/AccountBox.svelte';
	import MobileHeader from '#lib/components/mobile/MobileHeader.svelte';
	import MoreMenu from '#lib/components/mobile/MoreMenu.svelte';
	import TabBar from '#lib/components/mobile/TabBar.svelte';
	import { trackKeyboard } from '#lib/mobile/keyboard';
	import { Places, parentOf, tabOf, type TabId } from '#lib/mobile/places';
	import { phone } from '#lib/mobile/viewport';
	import { setThemeContext, type PreviewMessage } from '#lib/theme-context';
	import type { ThemeBanner, ThemeSidebar } from '#lib/types';
	import { page } from '$app/state';
	import { onMount } from 'svelte';

	let { data, children } = $props();

	// ---- campaign theme ----
	// The published theme (or, for the editing GM, their draft) arrives as a
	// stylesheet scoped to [data-ledger-theme="<campaign id>"]. Inside the
	// Appearance editor's preview frames the editor posts updated CSS live.
	let live = $state<{ css: string; banner: ThemeBanner; sidebar: ThemeSidebar } | null>(null);
	const themeCss = $derived(live?.css ?? data.theme.css);
	const sidebarCover = $derived(live?.sidebar ?? data.theme.sidebar);
	setThemeContext({
		get banner() {
			return live?.banner ?? data.theme.banner;
		},
		get sidebar() {
			return sidebarCover;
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
			live = { css: e.data.css, banner: e.data.banner, sidebar: e.data.sidebar };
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
	const previewingAsPlayer = $derived(data.mode === 'player' && data.staff);
	const base = $derived(`/c/${data.campaign.slug}`);
	const scope = $derived(data.campaign.id);

	// Initial value comes from the cookie so the server renders the right width.
	const initialCollapsed = () => data.navCollapsed;
	let collapsed = $state(initialCollapsed());
	let search = $state<SearchDialog>()!;
	let shortcut = $state('Ctrl K');

	onMount(() => {
		if (/Mac|iPhone|iPad/.test(navigator.platform)) shortcut = '⌘K';
	});

	// ---- the phone layout: tabs, Back and where each tab was left ----
	let more = $state<MoreMenu>();
	const tab = $derived(tabOf(page.url.pathname, base));
	/** The reader and the map fill the screen and bring their own bar. */
	const immersive = $derived(/\/(rules|maps)\/\[id\]$/.test(page.route.id ?? ''));
	const TITLES: Record<TabId, string> = { home: '', world: 'World', rules: 'Rules', maps: 'Maps', search: 'Search', more: '' };
	const title = $derived.by(() => {
		const rest = page.url.pathname.slice(base.length);
		if (/^\/new/.test(rest)) return 'New entry';
		if (/^\/configuration/.test(rest)) return 'Campaign Settings';
		if (/^\/profile/.test(rest)) return 'Your account';
		if (/^\/bookmarks/.test(rest)) return 'Bookmarks';
		if (/^\/relations/.test(rest)) return 'Relations';
		if (/^\/character/.test(rest)) return 'My Character';
		return TITLES[tab] || data.campaign.name;
	});
	const TOP = $derived([base, `${base}/w`, `${base}/rules`, `${base}/maps`, `${base}/search`]);
	const newHref = $derived.by(() => {
		if (!data.can.create || page.url.pathname === `${base}/new`) return null;
		// these pages add something else, with a button of their own
		if (/\/(rules|maps|configuration|profile)(\/|$)/.test(page.route.id ?? '')) return null;
		const d = page.data as { category?: { id: string }; legacy?: boolean; kind?: string };
		if (page.route.id?.endsWith('/w/[category]') && d.category && !d.legacy) return `${base}/new?directory=${d.category.id}`;
		return `${base}/new${page.route.id?.endsWith('/k/[kind]') && d.kind ? `?kind=${d.kind}` : ''}`;
	});

	const places = new Places();
	let remembered = $state(0);
	let returning: TabId | null = null;
	/** pages opened since this one was loaded: how far Back can go without leaving the app */
	let depth = 0;
	const placeOf = (t: TabId) => (remembered >= 0 ? (places.get(t)?.href ?? null) : null);
	beforeNavigate((nav) => {
		if (nav.from && !page.error) places.remember(nav.from.url, base, window.scrollY);
	});
	afterNavigate((nav) => {
		more?.close();
		if (nav.type === 'enter') depth = 0;
		else if (nav.type === 'popstate') depth = Math.max(0, depth + (nav.delta ?? -1));
		else depth++;
		const place = returning && places.get(returning);
		returning = null;
		if (page.error) places.forget(page.url, base);
		else if (place && place.href === page.url.pathname + page.url.search) requestAnimationFrame(() => window.scrollTo(0, place.scroll));
		remembered++;
	});
	function back() {
		// after saving, the page before is the form: go up instead
		const saved = ['saved', 'created', 'restored'].some((k) => page.url.searchParams.has(k));
		if (depth > 0 && !saved) history.back();
		else goto(parentOf(page.url.pathname, base, (page.data as { trail?: { slug: string }[] }).trail));
	}
	$effect(() => {
		if (phone.current) return trackKeyboard();
	});

	function toggleCollapse() {
		collapsed = !collapsed;
		document.cookie = `ledger_nav=${collapsed ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
	}

	function openSearch() {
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
		cover: sidebarCover,
		nav: data.nav,
		bookmarks: data.bookmarks,
		relationCount: data.relationCount,
		rulebookCount: data.rulebookCount,
		can: data.can,
		worldTree: data.worldTree,
		mode: data.mode,
		hasConfig: data.hasConfig,
		hasCharacter: !data.can.hidden,
		shortcut,
		onSearch: openSearch
	});
</script>

<svelte:window onkeydown={onKeydown} />


<!-- An error page (the campaign 404 page or the app's default error) draws the whole page itself. -->
{#if page.error}
	{@render children()}
{:else}
<div class="shell layout-{data.campaign.layout}" class:immersive class:collapsed class:plain={data.theme.plain}>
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


	{#if !immersive}
		<MobileHeader {title} home={base} {scope} onBack={TOP.includes(page.url.pathname) ? null : back} {newHref} />
	{/if}

	<aside class="desktop-nav" aria-label="Campaign sidebar">
		<div class="side-scope themed" data-ledger-theme={scope}>
			<Sidebar {...sidebarProps} {collapsed} onToggle={toggleCollapse} />
		</div>
		{#if !collapsed}
			<div class="account-scope themed" data-ledger-theme={scope}>
				<AccountBox viewer={data.viewer} staff={data.staff} mode={data.mode} {base} />
			</div>
		{/if}
	</aside>

	<main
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
	</main>

	<TabBar {base} current={tab} rulesTab={!!data.rulebookCount || data.can.rules} {scope} {placeOf} onReturn={(t) => (returning = t)} onMore={() => more?.open()} />
	<MoreMenu
		bind:this={more}
		{base}
		{scope}
		nav={data.nav}
		counts={{ bookmarks: data.bookmarks.length, relations: data.relationCount }}
		can={data.can}
		hasCharacter={!data.can.hidden}
		hasConfig={data.hasConfig}
		rulesTab={!!data.rulebookCount || data.can.rules}
		viewer={data.viewer}
		staff={data.staff}
		mode={data.mode}
	/>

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
	.shell.plain {
		--crt-texture: none;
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
		border-right: calc(var(--wall-w) * 2) solid var(--wall);
	}
	.side-scope > :global(.sidebar) {
		flex: 1;
	}
	.side-scope {
		flex: 1;
		display: flex;
		flex-direction: column;
		background-color: var(--sidebar-bg, var(--surface-3));
		background-image: var(--crt-texture);
		color: var(--ink);
	}
	main {
		--main-pad-x: clamp(1rem, 3vw, 2.5rem);
		--main-pad-top: clamp(1rem, 2.5vw, 2rem);
		min-width: 0;
		background: var(--paper);
		color: var(--ink);
		padding: var(--main-pad-top) var(--main-pad-x) 4rem;
		container: main / inline-size;
		/* a column, so the page body fills the height of short pages */
		display: flex;
		flex-direction: column;
	}
	.page-body {
		flex: 1 0 auto;
		min-width: 0;
	}
	.signin-notice {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		padding: 0.5rem 1rem;
		background: var(--surface-2);
		color: var(--ink);
		border-bottom: 2px solid var(--warn);
	}
	.signin-notice a {
		color: inherit;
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
		background: #050a03;
		color: #dbebd3;
		border-bottom: 4px solid #e9b54a;
		font-size: 0.875rem;
	}
	.player-preview .exit,
	.signin-notice .exit {
		border: 1px solid currentColor;
		background: transparent;
		color: inherit;
		border-radius: 2px;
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
		background: #050a03;
		color: #dbebd3;
		font: 700 0.75rem/1.4 var(--font-ui);
	}

	/* the phone layout; its colours, type and shared pieces are in src/mobile.css */
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.shell {
			display: flex;
			flex-direction: column;
			min-height: 100dvh;
		}
		.player-preview {
			position: static;
		}
		.desktop-nav {
			display: none;
		}
		main {
			flex: 1 0 auto;
			--main-pad-x: 1rem;
			--main-pad-top: 1rem;
			padding: 1rem 1rem calc(var(--bottom) + 2rem);
			/* a size container would hold fixed bars inside the page in older browsers */
			container-type: normal;
		}
		.immersive {
			height: 100dvh;
			overflow: hidden;
		}
		.immersive main {
			flex: 1;
			min-height: 0;
			padding: 0 0 var(--bottom);
		}
		.immersive .page-body {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
		}
	}
	@media (min-width: 641px) and (max-width: 860px), (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.shell {
			padding-left: calc(var(--rail) + env(safe-area-inset-left));
		}
		main {
			padding-inline: 1.5rem max(1.5rem, env(safe-area-inset-right));
			--main-pad-x: 1.5rem;
		}
		.immersive main {
			padding-inline: 0;
		}
	}
</style>
