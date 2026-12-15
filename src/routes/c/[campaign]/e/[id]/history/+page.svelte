<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import Icon from '#lib/components/Icon.svelte';

	let { data } = $props();
	const base = $derived(`/c/${data.campaign.slug}/e/${entryKey(data.entry)}`);
	let showDiff = $state(true);
</script>

<svelte:head><title>History · {data.entry.name}</title></svelte:head>

<div class="page">
	<header>
		<p class="kicker"><a href={base}>{data.entry.name}</a></p>
		<h1>History</h1>
		<p class="lede">Each save of the name, summary or text is kept (several saves by one person within ten minutes count as one; the newest 30 are kept). Restoring an older version keeps the current text here too.</p>
	</header>

	{#if !data.versions.length}
		<p class="panel empty">No history yet. Versions are kept from the next save on.</p>
	{:else}
		<div class="layout">
			<nav class="versions" aria-label="Versions">
				<ol>
					{#each data.versions as v (v.id)}
						<li>
							<a href="?v={v.number}" aria-current={data.selected?.number === v.number ? 'page' : undefined}>
								<span class="num">Version {v.number}</span>
								<span class="meta"><time datetime={v.at} title={new Date(v.at).toLocaleString()}>{v.when}</time> · <UserAvatar user={v.avatar} size={18} decorative /> {v.by}</span>
								{#if v.current}<span class="chip accent">Current</span>{/if}
								{#if v.restoredFrom}<span class="meta">Restored from version {v.restoredFrom}</span>{/if}
							</a>
						</li>
					{/each}
				</ol>
			</nav>

			{#if data.selected}
				{@const s = data.selected}
				<section class="panel version" aria-labelledby="ver-h">
					<div class="version-head">
						<h2 id="ver-h">Version {s.number}</h2>
						{#if !s.isCurrent}
							<form method="POST" action="?/restore">
								<input type="hidden" name="revision" value={s.id} />
								<button class="btn primary"><Icon name="refresh-cw" size="sm" /> Restore this version</button>
							</form>
						{/if}
					</div>
					{#if s.isCurrent}
						<p class="hint">This is the page as it reads now.</p>
					{:else}
						<div class="tabs" role="group" aria-label="Show">
							<button type="button" class="chip" aria-pressed={showDiff} onclick={() => (showDiff = true)}>Changes since</button>
							<button type="button" class="chip" aria-pressed={!showDiff} onclick={() => (showDiff = false)}>As it read</button>
						</div>
					{/if}
					{#if showDiff && !s.isCurrent}
						<p class="hint"><span class="key del">Removed</span> lines are in this version only; <span class="key add">added</span> lines were written since.</p>
						<pre class="diff">{#each s.diff as l, i (i)}<span class="l {l.op}"><span class="mark" aria-hidden="true">{l.op === 'add' ? '+' : l.op === 'del' ? '−' : ' '}</span><span class="visually-hidden">{l.op === 'add' ? 'Added: ' : l.op === 'del' ? 'Removed: ' : ''}</span>{l.text || ' '}</span>{/each}</pre>
					{:else}
						<h3 class="vname">{s.name}</h3>
						{#if s.summary}<p class="summary">{s.summary}</p>{/if}
						<RichText body={s.body} />
					{/if}
				</section>
			{/if}
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 64rem;
		margin: 0 auto;
		padding: 1.5rem clamp(1rem, 3vw, 2rem) 3rem;
	}
	h1 {
		margin: 0.2rem 0 0.4rem;
	}
	.lede {
		color: var(--ink-2);
		margin: 0 0 1.2rem;
		max-width: 46rem;
	}
	.layout {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		gap: 1.2rem;
		align-items: start;
	}
	@media (max-width: 48rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.versions ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.versions a {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.5rem;
		align-items: center;
		padding: 0.5rem 0.7rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule);
		color: var(--ink);
		text-decoration: none;
		background: var(--surface);
	}
	.versions a[aria-current='page'] {
		border-color: var(--accent);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.num {
		font-weight: 700;
	}
	.meta {
		width: 100%;
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.version {
		padding: 1rem 1.2rem;
		min-width: 0;
	}
	.version-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		justify-content: space-between;
		align-items: center;
	}
	.version-head h2 {
		margin: 0;
		font-size: 1.2rem;
	}
	.tabs {
		display: flex;
		gap: 0.4rem;
		margin: 0.8rem 0 0.4rem;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.875rem;
	}
	.diff {
		margin: 0;
		padding: 0.6rem 0;
		background: var(--paper);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		overflow-x: auto;
		font-size: 0.85rem;
		line-height: 1.5;
		white-space: pre-wrap;
		word-break: break-word;
	}
	.l {
		display: block;
		padding: 0 0.8rem 0 0.4rem;
	}
	.mark {
		display: inline-block;
		width: 1.2rem;
		color: var(--ink-3);
	}
	.l.add,
	.key.add {
		background: color-mix(in srgb, var(--tone-ally, #2e7d4f) 16%, transparent);
	}
	.l.del,
	.key.del {
		background: color-mix(in srgb, var(--hidden) 14%, transparent);
	}
	.l.del {
		text-decoration: line-through;
		text-decoration-color: color-mix(in srgb, var(--hidden) 50%, transparent);
	}
	.key {
		padding: 0 0.25rem;
		border-radius: 3px;
	}
	.vname {
		margin: 1rem 0 0.2rem;
	}
	.summary {
		color: var(--ink-2);
		font-style: italic;
	}
	.empty {
		padding: 1rem 1.2rem;
	}
</style>
