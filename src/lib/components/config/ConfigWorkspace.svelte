<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import SettingsPicker from '#lib/components/mobile/SettingsPicker.svelte';

	// The Campaign Settings workspace frame: a row of category tabs, the chosen
	// category's own tabs under it, then the page. The rows come from the
	// registry in #lib/config-nav, already filtered on the server to what this
	// viewer may open; the active category and tab come from the address, so
	// nested pages (a template's editor, a directory's settings) light up
	// their tab too.
	interface Tab {
		id: string;
		label: string;
		icon: string;
		href: string;
	}
	interface TabWithChildren extends Tab {
		/** the tab's own address prefix (href may point at its first child) */
		base?: string;
		children?: Tab[];
	}
	interface Category extends Tab {
		tabs: TabWithChildren[];
	}
	let { nav, children }: { nav: Category[]; children: Snippet } = $props();

	const path = $derived(page.url.pathname);
	const under = (href: string) => path === href || path.startsWith(`${href}/`);
	const tabBase = (t: TabWithChildren) => t.base ?? t.href;
	const category = $derived(nav.find((c) => c.tabs.some((t) => under(tabBase(t)))) ?? null);
	const tab = $derived(category?.tabs.find((t) => under(tabBase(t))) ?? null);
	const child = $derived(tab?.children?.find((k) => under(k.href)) ?? null);

	let cats: HTMLElement;
	let tabs = $state<HTMLElement>();
	let subs = $state<HTMLElement>();
	// on narrow screens the rows scroll sideways: keep the active tab in view
	afterNavigate(() => {
		for (const row of [cats, tabs, subs]) {
			if (!row) continue;
			const el = row.querySelector<HTMLElement>('[aria-current="page"]');
			if (el && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2;
		}
	});
</script>

<div class="config ledger-settings">
	<SettingsPicker {nav} />
	<header class="config-head">
		<p class="config-title"><Icon name="settings" size="md" /> Campaign Settings</p>
		<nav class="cats" aria-label="Campaign Settings" bind:this={cats}>
			{#each nav as c (c.id)}
				<a href={c.href} aria-current={c.id === category?.id ? 'page' : undefined} data-sveltekit-noscroll>
					<Icon name={c.icon} size="md" /><span>{c.label}</span>
				</a>
			{/each}
		</nav>
		{#if category && category.tabs.length > 1}
			<nav class="tabs" aria-label="{category.label} pages" bind:this={tabs}>
				{#each category.tabs as t (t.id)}
					<a href={t.href} aria-current={t.id === tab?.id ? (path === t.href && !t.children?.length ? 'page' : 'location') : undefined} data-sveltekit-noscroll>
						<Icon name={t.icon} size="sm" /><span>{t.label}</span>
					</a>
				{/each}
			</nav>
		{/if}
		{#if tab?.children && tab.children.length > 1}
			<nav class="subs" aria-label="{tab.label} pages" bind:this={subs}>
				{#each tab.children as k (k.id)}
					<a href={k.href} aria-current={k.id === child?.id ? (path === k.href ? 'page' : 'location') : undefined} data-sveltekit-noscroll>
						<Icon name={k.icon} size="sm" /><span>{k.label}</span>
					</a>
				{/each}
			</nav>
		{/if}
	</header>

	<div class="config-page">
		{@render children()}
	</div>
</div>

<style>
	.config {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		min-width: 0;
	}
	.config-head {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		min-width: 0;
	}
	.config-title {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 0;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.cats,
	.tabs,
	.subs {
		display: flex;
		gap: 0.25rem;
		overflow-x: auto;
		scrollbar-width: thin;
		scroll-behavior: smooth;
	}
	.cats {
		gap: 0 1.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.cats a {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex: none;
		padding: 0.55rem 0.1rem 0.5rem;
		margin-bottom: -1px;
		border-bottom: 3px solid transparent;
		color: var(--ink-2);
		font-weight: 700;
		font-size: 0.95rem;
		text-decoration: none;
		white-space: nowrap;
	}
	.cats a:hover {
		color: var(--ink);
		border-bottom-color: var(--rule-strong);
	}
	.cats a[aria-current='page'] {
		color: var(--accent);
		border-bottom-color: var(--accent);
	}
	.tabs a {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex: none;
		min-height: 2.25rem;
		padding: 0.3rem 0.8rem;
		border-radius: 999px;
		border: var(--border-w, 1px) solid transparent;
		color: var(--ink-2);
		font-weight: 700;
		font-size: 0.875rem;
		text-decoration: none;
		white-space: nowrap;
	}
	.tabs a:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.tabs a[aria-current] {
		background: var(--accent-soft);
		border-color: color-mix(in srgb, var(--accent) 35%, transparent);
		color: var(--accent);
	}
	/* third row: a segmented switch, so it reads as part of the tab above */
	.subs {
		align-self: flex-start;
		max-width: 100%;
		gap: 0;
		padding: 0.2rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: 999px;
		background: var(--surface);
	}
	.subs a {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		flex: none;
		min-height: 2.1rem;
		padding: 0.25rem 0.9rem;
		border-radius: 999px;
		color: var(--ink-2);
		font-weight: 700;
		font-size: 0.85rem;
		text-decoration: none;
		white-space: nowrap;
	}
	.subs a:hover {
		color: var(--ink);
	}
	.subs a[aria-current] {
		background: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.config-page {
		min-width: 0;
	}

	@media (max-width: 600px) {
		/* full-bleed rows on phones so they can scroll edge to edge */
		.cats,
		.tabs {
			margin-inline: calc(-1 * var(--main-pad-x, 1rem));
			padding-inline: var(--main-pad-x, 1rem);
		}
		.cats a span {
			font-size: 0.9rem;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cats,
		.tabs {
			scroll-behavior: auto;
		}
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		/* the picker does the job of all three rows */
		.config-head {
			display: none;
		}
	}
</style>
