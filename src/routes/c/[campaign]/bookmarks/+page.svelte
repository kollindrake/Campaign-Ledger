<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
</script>

<svelte:head><title>Bookmarks · {data.campaign.name}</title></svelte:head>

<div class="page">
	<header class="page-head">
		<p class="kicker">{data.campaign.name} <span aria-hidden="true">/</span> Saved</p>
		<div class="heading-row">
			<h1>Bookmarks</h1>
			{#if data.bookmarks.length}
				<span class="chip">{data.bookmarks.length}</span>
			{/if}
		</div>
		<p class="intro">Entries you’ve pinned for quick reference during play.</p>
	</header>

	{#if data.bookmarks.length}
		<section class="list-card panel" aria-label="Bookmarked entries">
			<ul>
				{#each data.bookmarks as b (b.id)}
					<li>
						<span class="entry-wrap"><EntryLink ref={b} thumb thumbSize="md" /></span>
						<span class="chip">{KINDS[b.kind].singular}</span>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<div class="empty-card panel">
			<p class="empty">No bookmarks yet. Open an entry and choose Bookmark.</p>
			<a class="btn" href="/c/{data.campaign.slug}">Back to dashboard</a>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 52rem;
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
	}
	.page-head {
		padding: 0.25rem 0 0.25rem;
	}
	.kicker span {
		color: var(--accent);
		padding: 0 0.2rem;
	}
	.heading-row {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin-top: 0.3rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
	}
	.intro {
		margin-top: 0.35rem;
		color: var(--ink-3);
		font-size: 0.9375rem;
	}
	.list-card {
		overflow: hidden;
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
		gap: 0.75rem 1rem;
		padding: 0.75rem clamp(0.9rem, 2vw, 1.25rem);
		border-bottom: var(--border-w, 1px) solid var(--rule);
		font-weight: 700;
		transition: background-color 140ms ease;
	}
	li:last-child {
		border-bottom: 0;
	}
	li:hover {
		background: var(--accent-soft);
	}
	.entry-wrap {
		min-width: 0;
		flex: 1;
	}
	.entry-wrap :global(a) {
		overflow-wrap: anywhere;
	}
	.empty-card {
		padding: 1.25rem 1.4rem;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.empty-card .empty {
		padding: 0;
	}
	@media (max-width: 480px) {
		li {
			flex-wrap: wrap;
		}
	}
</style>
