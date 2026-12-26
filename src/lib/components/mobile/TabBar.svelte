<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { TabId } from '#lib/mobile/places';

	// The phone's main navigation: along the bottom, or in a rail on the left
	// where there is more width than height (see #lib/mobile/viewport).
	let {
		base,
		current,
		rulesTab,
		scope,
		placeOf,
		onReturn,
		onMore
	}: {
		base: string;
		current: TabId;
		rulesTab: boolean;
		scope: string;
		/** the page a tab was left on, or null */
		placeOf: (tab: TabId) => string | null;
		/** a tab was pressed that leads back to where it was left */
		onReturn: (tab: TabId) => void;
		onMore: () => void;
	} = $props();

	const tabs = $derived([
		{ id: 'home' as TabId, label: 'Dashboard', icon: 'layout-dashboard', href: base },
		{ id: 'world' as TabId, label: 'World', icon: 'globe', href: `${base}/w` },
		rulesTab ? { id: 'rules' as TabId, label: 'Rules', icon: 'library', href: `${base}/rules` } : { id: 'maps' as TabId, label: 'Maps', icon: 'map', href: `${base}/maps` },
		{ id: 'search' as TabId, label: 'Search', icon: 'search', href: `${base}/search` }
	]);
	const onTab = $derived(tabs.some((t) => t.id === current));
</script>

<nav class="tabbar themed" data-ledger-theme={scope} aria-label="Main">
	{#each tabs as t (t.id)}
		{@const back = t.id === current ? null : placeOf(t.id)}
		<a href={back ?? t.href} aria-current={t.id === current ? 'true' : undefined} onclick={() => back && onReturn(t.id)}>
			<Icon name={t.icon} size={22} /><span>{t.label}</span>
		</a>
	{/each}
	<button type="button" onclick={onMore} aria-haspopup="dialog" aria-current={onTab ? undefined : 'true'}>
		<Icon name="menu" size={22} /><span>More</span>
	</button>
</nav>

<style>
	.tabbar {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.tabbar {
			position: fixed;
			inset: auto 0 0;
			z-index: 30;
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			height: calc(var(--tabbar-h) + env(safe-area-inset-bottom));
			padding-bottom: env(safe-area-inset-bottom);
			background: var(--sidebar-bg, var(--bar));
			border-top: 1px solid var(--rule);
		}
		a,
		button {
			position: relative;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 0.2rem;
			min-width: 0;
			padding: 0;
			border: 0;
			background: none;
			color: var(--ink-3);
			font: 600 0.6875rem/1 var(--font-ui);
			letter-spacing: 0;
			text-decoration: none;
			cursor: pointer;
			-webkit-tap-highlight-color: transparent;
		}
		[aria-current] {
			color: var(--accent);
		}
		/* the current tab is lit along the edge, so it doesn't rest on colour alone */
		[aria-current]::before {
			content: '';
			position: absolute;
			top: -1px;
			left: 22%;
			right: 22%;
			height: 3px;
			border-radius: 0 0 3px 3px;
			background: var(--accent);
		}
		:focus-visible {
			outline-offset: -3px;
		}
	}
	@media (min-width: 641px) and (max-width: 860px), (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.tabbar {
			inset: 0 auto 0 0;
			width: calc(var(--rail) + env(safe-area-inset-left));
			height: auto;
			padding: max(0.5rem, env(safe-area-inset-top)) 0 max(0.5rem, env(safe-area-inset-bottom)) env(safe-area-inset-left);
			display: flex;
			flex-direction: column;
			gap: 0.25rem;
			border-top: 0;
			border-right: 1px solid var(--rule);
		}
		a,
		button {
			flex: 0 1 4rem;
		}
		[aria-current]::before {
			inset: 22% auto 22% 0;
			width: 3px;
			height: auto;
			border-radius: 0 3px 3px 0;
		}
	}
</style>
