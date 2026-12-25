<script lang="ts">
	import EntryCard from '#lib/components/home/EntryCard.svelte';
	import HomeBanner from '#lib/components/home/HomeBanner.svelte';
	import HomeView from '#lib/components/home/HomeView.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';

	let { data } = $props();
	const site = $derived(data.site);
	// homepage rows may bring their own banner
	const ownBanner = $derived(!!data.home?.rows.some((r) => r.columns.some((c) => c.blocks.some((b) => b.type === 'banner' || b.type === 'campaignHeader'))));
	const withArt = $derived(!!site.cover);
</script>

<svelte:head>
	<title>{site.name}</title>
	{#if data.tagline}<meta name="description" content={data.tagline} />{/if}
</svelte:head>

<div class="front">
	{#if !ownBanner}
		{#if withArt && site.cover}
			<HomeBanner banner={site.banner} cover={site.cover} slug="" name={site.name} subtitle={data.tagline} author="" date={null} intro="" buttons={[]} showLogo titleSize="large" bleed={false} />
		{:else}
			<header class="plain">
				<h1>{site.name}</h1>
				{#if data.tagline}<p class="tagline">{data.tagline}</p>{/if}
			</header>
		{/if}
	{/if}
	{#if data.intro}<section class="panel intro" aria-label="Introduction"><p class="lore">{data.intro}</p></section>{/if}

	{#if data.home && site.cover}<HomeView home={data.home} cover={site.cover} slug="" />{/if}

	{#each data.groups as g (g.kind)}
		<section aria-labelledby="g-{g.kind}">
			<SectionHeading id="g-{g.kind}" title={g.label} count={g.total} />
			<ul class="cards">
				{#each g.cards as c (c.ref.id)}<li><EntryCard card={c} variant="standard" /></li>{/each}
			</ul>
			{#if g.total > g.cards.length}<p><a href="/k/{g.kind}">See all {g.total} {g.label.toLowerCase()}</a></p>{/if}
		</section>
	{/each}

	{#if !data.groups.length && !data.home}
		<div class="panel quiet">
			<p>{data.open ? 'Nothing has been published here yet.' : 'This campaign is for members only.'}</p>
			{#if !data.campaignHref}<p>If you are part of the campaign, log in to open it.</p>{/if}
		</div>
	{/if}
</div>

<style>
	.front {
		display: flex;
		flex-direction: column;
		gap: 2rem;
	}
	.plain h1 {
		font-size: calc(clamp(2rem, 5vw, 3.2rem) * var(--heading-scale, 1));
		overflow-wrap: anywhere;
	}
	.tagline {
		margin-top: 0.5rem;
		font-size: 1.15rem;
		color: var(--ink-2);
	}
	.intro,
	.quiet {
		padding: 1.25rem 1.5rem;
	}
	.intro p {
		white-space: pre-line;
		max-width: 68ch;
	}
	.quiet {
		color: var(--ink-2);
		display: grid;
		gap: 0.4rem;
	}
	.cards {
		list-style: none;
		margin: 0.9rem 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 1rem;
	}
	.cards li {
		display: grid;
		min-width: 0;
	}
</style>
