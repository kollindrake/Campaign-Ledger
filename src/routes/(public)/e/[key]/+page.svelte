<script lang="ts">
	import Art from '#lib/components/Art.svelte';
	import EntryBanner from '#lib/components/figure/EntryBanner.svelte';
	import EntryFigure from '#lib/components/figure/EntryFigure.svelte';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import PinnedProperties from '#lib/components/properties/PinnedProperties.svelte';
	import PropertiesPanel from '#lib/components/properties/PropertiesPanel.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import TimelineView from '#lib/components/timeline/TimelineView.svelte';
	import { KINDS } from '#lib/nav';

	// A published entry, for anyone. Read-only: the member's page (/c/…/e/…) has the tools.
	let { data } = $props();
	const e = $derived(data.entry);
	const kind = $derived(KINDS[e.ref.kind]);
	const fig = $derived(e.ref.picture && e.figure && e.figure.layout !== 'hidden' ? e.figure : null);
	const scene = $derived(!e.ref.picture && e.ref.image?.type === 'scene' ? e.ref.image : null);
	const headArt = $derived(e.ref.image && !e.ref.picture && !(scene && e.banner.show) ? e.ref.image : null);
	const beside = $derived(fig?.layout === 'left' || fig?.layout === 'right');
	const hasSide = $derived(beside || e.facts.length > 0 || e.eventDates.length > 0 || data.properties.pinned.length > 0 || e.people.length > 0 || e.related.length > 0);
</script>

<svelte:head>
	<title>{e.ref.name} · {data.site.name}</title>
	{#if e.summary}<meta name="description" content={e.summary} />{/if}
</svelte:head>

{#if e.banner.show}<EntryBanner banner={e.banner} name={e.ref.name} slug="" art={scene} campaignBanner={data.site.banner} cover={data.site.cover} />{/if}

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/">{data.site.name}</a> <span aria-hidden="true">/</span> <a href="/k/{e.ref.kind}">{kind.label}</a>
</nav>

<article>
	<header>
		{#if headArt}<Art art={headArt} class="public-hero" />{/if}
		<div>
			<p class="kicker">{kind.singular}</p>
			<h1>{e.ref.name}</h1>
			{#if e.summary}<p class="summary">{e.summary}</p>{/if}
		</div>
	</header>
	{#if fig && !beside && e.ref.picture}<EntryFigure slug="" file={e.ref.picture} figure={fig} name={e.ref.name} eager />{/if}

	<div class="cols" class:has-side={hasSide}>
		<div class="main">
			<div class="lore body"><RichText body={e.body} /></div>
			{#if data.properties.count}<PropertiesPanel props={data.properties} />{/if}
		</div>
		{#if hasSide}
			<aside aria-label="About {e.ref.name}">
				{#if fig && beside && e.ref.picture}<EntryFigure slug="" file={e.ref.picture} figure={fig} name={e.ref.name} eager />{/if}
				{#if e.facts.length || e.eventDates.length}
					<dl class="panel">
						{#each e.facts as f}
							<div><dt>{f.label}</dt><dd>{#if f.ref}<EntryLink ref={f.ref} />{:else}{f.value}{/if}</dd></div>
						{/each}
						{#each e.eventDates as d}
							<div><dt><EntryLink ref={d.calendar} /></dt><dd>{d.date} · {d.weekday}</dd></div>
						{/each}
					</dl>
				{/if}
				{#if data.properties.pinned.length}<PinnedProperties pinned={data.properties.pinned} editable={false} gm={false} />{/if}
				{#if e.people.length}
					<section aria-labelledby="people-h">
						<SectionHeading id="people-h" level={3} title={e.ref.kind === 'faction' ? 'Members' : 'People here'} count={e.people.length} />
						<ul>{#each e.people as p (p.id)}<li><EntryLink ref={p} thumb /></li>{/each}</ul>
					</section>
				{/if}
				{#if e.related.length}
					<section aria-labelledby="rel-h">
						<SectionHeading id="rel-h" level={3} title="Mentioned in" count={e.related.length} />
						<ul>{#each e.related as r (r.id)}<li><EntryLink ref={r} thumb /></li>{/each}</ul>
					</section>
				{/if}
			</aside>
		{/if}
	</div>
	{#if data.timeline}<TimelineView tl={data.timeline} editing={null} error={null} />{/if}
</article>

<style>
	.crumbs {
		font-size: 0.9rem;
		color: var(--ink-3);
		margin-bottom: 1rem;
	}
	article {
		display: grid;
		gap: 1.5rem;
		min-width: 0;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: 1.25rem;
		align-items: center;
	}
	header > div {
		flex: 1 1 18rem;
		min-width: 0;
	}
	header :global(.public-hero) {
		flex: none;
		width: 9rem;
		aspect-ratio: 1;
		border-radius: var(--radius);
	}
	h1 {
		font-size: calc(clamp(1.9rem, 4vw, 2.8rem) * var(--heading-scale, 1));
		overflow-wrap: anywhere;
	}
	.summary {
		margin-top: 0.5rem;
		font-size: 1.1rem;
		color: var(--ink-2);
		max-width: 60ch;
	}
	.cols {
		display: grid;
		gap: 2rem;
	}
	.main,
	aside {
		min-width: 0;
		display: grid;
		gap: 1.5rem;
		align-content: start;
	}
	.body {
		max-width: 68ch;
	}
	dl {
		margin: 0;
		padding: 0.4rem 1rem;
	}
	dl div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.55rem 0;
		border-bottom: 1px solid var(--rule);
	}
	dl div:last-child {
		border-bottom: 0;
	}
	dt {
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		text-align: right;
		overflow-wrap: anywhere;
	}
	aside ul {
		list-style: none;
		margin: 0.6rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	@media (min-width: 900px) {
		.cols.has-side {
			grid-template-columns: minmax(0, 1fr) 19rem;
		}
	}
</style>
