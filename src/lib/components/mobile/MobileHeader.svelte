<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	// One line at the top of every phone page: Back (below the first page of a
	// tab), where you are, and New for whoever can write.
	let {
		title,
		home,
		scope,
		onBack = null,
		newHref = null
	}: { title: string; home: string; scope: string; onBack?: (() => void) | null; newHref?: string | null } = $props();
</script>

<header class="bar themed" data-ledger-theme={scope}>
	{#if onBack}
		<button type="button" class="act" onclick={onBack} aria-label="Back"><Icon name="arrow-left" size={22} /></button>
		<span class="title">{title}</span>
	{:else}
		<a class="title name" href={home}>{title}</a>
	{/if}
	{#if newHref}<a class="act new" href={newHref} aria-label="New entry"><Icon name="plus" size={22} /></a>{/if}
</header>

<style>
	.bar {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.bar {
			position: sticky;
			top: 0;
			z-index: 20;
			display: flex;
			align-items: center;
			flex: none;
			gap: 0.25rem;
			min-height: calc(var(--header-h) + env(safe-area-inset-top));
			padding: env(safe-area-inset-top) 0.35rem 0;
			background-color: var(--sidebar-bg, var(--bar));
			/* the one place the phone keeps the phosphor lines */
			background-image: var(--bar-texture);
			border-bottom: 1px solid var(--rule);
		}
		.title {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			color: var(--ink);
			font-family: var(--font-display);
			font-size: 1.125rem;
			text-decoration: none;
		}
		.name {
			padding: 0.6rem 0 0.6rem 0.65rem;
		}
		.act {
			display: grid;
			place-items: center;
			flex: none;
			width: 2.75rem;
			height: 2.75rem;
			border: 0;
			border-radius: 8px;
			background: none;
			color: var(--ink);
			cursor: pointer;
		}
		.new {
			color: var(--accent);
		}
	}
	/* on its side, a phone can't spare the height: the bar scrolls away with the page */
	@media (min-width: 560px) and (max-width: 960px) and (max-height: 500px) {
		.bar {
			position: static;
		}
	}
</style>
