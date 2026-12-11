<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import CalendarsSection from '#lib/components/sections/CalendarsSection.svelte';
	import { KINDS } from '#lib/nav';

	let { data } = $props();
	const info = $derived(KINDS[data.kind]);
</script>

<svelte:head><title>{info.label} · {data.campaign.name}</title></svelte:head>

<div class="page">
	<header class="page-head">
		<p class="kicker">{data.campaign.name} <span aria-hidden="true">/</span> Collection</p>
		<div class="heading-row">
			<div class="heading-title">
				<h1>{info.label}</h1>
				{#if data.rows.length}
					<span class="chip">{data.rows.length}</span>
				{/if}
			</div>
			{#if data.role === 'gm' && data.rows.length}
				<a class="btn primary" href="/c/{data.campaign.slug}/e/new?kind={data.kind}&from=/c/{data.campaign.slug}/k/{data.kind}">
					New {info.singular.toLowerCase()}
				</a>
			{/if}
		</div>
	</header>

	{#if data.kind === 'calendar' && data.calendars.length}
		<div class="calendar-block">
			<CalendarsSection id="cal" title="Today in each calendar" calendars={data.calendars} />
		</div>
	{/if}

	{#if data.rows.length}
		<section class="list-card panel" aria-label={info.label}>
			<ul class="rows">
				{#each data.rows as r (r.ref.id)}
					<li>
						<div class="entry-head">
							<EntryLink ref={r.ref} thumb thumbSize="md" class="t" />
						</div>
						{#if r.title || r.summary || r.player}
							<p class="sum">
								{#if r.title}<strong>{r.title}.</strong> {/if}
								{r.summary}
								{#if r.player}<span class="player"><span class="label">Player</span> {r.player}</span>{/if}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<div class="empty-card panel">
			<p class="empty">No {info.label.toLowerCase()} are visible to you in this campaign yet.</p>
			<div class="empty-actions">
				{#if data.role === 'gm'}
					<a class="btn primary" href="/c/{data.campaign.slug}/e/new?kind={data.kind}&from=/c/{data.campaign.slug}/k/{data.kind}">
						Create first {info.singular.toLowerCase()}
					</a>
				{/if}
				<a class="btn" href="/c/{data.campaign.slug}">Back to dashboard</a>
			</div>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 56rem;
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
	}
	.page-head {
		padding: 0.25rem 0 0.25rem;
	}
	.kicker span {
		color: var(--accent);
		padding: 0 0.2rem;
	}
	.heading-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.3rem;
	}
	.heading-title {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	.empty-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	h1 {
		font-size: clamp(1.9rem, 3.6vw, 2.6rem);
		overflow-wrap: anywhere;
	}
	.calendar-block {
		padding-bottom: 0.25rem;
	}
	.list-card {
		overflow: hidden;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		padding: 0.85rem clamp(0.9rem, 2vw, 1.25rem);
		border-bottom: 1px solid var(--rule);
		transition: background-color 140ms ease;
	}
	li:last-child {
		border-bottom: 0;
	}
	li:hover {
		background: var(--accent-soft);
	}
	.entry-head {
		min-width: 0;
	}
	li :global(.t) {
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.sum {
		margin: 0.25rem 0 0 3.1rem;
		font-size: 0.925rem;
		color: var(--ink-2);
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.player {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
		margin-left: 0.5rem;
		font-weight: 700;
		color: var(--ink);
	}
	.label {
		font-size: 0.72rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.empty-card {
		padding: 1.25rem 1.4rem;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
	}
	.empty-card .empty {
		padding: 0;
	}
	@media (max-width: 520px) {
		.sum {
			margin-left: 0;
			margin-top: 0.4rem;
		}
		.player {
			display: flex;
			margin-left: 0;
			margin-top: 0.25rem;
		}
	}
</style>
