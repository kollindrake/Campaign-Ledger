<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import { KINDS } from '#lib/nav';
	import { timeAgo } from '#lib/time';
	let { data } = $props();
	const p = $derived(data.page);
</script>

<svelte:head><title>{p.ref.name} · {data.world.name}</title></svelte:head>

<nav class="breadcrumbs" aria-label="Breadcrumb">
	<a href="/worlds/{data.world.slug}">{data.world.name}</a>
	{#each p.crumbs as c (c.slug)}<span aria-hidden="true">›</span><a href="/worlds/{data.world.slug}/directories/{c.slug}">{c.name}</a>{/each}
	{#each p.parents as r (r.id)}<span aria-hidden="true">›</span><EntryLink ref={r} showGm={false} />{/each}
</nav>

<article>
	<header class="head">
		<p class="kicker">{KINDS[p.ref.kind].singular}{#if p.scope} · {p.scope} only{/if}</p>
		<h1>{p.ref.name}</h1>
		{#if p.summary}<p class="lore summary">{p.summary}</p>{/if}
		<div class="actions">
			{#if p.ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
			{#each p.tags as t (t)}<span class="chip">{t}</span>{/each}
			{#if p.openInCampaign}<a class="btn ghost" href={p.openInCampaign}><Icon name="dice" size={16} /> Open in campaign</a>{/if}
			{#if data.gm}<a class="btn ghost" href="/admin/worlds/{data.world.id}/pages/{p.ref.id}"><Icon name="settings" size={16} /> Page settings</a>{/if}
		</div>
	</header>

	<div class="layout">
		<div class="lore body"><RichText body={p.body} /></div>
		<aside>
			{#if p.properties.length}
				<section aria-labelledby="facts-h">
					<h2 id="facts-h">Details</h2>
					<dl>
						{#each p.properties as f (f.id)}
							<dt>{f.name}{#if f.gmOnly} <span class="chip gm">GM</span>{/if}</dt>
							<dd>{#if f.ref}<EntryLink ref={f.ref} />{:else if f.paragraph}<RichText body={f.paragraph} />{:else}{f.display}{/if}</dd>
						{/each}
					</dl>
				</section>
			{/if}
			{#if p.relations.length}
				<section aria-labelledby="rel-h">
					<h2 id="rel-h">Connections</h2>
					<ul class="plain">
						{#each p.relations as r (r.id)}
							<li><span class="label">{r.outgoing ? r.label : `${r.label} (from)`}</span> <EntryLink ref={r.other} />{#if r.gmOnly} <span class="chip gm">GM</span>{/if}{#if r.note}<br /><span class="note">{r.note}</span>{/if}</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if p.children.length}
				<section aria-labelledby="child-h">
					<h2 id="child-h">Pages below</h2>
					<ul class="plain">{#each p.children as c (c.ref.id)}<li><EntryLink ref={c.ref} /></li>{/each}</ul>
				</section>
			{/if}
			{#if p.mentions.length}
				<section aria-labelledby="men-h">
					<h2 id="men-h">Mentioned in</h2>
					<ul class="plain">{#each p.mentions as m (m.id)}<li><EntryLink ref={m} /></li>{/each}</ul>
				</section>
			{/if}
			<p class="note">Updated {timeAgo(p.updatedAt)}</p>
		</aside>
	</div>
</article>

<style>
	.breadcrumbs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.9rem;
		color: var(--ink-3);
	}
	.head {
		margin: 0.8rem 0 1.5rem;
	}
	h1 {
		margin: 0.2rem 0;
		font-size: clamp(1.8rem, 4vw, 2.6rem);
	}
	.summary {
		color: var(--ink-2);
		font-size: 1.1rem;
		max-width: var(--measure);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(14rem, 20rem);
		gap: 2rem;
	}
	@media (max-width: 52rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.body {
		max-width: var(--measure);
	}
	aside section + section {
		margin-top: 1.3rem;
	}
	aside h2 {
		font-size: 1.05rem;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.3rem 0.8rem;
		margin: 0;
	}
	dt {
		font-weight: 700;
		color: var(--ink-2);
	}
	dd {
		margin: 0;
	}
	.plain {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.label {
		color: var(--ink-3);
	}
	.note {
		color: var(--ink-3);
		font-size: 0.85rem;
		margin-top: 1.3rem;
	}
	.note {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
</style>
