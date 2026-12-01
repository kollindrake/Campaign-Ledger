<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import CalendarsSection from '#lib/components/sections/CalendarsSection.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
	const info = $derived(KINDS[data.kind]);
</script>

<svelte:head><title>{info.label} · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name}</p>
	<h1>{info.label}</h1>

	{#if data.kind === 'calendar' && data.calendars.length}
		<CalendarsSection id="cal" title="Today in each calendar" calendars={data.calendars} />
	{/if}

	{#if data.rows.length}
		<ul class="rows">
			{#each data.rows as r (r.ref.id)}
				<li>
					<EntryLink ref={r.ref} thumb thumbSize="md" class="t" />
					<p class="sum">
						{#if r.title}<strong>{r.title}.</strong>{/if}
						{r.summary}
						{#if r.player}<span class="player"><span class="label">Player</span> {r.player}</span>{/if}
					</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">Nothing here yet.</p>
	{/if}
</div>

<style>
	.page {
		max-width: 52rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
		margin-bottom: 0.5rem;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 2px solid var(--accent-rule);
	}
	li {
		padding: 0.6rem 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	li :global(.t) {
		font-weight: 700;
	}
	.sum {
		margin: 0.15rem 0 0 3.1rem;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.player {
		display: inline-block;
		margin-left: 0.4rem;
		font-weight: 700;
		color: var(--ink);
	}
	.label {
		font-size: 0.72rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
</style>
