<script lang="ts">
	import { page } from '$app/state';
	import AccountBox from '#lib/components/AccountBox.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Sheet from './Sheet.svelte';

	// Everything that is not a tab, for whoever is signed in: the server already
	// left out what they can't open. The account controls stay in view below.
	interface Item {
		label: string;
		icon: string;
		href: string;
		count?: number;
		reload?: boolean;
	}
	let {
		base,
		scope,
		nav,
		counts,
		can,
		hasCharacter,
		hasConfig,
		rulesTab,
		viewer,
		staff,
		mode
	}: {
		base: string;
		scope: string;
		nav: { id: string; items: { label: string; icon: string; count: number; href: string }[] }[];
		counts: { bookmarks: number; relations: number };
		can: { create: boolean };
		hasCharacter: boolean;
		hasConfig: boolean;
		/** Rules has a tab; without rulebooks that tab is Maps */
		rulesTab: boolean;
		viewer: { id: string; name: string; username: string; roleLabel: string; src: string };
		staff: boolean;
		mode: 'manage' | 'player';
	} = $props();

	let sheet = $state<Sheet>();
	export const open = () => sheet?.open();
	export const close = () => sheet?.close();

	const campaign = $derived<Item[]>([
		...(hasCharacter ? [{ label: 'My Character', icon: 'user', href: `${base}/character` }] : []),
		...(rulesTab ? [{ label: 'Maps', icon: 'map', href: `${base}/maps` }] : []),
		{ label: 'Bookmarks', icon: 'bookmark', href: `${base}/bookmarks`, count: counts.bookmarks },
		{ label: 'Relations', icon: 'network', href: `${base}/relations`, count: counts.relations },
		...nav.flatMap((g) => g.items),
		{ label: 'Random entry', icon: 'dices', href: `${base}/random`, reload: true }
	]);
	const setup = $derived<Item[]>([
		{ label: 'Preferences', icon: 'sliders-horizontal', href: `${base}/profile/preferences` },
		...(hasConfig ? [{ label: 'Campaign Settings', icon: 'settings', href: `${base}/configuration` }] : [])
	]);
	const here = (href: string) => (page.url.pathname === href || page.url.pathname.startsWith(`${href}/`) ? 'page' : undefined);
</script>

{#snippet list(items: Item[])}
	<ul>
		{#each items as i (i.href)}
			<li>
				<a class="ledger-nav-link" href={i.href} aria-current={here(i.href)} data-sveltekit-reload={i.reload ? true : undefined}>
					<Icon name={i.icon} size="nav" /><span>{i.label}</span>{#if i.count}<small>{i.count}</small>{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<Sheet bind:this={sheet} title="More" {scope}>
	{#if can.create}<a class="btn primary new" href="{base}/new"><Icon name="plus" size="md" /> New entry</a>{/if}
	<nav aria-label="More">
		{@render list(campaign)}
		<div class="setup">{@render list(setup)}</div>
	</nav>
	{#snippet foot()}<AccountBox {viewer} {staff} {mode} {base} compact />{/snippet}
</Sheet>

<style>
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.new {
			display: flex;
			justify-content: center;
			margin: 0 0.35rem 0.75rem;
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0 0.5rem;
		}
		.setup {
			margin-top: 0.5rem;
			padding-top: 0.5rem;
			border-top: 1px solid var(--rule);
		}
		a.ledger-nav-link {
			display: flex;
			align-items: center;
			gap: 0.65rem;
			min-height: 3rem;
			padding: 0.4rem 0.5rem;
			border-radius: 8px;
			color: var(--ink);
			font-size: 0.9375rem;
			font-weight: 600;
			line-height: 1.2;
			text-decoration: none;
		}
		a.ledger-nav-link :global(svg) {
			flex: none;
			color: var(--accent);
		}
		a[aria-current='page'] {
			background: var(--accent-soft);
		}
		small {
			margin-left: auto;
			color: var(--ink-3);
		}
	}
</style>
