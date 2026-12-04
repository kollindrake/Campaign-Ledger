<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
</script>

<svelte:head><title>Bookmarks · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name}</p>
	<h1>Bookmarks</h1>
	{#if data.bookmarks.length}
		<ul>
			{#each data.bookmarks as b (b.id)}
				<li><EntryLink ref={b} thumb thumbSize="md" /> <span class="k">{KINDS[b.kind].singular}</span></li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No bookmarks yet. Open an entry and choose Bookmark.</p>
	{/if}
</div>

<style>
	.page {
		max-width: 44rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
		margin: 0.25rem 0 1rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 2px solid var(--accent-rule);
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.55rem 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		font-weight: 700;
	}
	.k {
		font-weight: 400;
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
</style>
