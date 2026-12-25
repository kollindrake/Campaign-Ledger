<script lang="ts">
	import { linkBase } from '#lib/site-links';
	import { entryKey } from '#lib/entry-url';
	import { page } from '$app/state';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { monthGrid, monthOf, stepMonth } from '#lib/home/calendar-grid';
	import type { CalendarWidgetView } from '#lib/home/view';

	let { cal, showMonth = true, id }: { cal: CalendarWidgetView; showMonth?: boolean; id: string } = $props();

	const initial = () => monthOf(cal.calendar, cal.today);
	let cursor = $state(initial());
	const grid = $derived(monthGrid(cal.calendar, cursor.year, cursor.monthIndex));
	const byDay = $derived.by(() => {
		const m = new Map<number, typeof cal.events>();
		for (const e of cal.events) m.set(e.day, [...(m.get(e.day) ?? []), e]);
		return m;
	});
	const isThisMonth = $derived(JSON.stringify(cursor) === JSON.stringify(monthOf(cal.calendar, cal.today)));
	const go = (d: number) => (cursor = stepMonth(cal.calendar, cursor.year, cursor.monthIndex, d));
	const base = $derived(linkBase(page) ?? '');
</script>

<div class="ledger-widget calendar-widget">
	<div class="today">
		<Icon name="calendar-days" size="lg" />
		<div>
			<p class="kicker">Today in <a href="{base}/e/{entryKey(cal.ref)}">{cal.ref.name}</a></p>
			<p class="date">{cal.todayWeekday}, {cal.todayLabel}</p>
			<p class="era">{cal.calendar.era}</p>
		</div>
	</div>

	{#if showMonth}
		<div class="month">
			<div class="month-head">
				<button class="nav" onclick={() => go(-1)} aria-label="Previous month"><span class="flip"><Icon name="chevron-right" size="md" /></span></button>
				<p class="month-label" aria-live="polite" id="{id}-month">{grid.label}</p>
				<button class="nav" onclick={() => go(1)} aria-label="Next month"><Icon name="chevron-right" size="md" /></button>
			</div>
			<table class="grid" aria-labelledby="{id}-month">
				<thead>
					<tr>{#each cal.calendar.weekdays as w (w)}<th scope="col" abbr={w}>{w.slice(0, 2)}</th>{/each}</tr>
				</thead>
				<tbody>
					{#each grid.weeks as week, i (i)}
						<tr>
							{#each week as cell, j (j)}
								{#if cell}
									{@const evs = byDay.get(cell.day) ?? []}
									<td class:today={cell.day === cal.today} class:has={evs.length > 0} class:past={cell.day < cal.today}>
										<span class="n" aria-current={cell.day === cal.today ? 'date' : undefined}>{cell.date}</span>
										{#each evs.slice(0, 2) as e (e.ref.id)}
											<a class="ev" href="{base}/e/{entryKey(e.ref)}" title={e.ref.name}><span class="visually-hidden">{cell.date}: </span>{e.ref.name}</a>
										{/each}
									</td>
								{:else}
									<td class="blank"></td>
								{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
			{#if !isThisMonth}
				<button class="btn ghost small" onclick={() => (cursor = monthOf(cal.calendar, cal.today))}>Back to this month</button>
			{/if}
		</div>
	{/if}

	{#if cal.upcoming.length}
		<div class="upcoming">
			<p class="kicker">Coming up</p>
			<ul>
				{#each cal.upcoming as u (u.ref.id)}
					<li><EntryLink ref={u.ref} /><span class="when">{u.date} · {u.relative}</span></li>
				{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	.calendar-widget {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.today {
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
		color: var(--accent);
	}
	.today > div {
		color: var(--ink);
	}
	.date {
		font-family: var(--font-display);
		font-size: calc(1.3rem * var(--heading-scale, 1));
		font-weight: var(--heading-weight);
		line-height: 1.2;
	}
	.era {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.month-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.35rem;
	}
	.month-label {
		font-weight: 700;
	}
	.nav {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
		cursor: pointer;
	}
	.flip {
		transform: scaleX(-1);
		display: grid;
	}
	.grid {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		font-size: 0.8rem;
	}
	th {
		font-weight: 700;
		color: var(--ink-3);
		padding: 0.2rem 0;
		font-size: 0.7rem;
	}
	td {
		vertical-align: top;
		height: 2.4rem;
		padding: 0.15rem;
		border: 1px solid var(--rule);
		overflow: hidden;
	}
	td.blank {
		background: var(--surface-2);
		opacity: 0.5;
	}
	td.past .n {
		color: var(--ink-3);
	}
	td.today {
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.n {
		display: block;
		font-weight: 700;
		font-size: 0.75rem;
	}
	.ev {
		display: block;
		font-size: 0.65rem;
		line-height: 1.2;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-decoration: none;
		background: color-mix(in srgb, var(--accent) 18%, transparent);
		border-radius: 3px;
		padding: 0 0.2rem;
		margin-top: 1px;
	}
	.small {
		min-height: 2rem;
		font-size: 0.8125rem;
		margin-top: 0.4rem;
	}
	.upcoming ul {
		list-style: none;
		margin: 0.3rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.upcoming li {
		display: flex;
		flex-direction: column;
	}
	.when {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
</style>
