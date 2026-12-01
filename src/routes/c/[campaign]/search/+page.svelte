<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
</script>

<svelte:head><title>Search · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name}</p>
	<h1>Search</h1>
	<form method="GET" role="search">
		<label for="q" class="visually-hidden">Search {data.campaign.name}</label>
		<input id="q" name="q" type="search" value={data.q} placeholder="Character, place or player" />
		<button class="btn primary">Search</button>
	</form>
	{#if data.q}
		<p class="count" role="status">{data.hits.length} result{data.hits.length === 1 ? '' : 's'} in {data.campaign.name} for “{data.q}”.</p>
		<ul>
			{#each data.hits as h (h.ref.id)}
				<li>
					<EntryLink ref={h.ref} thumb thumbSize="md" />
					<span class="meta">{KINDS[h.ref.kind].singular}{h.player ? ` · Player: ${h.player}` : ''}</span>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.page {
		max-width: 44rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
	}
	form {
		display: flex;
		gap: 0.5rem;
	}
	input {
		flex: 1;
		min-width: 0;
		padding: 0.55rem 0.75rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.count {
		color: var(--ink-3);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.5rem 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		font-weight: 700;
	}
	.meta {
		font-weight: 400;
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
</style>
