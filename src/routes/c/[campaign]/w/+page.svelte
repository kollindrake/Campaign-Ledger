<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import DirectoryTree from '#lib/components/home/DirectoryTree.svelte';
	import Fold from '#lib/components/mobile/Fold.svelte';
	import EntryCard from '#lib/components/home/EntryCard.svelte';

	let { data } = $props();
	const base = $derived(`/c/${data.campaign.slug}/w`);
	const pages = $derived(Math.ceil(data.unfiled.total / data.unfiled.pageSize));
</script>

<svelte:head><title>{data.title} · {data.campaign.name}</title></svelte:head>

<div class="dir-page phone-rows">
	<header>
		<p class="kicker">{data.campaign.name}</p>
		<h1>{data.title}</h1>
	</header>
	<form class="search" role="search" action={base}>
		<label for="dq" class="visually-hidden">Search the {data.title.toLocaleLowerCase()}</label>
		<Icon name="search" size="md" />
		<input id="dq" name="q" type="search" value={data.q} placeholder="Search the {data.title.toLocaleLowerCase()}" />
		<button class="btn">Search</button>
	</form>

	{#if data.results}
		<section aria-labelledby="res-h" class="results">
			<h2 id="res-h">Results for “{data.q}”</h2>
			{#if data.results.categories.length}
				<ul class="cat-hits">
					{#each data.results.categories as c (c.id)}<li><a href="{base}/{c.id}">{c.name}</a>{#if c.description}<span> · {c.description}</span>{/if}</li>{/each}
				</ul>
			{/if}
			{#if data.results.cards.length}
				<ul class="cards">
					{#each data.results.cards as c (c.ref.id)}<li><EntryCard card={c} variant="horizontal" /></li>{/each}
				</ul>
			{:else}
				<p class="empty">No entry in the World matches. <a href="/c/{data.campaign.slug}/search?q={encodeURIComponent(data.q)}">Search the whole campaign</a> instead.</p>
			{/if}
			<p><a href={base}>Clear search</a></p>
		</section>
	{/if}

	{#if data.nodes.length}
		<DirectoryTree nodes={data.nodes} style="tiles" />
		<Fold label="Everything, as a tree" icon="list-tree">
			<section class="panel ledger-card tree-box" aria-labelledby="tree-h">
				<h2 id="tree-h">Everything, as a tree</h2>
				<DirectoryTree nodes={data.nodes} style="tree" showDescriptions={false} />
			</section>
		</Fold>
	{:else if !data.unfiled.total}
		<p class="empty">
			{#if data.canSetUp}The World is empty. Set up its directories in <a href="/c/{data.campaign.slug}/configuration/structure/directories">Directory Manager</a>, or <a href="/c/{data.campaign.slug}/new">write the first entry</a>.{:else}Nothing has been shared yet.{/if}
		</p>
	{/if}
	{#if data.unfiled.total}
		<section aria-labelledby="unfiled-h">
			<h2 id="unfiled-h" class="ledger-section-title">Not in a directory <span class="n">{data.unfiled.total}</span></h2>
			<ul class="cards">
				{#each data.unfiled.cards as c (c.ref.id)}<li><EntryCard card={c} variant="horizontal" /></li>{/each}
			</ul>
			{#if pages > 1}
				<nav class="pager" aria-label="Pages">
					{#if data.page > 0}<a class="btn" href="?page={data.page - 1}">← Previous</a>{/if}
					<span>Page {data.page + 1} of {pages}</span>
					{#if data.page < pages - 1}<a class="btn" href="?page={data.page + 1}">Next →</a>{/if}
				</nav>
			{/if}
		</section>
	{/if}
</div>

<style>
	.n {
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.pager {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		margin-top: 1rem;
	}
	.dir-page {
		max-width: var(--content-w, 72rem);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: calc(1.25rem * var(--space, 1));
	}
	h1 {
		font-size: calc(clamp(2rem, 4vw, 2.8rem) * var(--heading-scale, 1));
	}
	.search {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.3rem 0.4rem 0.3rem 0.8rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius);
		color: var(--ink-3);
		max-width: 40rem;
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		padding: 0.45rem 0;
		color: var(--ink);
	}
	.search input:focus-visible {
		outline: none;
	}
	.search:focus-within {
		outline: 2px solid var(--focus);
	}
	.results {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr));
		gap: 0.75rem;
	}
	.cards li {
		display: flex;
	}
	.cards li > :global(*) {
		flex: 1;
	}
	.cat-hits {
		margin: 0;
		padding-left: 1.2rem;
	}
	.cat-hits span {
		color: var(--ink-3);
	}
	.tree-box {
		padding: 1rem 1.25rem;
	}
	.tree-box h2 {
		font-size: calc(1.2rem * var(--heading-scale, 1));
		margin-bottom: 0.6rem;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		header .kicker {
			display: none;
		}
		h1 {
			font-size: calc(1.75rem * var(--heading-scale, 1));
		}
		.search {
			max-width: none;
			padding: 0.1rem 0.1rem 0.1rem 0.8rem;
			background: var(--field);
			border-radius: 10px;
		}
		.search > :global(svg) {
			flex: none;
		}
		.search .btn {
			border-color: transparent;
			background: none;
			color: var(--accent);
		}
		.tree-box {
			padding: 0;
			border: 0;
			background: none;
		}
		.tree-box h2 {
			display: none;
		}
	}
	@media (max-width: 520px) {
		.cards {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
