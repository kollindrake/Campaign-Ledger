<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	let { data } = $props();
	const d = $derived(data.dir);
</script>

<svelte:head><title>{d.name} · {data.world.name}</title></svelte:head>

<nav class="breadcrumbs" aria-label="Breadcrumb">
	<a href="/worlds/{data.world.slug}">{data.world.name}</a>
	{#each d.crumbs as c (c.slug)}<span aria-hidden="true">›</span><a href="/worlds/{data.world.slug}/directories/{c.slug}">{c.name}</a>{/each}
</nav>

<header class="head" style:--dir-color={d.color}>
	<Icon name={d.icon} size={30} />
	<div>
		<h1>{d.name}</h1>
		{#if d.description}<p class="lore">{d.description}</p>{/if}
	</div>
	{#if d.gmOnly}<span class="chip gm">GM only</span>{/if}
	{#if d.archived}<span class="chip gm">Archived</span>{/if}
	{#if data.gm}<a class="btn ghost" href="/admin/worlds/{data.world.id}/directories/{d.id}"><Icon name="edit" size={16} /> Edit</a>{/if}
</header>

{#if d.landing.length}<div class="lore landing"><RichText body={d.landing} /></div>{/if}

{#if d.showIndex || data.gm}
	{#if d.children.length}
		<section aria-labelledby="sub-h">
			<h2 id="sub-h">Directories</h2>
			<ul class="cards">
				{#each d.children as c (c.slug)}
					<li class="panel" style:--dir-color={c.color}>
						<a href="/worlds/{data.world.slug}/directories/{c.slug}"><Icon name={c.icon} size={18} /> {c.name}</a>
						<span class="count">{c.total}</span>
						{#if c.gmOnly}<span class="chip gm">GM only</span>{/if}
						{#if c.archived}<span class="chip gm">Archived</span>{/if}
						{#if c.description}<p>{c.description}</p>{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
	<section aria-labelledby="pages-h">
		<h2 id="pages-h">Pages</h2>
		{#if d.pages.length}
			<ul class="pages">
				{#each d.pages as p (p.ref.id)}
					<li>
						<EntryLink ref={p.ref} thumb />
						{#if p.children}<span class="count">+{p.children} below</span>{/if}
						{#if p.summary}<p>{p.summary}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No pages here yet.</p>
		{/if}
	</section>
{/if}

<style>
	.breadcrumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		font-size: 0.9rem;
		color: var(--ink-3);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.8rem;
		margin: 0.8rem 0 1.2rem;
		padding-left: 0.8rem;
		border-left: 4px solid var(--dir-color, var(--accent-rule));
	}
	.head > div {
		flex: 1;
		min-width: 12rem;
	}
	h1 {
		margin: 0;
	}
	.landing {
		max-width: var(--measure);
		margin-bottom: 1.5rem;
	}
	.cards {
		list-style: none;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
		gap: 0.7rem;
	}
	.cards li {
		padding: 0.7rem 0.9rem;
		border-left: 4px solid var(--dir-color, var(--accent-rule));
	}
	.cards a {
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.cards p,
	.pages p {
		margin: 0.3rem 0 0;
		color: var(--ink-2);
		font-size: 0.9rem;
	}
	.pages {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		max-width: var(--measure);
	}
	.count {
		color: var(--ink-3);
		font-size: 0.85rem;
		margin-left: 0.4rem;
	}
</style>
