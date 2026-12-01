<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import type { EntryRef } from '#lib/types';

	interface Row {
		ref: EntryRef;
		date: string;
		weekday: string;
		relative: string;
		shared: boolean;
	}
	interface Cal {
		ref: EntryRef;
		era: string;
		today: { label: string; weekday: string };
		previous: Row[];
		upcoming: Row[];
	}

	let { id, title, calendars }: { id: string; title: string; calendars: Cal[] } = $props();
	const hasShared = $derived(calendars.some((c) => [...c.previous, ...c.upcoming].some((r) => r.shared)));
</script>

<!-- Both calendars live in one section so they always stay consecutive when stacked. -->
<section class="calendars" aria-labelledby="{id}-h">
	<SectionHeading id="{id}-h" {title} />
	{#if hasShared}
		<p class="legend"><span class="mark" aria-hidden="true">◆</span> Shared event: both calendars record it, so you can line the dates up.</p>
	{/if}
	{#if calendars.length}
		<div class="pair">
			{#each calendars as cal, ci (cal.ref.id)}
				<article class="cal ledger-card" aria-labelledby="{id}-cal-{ci}">
					<header>
						<h3 id="{id}-cal-{ci}"><EntryLink ref={cal.ref} /></h3>
						<p class="today">
							<span class="kicker">Today</span>
							<span class="date">{cal.today.label}</span>
							<span class="weekday">{cal.today.weekday}</span>
						</p>
					</header>
					<div class="lists">
						{#each [{ label: 'Before today', rows: cal.previous }, { label: 'Coming up', rows: cal.upcoming }] as list}
							<div class="list">
								<h4 class="kicker">{list.label}</h4>
								{#if list.rows.length}
									<ul>
										{#each list.rows as r (r.ref.id)}
											<li class:shared={r.shared}>
												<span class="ev">
													{#if r.shared}<span class="mark" aria-hidden="true">◆</span><span class="visually-hidden">Shared event:</span>{/if}
													<EntryLink ref={r.ref} />
												</span>
												<span class="when">{r.date} · {r.weekday} · {r.relative}</span>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="empty">Nothing recorded.</p>
								{/if}
							</div>
						{/each}
					</div>
				</article>
			{/each}
		</div>
	{:else}
		<p class="empty">No calendars yet.</p>
	{/if}
</section>

<style>
	.calendars {
		container-type: inline-size;
	}
	.legend {
		font-size: 0.875rem;
		color: var(--ink-3);
		margin: 0.5rem 0 0.25rem;
	}
	.mark {
		color: var(--accent);
		margin-right: 0.3rem;
	}
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.25rem 2.5rem;
		margin-top: 0.75rem;
	}
	@container (min-width: 46rem) {
		.pair {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.cal + .cal {
			border-left: var(--border-w, 1px) solid var(--rule);
			padding-left: 2.5rem;
		}
	}
	.cal header {
		padding-bottom: 0.75rem;
		border-bottom: 1px dashed var(--rule-strong);
	}
	h3 {
		font-size: 1.15rem;
	}
	h3 :global(a) {
		color: var(--ink);
	}
	.today {
		display: flex;
		flex-direction: column;
		margin-top: 0.4rem;
	}
	.date {
		font-family: var(--font-display);
		font-size: clamp(1.4rem, 2.6vw, 1.85rem);
		font-weight: 600;
		color: var(--accent);
		line-height: 1.2;
	}
	.weekday {
		color: var(--ink-2);
		font-weight: 700;
	}
	.lists {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.9rem;
		margin-top: 0.75rem;
	}
	h4 {
		margin: 0 0 0.25rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		flex-direction: column;
		padding: 0.35rem 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	li.shared {
		background: var(--accent-soft);
		margin: 0 -0.5rem;
		padding: 0.35rem 0.5rem;
		border-radius: var(--radius-sm);
		border-bottom-color: transparent;
	}
	.ev {
		font-weight: 700;
	}
	.when {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
</style>
