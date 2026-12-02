<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import WorldShell from '#lib/components/world/WorldShell.svelte';
	let { data } = $props();
	const ROLE = { owner: 'Owner', gm: 'Game master', member: 'Member' } as const;
</script>

<WorldShell title="Worlds" viewer={data.viewer} viewers={data.viewers}>
	<div class="head">
		<h1>Worlds</h1>
		<a class="btn" href="/admin"><Icon name="plus" size={16} /> New world</a>
	</div>
	<p class="lead">A world holds the setting: its pages, directories, timelines and calendars. Campaigns inside a world share that lore and keep their own sessions and player characters.</p>
	{#if data.worlds.length}
		<ul class="worlds">
			{#each data.worlds as w (w.id)}
				<li class="panel">
					<h2><a href="/worlds/{w.slug}">{w.name}</a></h2>
					{#if w.summary}<p class="lore">{w.summary}</p>{/if}
					<p class="meta"><span class="chip">{ROLE[w.role]}</span>
						{#if w.campaigns.length}
							Campaigns:
							{#each w.campaigns as c, i (c.slug)}{#if i}, {/if}{#if c.member}<a href="/c/{c.slug}">{c.name}</a>{:else}{c.name}{/if}{/each}
						{:else}No campaigns yet{/if}
					</p>
					{#if w.canAdmin}<a class="manage" href="/admin/worlds/{w.id}">Manage {w.name}</a>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">You are not a member of any world yet.</p>
	{/if}
</WorldShell>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}
	.lead {
		max-width: 60ch;
		color: var(--ink-2);
		margin: 0.5rem 0 1.5rem;
	}
	.worlds {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
		gap: 1rem;
	}
	.worlds li {
		padding: 1rem 1.2rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	h2 {
		margin: 0;
		font-size: 1.35rem;
	}
	h2 a {
		color: inherit;
	}
	.meta {
		color: var(--ink-3);
		font-size: 0.9rem;
		margin: 0;
	}
	.manage {
		font-size: 0.9rem;
		margin-top: auto;
	}
</style>
