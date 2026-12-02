<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
	const f = $derived(data.filters);
</script>

<svelte:head><title>{data.q ? `${data.q} · ` : ''}Search · {data.world.name}</title></svelte:head>

<h1>Search {data.world.name}</h1>
<form method="GET" class="ledger-form search" role="search">
	<div class="field grow">
		<label for="ws-q">Words to find</label>
		<input id="ws-q" name="q" type="search" value={data.q} placeholder="Names, text, fields…" autocomplete="off" />
	</div>
	<div class="field">
		<label for="ws-kind">Kind</label>
		<select id="ws-kind" name="kind">
			<option value="">Any</option>
			{#each data.kinds as k (k.value)}<option value={k.value} selected={k.value === f.kind}>{k.label}</option>{/each}
		</select>
	</div>
	{#if data.directories.length}
		<div class="field">
			<label for="ws-dir">In directory</label>
			<select id="ws-dir" name="dir">
				<option value="">Anywhere</option>
				{#each data.directories as d (d.id)}<option value={d.id} selected={d.id === f.directoryId}>{d.label}</option>{/each}
			</select>
		</div>
	{/if}
	{#if data.campaigns.length}
		<div class="field">
			<label for="ws-scope">Shared with</label>
			<select id="ws-scope" name="scope">
				<option value="">Anyone</option>
				<option value="world" selected={f.scope === 'world'}>The whole world</option>
				{#each data.campaigns as c (c.id)}<option value={c.id} selected={c.id === f.scope}>{c.name} only</option>{/each}
			</select>
		</div>
	{/if}
	<div class="actions"><button class="btn primary"><Icon name="search" size={16} /> Search</button></div>
</form>

{#if data.q}
	<p class="count" role="status">{data.total === 0 ? 'Nothing matches every word.' : data.total === 1 ? '1 page' : `${data.total} pages`}{data.total > data.hits.length ? `, showing the best ${data.hits.length}` : ''}</p>
	<ol class="hits">
		{#each data.hits as h (h.ref.id)}
			<li>
				<p class="title"><EntryLink ref={h.ref} thumb /><span class="kind">{KINDS[h.ref.kind].singular}{h.directory ? ` · ${h.directory}` : ''}{h.campaign ? ` · ${h.campaign} only` : ''}</span></p>
				{#if h.snippet}<p class="snippet">{h.snippet}</p>{:else if h.summary}<p class="snippet">{h.summary}</p>{/if}
			</li>
		{/each}
	</ol>
{/if}

<style>
	h1 {
		margin: 0 0 1rem;
	}
	.search {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: end;
	}
	.search .grow {
		flex: 1 1 16rem;
	}
	.search .field:not(.grow) {
		flex: 0 1 12rem;
	}
	@media (max-width: 40rem) {
		.search .field:not(.grow) {
			flex: 1 1 100%;
		}
	}
	.count {
		margin: 1.2rem 0 0.4rem;
		color: var(--ink-2);
		font-weight: 700;
	}
	.hits {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.hits li {
		padding: 0.8rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.title {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.6rem;
		align-items: center;
		font-weight: 700;
	}
	.kind {
		font-weight: 400;
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.snippet {
		margin: 0.3rem 0 0;
		color: var(--ink-2);
		max-width: 48rem;
	}
</style>
