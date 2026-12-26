<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import DirectoryTree from '#lib/components/home/DirectoryTree.svelte';
	import EntryCard from '#lib/components/home/EntryCard.svelte';
	import RichText from '#lib/components/RichText.svelte';

	let { data } = $props();
	const base = $derived(`/c/${data.campaign.slug}/w`);
	const pages = $derived(Math.ceil(data.entries.total / data.entries.pageSize));
</script>

<svelte:head><title>{data.category.name} · {data.title} · {data.campaign.name}</title></svelte:head>

<div class="cat-page phone-rows">
	<aside class="nav panel ledger-card" aria-label={data.title}>
		<p class="kicker"><a href={base}>{data.title}</a></p>
		<DirectoryTree nodes={data.tree} style="tree" showDescriptions={false} current={data.category.id} />
	</aside>
	<div class="main">
		<nav aria-label="Breadcrumb" class="crumbs">
			<a href={base}>{data.title}</a>
			{#each data.path as p, i (p.id)}
				<span aria-hidden="true">›</span>
				{#if i === data.path.length - 1}<span aria-current="page">{p.name}</span>{:else}<a href="{base}/{p.id}">{p.name}</a>{/if}
			{/each}
		</nav>
		<header class="head">
			<span class="icon" aria-hidden="true" style:color={data.category.color}><Icon name={data.category.icon} size="lg" /></span>
			<div>
				<h1>{data.category.name}</h1>
				{#if data.category.gmOnly}<span class="chip gm gm-marker">GM only</span>{/if}
				{#if data.category.archived}<span class="chip gm-marker">Archived</span>{/if}
				{#if data.category.description}<p class="desc">{data.category.description}</p>{/if}
				{#if data.can.create || data.can.manage}
					<p class="gm-tools" data-admin>
						{#if data.can.create}<a class="btn" href="/c/{data.campaign.slug}/new?directory={data.category.id}"><Icon name="plus" size="sm" /> New entry here</a>{/if}
						{#if data.can.manage}<a class="btn ghost" href="/c/{data.campaign.slug}/configuration/structure/directories/{data.category.id}"><Icon name="settings" size="sm" /> Directory settings</a>{/if}
					</p>
				{/if}
			</div>
		</header>

		{#if data.landing.length}<div class="lore landing"><RichText body={data.landing} /></div>{/if}

		{#if data.showIndex && data.children.length}
			<section aria-labelledby="sub-h">
				<h2 id="sub-h" class="ledger-section-title">{data.legacy ? 'Subcategories' : 'Directories'}</h2>
				<DirectoryTree nodes={data.children} style="tiles" />
			</section>
		{/if}

		{#if data.showIndex}
		<section aria-labelledby="ent-h">
			<h2 id="ent-h" class="ledger-section-title">Entries <span class="n">{data.entries.total}</span></h2>
			{#if data.entries.cards.length}
				<ul class="cards">
					{#each data.entries.cards as c (c.ref.id)}<li><EntryCard card={c} variant="standard" /></li>{/each}
				</ul>
				{#if pages > 1}
					<nav class="pager" aria-label="Pages">
						{#if data.page > 0}<a class="btn" href="?page={data.page - 1}">← Previous</a>{/if}
						<span>Page {data.page + 1} of {pages}</span>
						{#if data.page < pages - 1}<a class="btn" href="?page={data.page + 1}">Next →</a>{/if}
					</nav>
				{/if}
			{:else}
				<p class="empty">No entries here yet.</p>
			{/if}
		</section>
		{/if}
	</div>
</div>

<style>
	.cat-page {
		display: grid;
		grid-template-columns: 17rem minmax(0, 1fr);
		gap: calc(1.75rem * var(--space, 1));
		max-width: var(--content-w, 92rem);
		align-items: start;
	}
	.nav {
		position: sticky;
		top: 1rem;
		padding: 0.9rem;
		max-height: calc(100vh - 2rem);
		overflow: auto;
	}
	.nav .kicker {
		margin-bottom: 0.5rem;
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: calc(1.4rem * var(--space, 1));
		min-width: 0;
	}
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.head {
		display: flex;
		gap: 1rem;
		align-items: flex-start;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 3.5rem;
		flex: none;
		border-radius: 50%;
		background: var(--accent-soft);
		color: var(--accent);
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
	}
	.desc {
		margin-top: 0.4rem;
		font-family: var(--font-lore);
		font-size: 1.08rem;
		color: var(--ink-2);
		max-width: var(--measure);
	}
	h2 {
		font-size: calc(1.2rem * var(--heading-scale, 1));
		padding-bottom: 0.4rem;
		margin-bottom: 0.8rem;
		border-bottom: 2px solid var(--accent-rule);
	}
	.n {
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: calc(1rem * var(--space, 1));
	}
	.cards li {
		display: flex;
	}
	.cards li > :global(*) {
		flex: 1;
	}
	.gm-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.7rem;
	}
	.landing {
		max-width: var(--measure);
	}
	.pager {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		margin-top: 1rem;
	}
	@media (max-width: 900px) {
		.cat-page {
			grid-template-columns: minmax(0, 1fr);
		}
		.nav {
			position: static;
			max-height: none;
			order: 2;
		}
	}
	/* phones drill in and out: the path above and the lists below do the tree's job */
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.nav,
		.icon {
			display: none;
		}
		.cat-page {
			grid-template-columns: minmax(0, 1fr);
		}
		.main {
			gap: 1.1rem;
		}
		.crumbs a {
			padding: 0.65rem 0;
			margin: -0.65rem 0;
		}
		h1 {
			font-size: calc(1.75rem * var(--heading-scale, 1));
		}
		h2 {
			margin-bottom: 0;
			border-bottom-width: 1px;
			border-color: var(--rule);
		}
		.desc {
			font-size: 1rem;
		}
		.gm-tools {
			gap: 0.25rem;
		}
		.gm-tools .btn {
			padding-inline: 0.75rem;
			font-size: 0.875rem;
		}
	}
</style>
