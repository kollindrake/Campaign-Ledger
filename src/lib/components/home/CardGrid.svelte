<script lang="ts">
	import { page as appPage } from '$app/state';
	import type { CardData, CardPage } from '#lib/home/view';
	import type { CardVariant } from '#lib/types';
	import EntryCard from './EntryCard.svelte';

	// A grid of entry cards with "Show more" paging. Later pages come from
	// /c/<slug>/home.json, which re-checks the block and the viewer.
	let {
		page,
		variant = 'standard',
		columns = 3,
		blockId,
		kind = null,
		empty = 'Nothing to show yet.',
		label
	}: { page: CardPage; variant?: CardVariant; columns?: number; blockId: string; kind?: string | null; empty?: string; label: string } = $props();

	let extra = $state<CardData[]>([]);
	let next = $state(1);
	let loading = $state(false);
	let failed = $state(false);
	const cards = $derived([...page.cards, ...extra]);
	const more = $derived(cards.length < page.total);
	const list = $derived(variant === 'compact' || variant === 'text');
	const cols = $derived(list ? Math.min(columns, 2) : columns);

	async function load() {
		loading = true;
		failed = false;
		const q = new URLSearchParams({ block: blockId, page: String(next) });
		if (kind) q.set('kind', kind);
		if (appPage.url.searchParams.get('homepage') === 'draft') q.set('homepage', 'draft');
		try {
			const res = await fetch(`/c/${appPage.params.campaign}/home.json?${q}`);
			if (!res.ok) throw new Error(String(res.status));
			const data: CardPage = await res.json();
			extra = [...extra, ...data.cards];
			next++;
		} catch {
			failed = true;
		}
		loading = false;
	}
</script>

{#if cards.length}
	<ul class="grid" class:list style="--cols:{cols}" aria-label={label}>
		{#each cards as c (c.ref.id)}
			<li><EntryCard card={c} {variant} /></li>
		{/each}
	</ul>
	{#if more}
		<div class="more">
			<button class="btn" onclick={load} disabled={loading} aria-busy={loading}>
				{loading ? 'Loading…' : `Show more (${page.total - cards.length} left)`}
			</button>
			{#if failed}<span class="err" role="alert">Couldn't load more. Try again.</span>{/if}
		</div>
	{/if}
{:else}
	<p class="empty">{empty}</p>
{/if}

<style>
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		gap: calc(1rem * var(--space, 1));
	}
	.grid > li {
		display: flex;
		min-width: 0;
	}
	.grid > li > :global(*) {
		flex: 1;
	}
	.grid.list {
		gap: 0.5rem 1rem;
	}
	@container block (max-width: 760px) {
		.grid {
			grid-template-columns: repeat(min(var(--cols), 2), minmax(0, 1fr));
		}
	}
	@container block (max-width: 440px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.more {
		margin-top: 0.75rem;
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.err {
		color: var(--hidden);
		font-size: 0.875rem;
	}
</style>
