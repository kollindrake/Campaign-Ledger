<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MobileSearch from '#lib/components/mobile/MobileSearch.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
</script>

<svelte:head><title>Search · {data.campaign.name}</title></svelte:head>

<MobileSearch base="/c/{data.campaign.slug}" q={data.q} hits={data.hits} rulebooks={data.rulebooks} bookmarks={data.bookmarks} />

<div class="page">
	<header class="page-head">
		<p class="kicker">{data.campaign.name} <span aria-hidden="true">/</span> Search</p>
		<h1>Search</h1>
		<p class="intro">Searches entries, summaries, and player names in this campaign only.</p>
	</header>

	<form class="search-form panel" method="GET" role="search">
		<label for="q" class="visually-hidden">Search {data.campaign.name}</label>
		<div class="input-wrap">
			<Icon name="search" size="md" />
			<input id="q" name="q" type="search" value={data.q} placeholder="Character, place or player" autocomplete="off" />
		</div>
		<button class="btn primary">Search</button>
	</form>

	{#if data.q}
		<p class="count" role="status">{data.hits.length} result{data.hits.length === 1 ? '' : 's'} in {data.campaign.name} for “{data.q}”.</p>
		{#if data.hits.length}
			<section class="list-card panel" aria-label="Search results">
				<ul>
					{#each data.hits as h (h.ref.id)}
						<li>
							<span class="entry-wrap"><EntryLink ref={h.ref} thumb thumbSize="md" /></span>
							<span class="meta">
								<span class="chip">{KINDS[h.ref.kind].singular}</span>
								{#if h.player}<span class="player">Player: {h.player}</span>{/if}
							</span>
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<div class="empty-card panel">
				<p class="empty">No matching entries in {data.campaign.name}. Try a shorter name or browse from the dashboard.</p>
				<a class="btn" href="/c/{data.campaign.slug}">Back to dashboard</a>
			</div>
		{/if}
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
	h1 {
		font-size: calc(clamp(1.9rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
		margin-top: 0.3rem;
	}
	.intro {
		margin-top: 0.35rem;
		color: var(--ink-3);
		font-size: 0.9375rem;
	}
	.search-form {
		display: flex;
		gap: 0.6rem;
		padding: 0.75rem;
	}
	.input-wrap {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0 0.75rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink-3);
	}
	.input-wrap:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
		background: var(--surface);
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		padding: 0.55rem 0;
		color: var(--ink);
	}
	input:focus-visible {
		outline: none;
	}
	.count {
		color: var(--ink-3);
		font-size: 0.9rem;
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
		gap: 0.6rem 1rem;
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
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.5rem;
		font-weight: 400;
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.player {
		color: var(--ink-2);
		font-weight: 700;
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
		.search-form {
			flex-direction: column;
		}
		.search-form .btn {
			justify-content: center;
		}
		li {
			flex-wrap: wrap;
		}
	}
	/* phones have their own search (MobileSearch) */
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.page {
			display: none;
		}
	}
</style>
