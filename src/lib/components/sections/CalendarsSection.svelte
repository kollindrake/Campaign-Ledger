<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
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
	interface Item {
		key: string;
		title: string;
		type: 'reminder' | 'event';
		start: number;
		gmOnly: boolean;
		color: string | null;
		ref: EntryRef | 'removed' | null;
	}
	interface Widget {
		month: { title: string; weekdays: string[]; weeks: ({ day: number; today: boolean; marked: boolean } | null)[][] };
		today: { label: string; season: string | null };
		todayItems: Item[];
		nextItems: (Item & { when: string })[];
		synced: boolean;
		autoAdvance: boolean;
	}
	interface Cal {
		ref: EntryRef;
		era: string;
		today: { label: string; weekday: string };
		previous: Row[];
		upcoming: Row[];
		widget?: Widget | null;
	}

	let { id, title, calendars, gm = false, base = '' }: { id: string; title: string; calendars: Cal[]; gm?: boolean; base?: string } = $props();
	const itemLink = (i: Item) => (i.type === 'event' && i.ref && i.ref !== 'removed' ? i.ref : null);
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
							<span class="weekday">{cal.today.weekday}{cal.widget?.today.season ? ` · ${cal.widget.today.season}` : ''}</span>
						</p>
						{#if gm && cal.widget && base}
							<form method="POST" action="{base}/e/{entryKey(cal.ref)}?/calAdvance" class="advance" use:enhance={() => async ({ update }) => update({ reset: false })}>
								<span class="kicker">{cal.widget.synced ? 'Advance the campaign day' : 'Advance this calendar'}</span>
								<button class="btn small" name="days" value="-1" aria-label="Back one day">−1</button>
								<button class="btn small" name="days" value="1" aria-label="Forward one day">+1 day</button>
								<button class="btn small" name="days" value="7" aria-label="Forward seven days">+7</button>
								{#if cal.widget.autoAdvance}<span class="auto">advances daily</span>{/if}
							</form>
						{/if}
					</header>
					{#if cal.widget}
						{@const w = cal.widget}
						<div class="widget">
							<table class="mini" aria-label="{w.month.title}">
								<caption>{w.month.title}</caption>
								<thead><tr>{#each w.month.weekdays as wd}<th scope="col">{wd}</th>{/each}</tr></thead>
								<tbody>
									{#each w.month.weeks as week}
										<tr>
											{#each week as c}
												<td class:today={c?.today} class:marked={c?.marked}>{#if c}<span>{c.day}</span>{#if c.today}<span class="visually-hidden"> (today)</span>{/if}{/if}</td>
											{/each}
										</tr>
									{/each}
								</tbody>
							</table>
							<div class="soon">
								<h4 class="kicker">Today</h4>
								{#if w.todayItems.length}
									<ul>
										{#each w.todayItems as i (i.key)}
											{@const link = itemLink(i)}
											<li><span class="ev">{#if link}<EntryLink ref={link} />{:else}{i.title}{/if}{#if i.gmOnly} <span class="chip gm">GM</span>{/if}</span></li>
										{/each}
									</ul>
								{:else}
									<p class="empty">Nothing today.</p>
								{/if}
								<h4 class="kicker">Reminders, next 30 days</h4>
								{#if w.nextItems.length}
									<ul>
										{#each w.nextItems as i (i.key)}
											{@const link = itemLink(i)}
											<li>
												<span class="ev">{#if link}<EntryLink ref={link} />{:else}{i.title}{/if}{#if i.gmOnly} <span class="chip gm">GM</span>{/if}</span>
												<span class="when">{i.when}</span>
											</li>
										{/each}
									</ul>
								{:else}
									<p class="empty">No reminders coming up.</p>
								{/if}
							</div>
						</div>
					{/if}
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
	.advance {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		margin-top: 0.6rem;
	}
	.advance .kicker {
		width: 100%;
	}
	.auto {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.widget {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.9rem;
		margin-top: 0.75rem;
		padding-bottom: 0.75rem;
		border-bottom: 1px dashed var(--rule-strong);
	}
	@container (min-width: 30rem) {
		.widget {
			grid-template-columns: minmax(12rem, 15rem) minmax(0, 1fr);
		}
	}
	.mini {
		border-collapse: collapse;
		width: 100%;
		font-size: 0.8rem;
		text-align: center;
		table-layout: fixed;
	}
	.mini caption {
		font-weight: 700;
		text-align: left;
		padding-bottom: 0.25rem;
	}
	.mini th {
		color: var(--ink-3);
		font-weight: 700;
		font-size: 0.7rem;
		padding: 0.1rem 0;
		overflow: hidden;
	}
	.mini td {
		padding: 0.15rem 0;
		position: relative;
	}
	.mini td.marked span:first-child {
		text-decoration: underline;
		text-decoration-color: var(--accent);
		text-decoration-thickness: 2px;
		text-underline-offset: 3px;
		font-weight: 700;
	}
	.mini td.today span:first-child {
		display: inline-block;
		min-width: 1.6em;
		border-radius: 999px;
		background: var(--accent);
		color: var(--paper);
		font-weight: 700;
	}
	.soon .kicker {
		margin: 0 0 0.2rem;
	}
	.soon ul + .kicker,
	.soon .empty + .kicker {
		margin-top: 0.6rem;
	}
	.soon .empty {
		margin: 0;
		font-size: 0.875rem;
	}
</style>
