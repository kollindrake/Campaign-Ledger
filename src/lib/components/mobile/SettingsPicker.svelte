<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import Sheet from './Sheet.svelte';

	// Campaign Settings on a phone: one button that says which page is open,
	// and a list of every page this person may open (the server already left
	// out the rest) in place of the three rows of tabs.
	interface Tab {
		id: string;
		label: string;
		icon: string;
		href: string;
		children?: Tab[];
	}
	let { nav }: { nav: { id: string; label: string; tabs: Tab[] }[] } = $props();

	let sheet = $state<Sheet>();
	const path = $derived(page.url.pathname);
	const under = (href: string) => path === href || path.startsWith(`${href}/`);
	// a tab with its own pages is listed as those pages
	const groups = $derived(nav.map((c) => ({ ...c, pages: c.tabs.flatMap((t) => (t.children?.length ? t.children : [t])) })));
	const group = $derived(groups.find((g) => g.pages.some((p) => under(p.href))));
	const open = $derived(group?.pages.find((p) => under(p.href)));
	afterNavigate(() => sheet?.close());
</script>

<button type="button" class="picker" aria-haspopup="dialog" onclick={() => sheet?.open()}>
	<Icon name={open?.icon ?? 'settings'} size="nav" />
	<span class="where"><small>{group?.label ?? 'Campaign Settings'}</small><strong>{open?.label ?? 'Choose a page'}</strong></span>
	<span class="change">All settings <Icon name="chevron-down" size="sm" /></span>
</button>

<Sheet bind:this={sheet} title="Campaign Settings" scope={page.data.campaign?.id ?? ''}>
	<nav aria-label="All campaign settings">
		{#each groups as g (g.id)}
			<h3>{g.label}</h3>
			<ul>
				{#each g.pages as p (p.href)}
					<li><a href={p.href} aria-current={under(p.href) ? 'page' : undefined}><Icon name={p.icon} size="md" /><span>{p.label}</span></a></li>
				{/each}
			</ul>
		{/each}
	</nav>
</Sheet>

<style>
	.picker {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.picker {
			display: flex;
			align-items: center;
			gap: 0.8rem;
			width: 100%;
			min-height: 3.75rem;
			padding: 0.5rem 0.9rem;
			border: 0;
			border-radius: 12px;
			background: var(--surface);
			color: var(--ink);
			font: inherit;
			text-align: left;
			cursor: pointer;
		}
		.picker > :global(svg) {
			flex: none;
			color: var(--accent);
		}
		.where {
			display: grid;
			min-width: 0;
			line-height: 1.3;
		}
		small {
			color: var(--ink-3);
			font-size: 0.8125rem;
		}
		.change {
			display: inline-flex;
			align-items: center;
			gap: 0.25rem;
			flex: none;
			margin-left: auto;
			color: var(--accent);
			font-size: 0.875rem;
			font-weight: 600;
		}
		h3 {
			margin: 1rem 0.35rem 0.2rem;
			color: var(--ink-3);
			font: 600 0.875rem/1.3 var(--font-ui);
			letter-spacing: 0;
		}
		h3:first-child {
			margin-top: 0;
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}
		a {
			display: flex;
			align-items: center;
			gap: 0.75rem;
			min-height: 3rem;
			padding: 0 0.5rem;
			border-radius: 8px;
			color: var(--ink);
			font-weight: 600;
			text-decoration: none;
		}
		a :global(svg) {
			flex: none;
			color: var(--ink-3);
		}
		a[aria-current] {
			background: var(--accent-soft);
			color: var(--accent);
		}
		a[aria-current] :global(svg) {
			color: inherit;
		}
	}
</style>
