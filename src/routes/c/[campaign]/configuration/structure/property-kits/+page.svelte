<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { timeAgo } from '#lib/time';
	import { page } from '$app/state';

	let { data } = $props();
	const deleted = $derived(page.url.searchParams.get('deleted'));
</script>

<svelte:head><title>Property Kits · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">Configuration</p>
	<div class="head">
		<h1>Property Kits</h1>
		{#if data.isGm}<a class="btn primary" href="/c/{data.campaign.slug}/configuration/structure/property-kits/new"><Icon name="plus" size={18} /> New kit</a>{/if}
	</div>
	<p class="lede">
		A kit is a reusable set of properties, like the stat block every player character shares. Applying a kit copies its properties onto an entry;
		after that each entry keeps its own values, and you can re-apply the kit whenever it changes.
	</p>
	{#if deleted}<p class="notice" role="status">Kit deleted. Properties it already added stay on their entries.</p>{/if}

	{#if data.kits.length}
		<ul class="kits">
			{#each data.kits as k (k.id)}
				<li class="panel">
					<div class="top">
						<h2>{#if data.isGm}<a href="/c/{data.campaign.slug}/configuration/structure/property-kits/{k.id}">{k.name}</a>{:else}{k.name}{/if}</h2>
						{#if k.gmOnly}<span class="chip gm">GM only</span>{/if}
					</div>
					{#if k.description}<p class="desc">{k.description}</p>{/if}
					<p class="props">
						{#each k.properties.slice(0, 8) as p}<span class="prop" class:gm={p.gmOnly}><span aria-hidden="true">{p.glyph}</span> {p.name}</span>{/each}
						{#if k.properties.length > 8}<span class="more">+{k.properties.length - 8} more</span>{/if}
					</p>
					<p class="meta">
						{k.kinds.length ? `For ${k.kinds.join(', ').toLowerCase()}` : 'For any kind of entry'} · used by {k.usedBy}
						{k.usedBy === 1 ? 'entry' : 'entries'} · updated {timeAgo(k.updatedAt)}
					</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No property kits yet.{data.isGm ? ' Create one to give a set of entries the same fields.' : ''}</p>
	{/if}
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
		justify-content: space-between;
	}
	.lede {
		max-width: 46rem;
		color: var(--ink-2);
		margin: 0.5rem 0 1.25rem;
	}
	.notice {
		font-weight: 700;
		color: var(--accent);
	}
	.kits {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
		gap: 1rem;
	}
	.kits li {
		padding: 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.top {
		display: flex;
		gap: 0.6rem;
		align-items: baseline;
		justify-content: space-between;
	}
	h2 {
		font-size: 1.25rem;
		margin: 0;
	}
	.desc {
		margin: 0;
		color: var(--ink-2);
	}
	.props {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin: 0;
	}
	.prop {
		font-size: 0.8rem;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		border: 1px solid var(--rule);
	}
	.prop.gm {
		border-style: dashed;
	}
	.more,
	.meta {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.meta {
		margin: auto 0 0;
	}
</style>
