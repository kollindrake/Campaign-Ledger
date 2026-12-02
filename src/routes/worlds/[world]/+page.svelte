<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { timeAgo } from '#lib/time';
	let { data } = $props();
	const h = $derived(data.home);
</script>

<svelte:head><title>{data.world.name} · Campaign Ledger</title></svelte:head>

<header class="hero">
	<p class="kicker">World</p>
	<h1>{data.world.name}</h1>
	{#if data.world.summary}<p class="lore">{data.world.summary}</p>{/if}
</header>

<div class="grid">
	<section aria-labelledby="dirs-h">
		<h2 id="dirs-h">Knowledge base</h2>
		{#if h.tree.length}
			<ul class="dirs">
				{#each h.tree as d (d.id)}
					<li class="panel" style:--dir-color={d.color}>
						<a class="dir" href="/worlds/{data.world.slug}/directories/{d.slug}">
							<Icon name={d.icon} size={22} />
							<span class="name">{d.name}</span>
							<span class="count">{d.total}</span>
						</a>
						{#if d.description}<p class="desc">{d.description}</p>{/if}
						{#if d.gmOnly}<span class="chip gm">GM only</span>{/if}
						{#if d.children.length}
							<p class="subs">{#each d.children as c, i (c.id)}{#if i}, {/if}<a href="/worlds/{data.world.slug}/directories/{c.slug}">{c.name}</a>{/each}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No directories yet.</p>
		{/if}
		{#if h.loose.length}
			<h3>Not in a directory</h3>
			<ul class="plain">{#each h.loose as p (p.id)}<li><a href="/worlds/{data.world.slug}/pages/{p.slug}">{p.name}</a>{#if p.gmOnly} <span class="chip gm">GM only</span>{/if}</li>{/each}</ul>
		{/if}
	</section>

	<aside>
		<section aria-labelledby="camp-h">
			<h2 id="camp-h">Campaigns</h2>
			{#if h.campaigns.length}
				<ul class="plain">
					{#each h.campaigns as c (c.slug)}
						<li>{#if c.member}<a href="/c/{c.slug}">{c.name}</a>{:else}{c.name}{/if}{#if c.tagline}<br /><small>{c.tagline}</small>{/if}</li>
					{/each}
				</ul>
			{:else}<p class="empty">No campaigns in this world yet.</p>{/if}
		</section>
		<section aria-labelledby="recent-h">
			<h2 id="recent-h">Recently updated</h2>
			<ul class="plain">
				{#each h.recent as r (r.ref.id)}<li><EntryLink ref={r.ref} /> <small>{timeAgo(r.updatedAt)}</small></li>{/each}
			</ul>
			<p class="note">{h.pageCount} pages you can read.</p>
		</section>
	</aside>
</div>

<style>
	.hero {
		margin-bottom: 1.5rem;
	}
	.hero h1 {
		margin: 0.2rem 0;
		font-size: clamp(2rem, 5vw, 3rem);
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(14rem, 20rem);
		gap: 2rem;
	}
	@media (max-width: 52rem) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.dirs {
		list-style: none;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
		gap: 0.8rem;
	}
	.dirs li {
		padding: 0.8rem 1rem;
		border-left: 4px solid var(--dir-color, var(--accent-rule));
	}
	.dir {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--ink);
		text-decoration: none;
		font-weight: 700;
		font-size: 1.1rem;
	}
	.dir .name {
		flex: 1;
	}
	.dir:hover .name {
		text-decoration: underline;
	}
	.count {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.desc,
	.subs {
		margin: 0.4rem 0 0;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.plain {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	small,
	.note {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	aside section + section {
		margin-top: 1.5rem;
	}
</style>
