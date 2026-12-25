<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import type { CalendarDateParts, EntryRef } from '#lib/types';
	import EntryLink from '../EntryLink.svelte';
	import Icon from '../Icon.svelte';
	import Modal from '../relations/Modal.svelte';
	import type { PickEntry } from '../properties/types';
	import CalendarItem from './CalendarItem.svelte';
	import ReminderForm from './ReminderForm.svelte';
	import { RECURRENCE_LABEL, type Item } from './types';

	// A calendar entry's page body: month, year and agenda views with
	// navigation, moons and seasons, plus the GM's date and reminder controls.
	interface MoonP {
		name: string;
		phase: string;
		index: number;
		color: string | null;
	}
	interface Cell {
		day: number;
		campaignDay: number;
		today: boolean;
		moons: MoonP[];
		items: Item[];
	}
	interface Props {
		cal: {
			view: 'month' | 'year' | 'agenda';
			month: {
				ref: EntryRef;
				year: number;
				month: number;
				title: string;
				monthName: string;
				weekdays: string[];
				weeks: (Cell | null)[][];
				season: string | null;
				prev: { year: number; month: number };
				next: { year: number; month: number };
				prevYear: number;
				nextYear: number;
				today: { label: string; weekday: string; season: string | null; moons: MoonP[]; parts: CalendarDateParts; offsetFromCampaign: number };
			} | null;
			year: {
				year: number;
				title: string;
				months: { month: number; name: string; season: string | null; weekdays: string[]; weeks: ({ day: number; today: boolean; count: number } | null)[][]; items: number }[];
				prevYear: number;
				nextYear: number;
			} | null;
			agenda: { from: number; to: number; fromLabel: string; toLabel: string; items: (Item & { date: string; weekday: string; endDate: string | null; relative: string })[] } | null;
			present: CalendarDateParts;
			months: string[];
			synced: boolean;
			autoAdvance: boolean;
			parent: string | null;
		};
		calendarId: string;
		gm: boolean;
		editing: { calendars: { id: string; name: string; months: string[]; today: CalendarDateParts }[]; entries: PickEntry[] } | null;
		form: Record<string, unknown> | null;
	}
	let { cal, calendarId, gm, editing, form }: Props = $props();

	let adding = $state(false);
	let status = $state('');
	const base = $derived(page.url.pathname);
	const href = (q: Record<string, string | number>) => `${base}?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`;
	const shown = $derived(cal.month ?? null);
	const monthItems = $derived.by(() => {
		if (!cal.month) return [];
		const seen = new Map<string, Item & { day: number }>();
		for (const w of cal.month.weeks) for (const c of w) if (c) for (const it of c.items) if (!seen.has(it.key)) seen.set(it.key, { ...it, day: c.day });
		return [...seen.values()];
	});
	const moonGlyph = (i: number) => ['●', '◐', '◑', '◒', '○', '◓', '◐', '◑'][i] ?? '○';
	const err = $derived((form?.calError as string) ?? (form?.reminderError as string) ?? null);
</script>

<section class="calendar" aria-labelledby="cal-h">
	<header class="cal-head">
		<div>
			<p class="kicker">Today in this calendar{cal.synced ? '' : ' · its own present date'}</p>
			{#if cal.month}
				<p class="today-date">{cal.month.today.label}</p>
				<p class="today-meta">
					{cal.month.today.weekday}{#if cal.month.today.season} · {cal.month.today.season}{/if}
					{#each cal.month.today.moons as m}
						<span class="moon" title="{m.name}: {m.phase}"><span aria-hidden="true" style:color={m.color} class="glyph">{moonGlyph(m.index)}</span> {m.name}, {m.phase.toLowerCase()}</span>
					{/each}
				</p>
				{#if !cal.synced}
					{@const off = cal.month.today.offsetFromCampaign}
					<p class="hint">{off === 0 ? 'Same day as the campaign day.' : `${Math.abs(off).toLocaleString('en')} day${Math.abs(off) === 1 ? '' : 's'} ${off > 0 ? 'ahead of' : 'behind'} the campaign day.`}</p>
				{/if}
			{/if}
			{#if cal.parent}<p class="hint">Shows reminders from its parent calendar, {cal.parent} (dashed).</p>{/if}
		</div>
		{#if gm}
			<div class="gm-tools">
				<p class="kicker">Advance {cal.synced ? 'the campaign day' : 'this calendar'}</p>
				<div class="btns">
					{#each [-1, 1, 7] as n}
						<form method="POST" action="?/calAdvance" use:enhance={() => async ({ result, update }) => {
							await update({ reset: false });
							status = result.type === 'success' ? `Moved ${n > 0 ? 'forward' : 'back'} ${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'}.` : '';
						}}>
							<input type="hidden" name="days" value={n} />
							<button class="btn small" aria-label="{n > 0 ? 'Forward' : 'Back'} {Math.abs(n)} day{Math.abs(n) === 1 ? '' : 's'}">{n > 0 ? `+${n}` : n} day{Math.abs(n) === 1 ? '' : 's'}</button>
						</form>
					{/each}
				</div>
				<details class="set-date">
					<summary>Set the date…</summary>
					<form method="POST" action="?/calSetDate" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
						<div class="row">
							<div class="field"><label for="sd-d">Day</label><input id="sd-d" name="day" type="number" min="1" value={cal.present.day} /></div>
							<div class="field">
								<label for="sd-m">Month</label>
								<select id="sd-m" name="month" value={cal.present.month}>{#each cal.months as m, i}<option value={i + 1}>{m}</option>{/each}</select>
							</div>
							<div class="field"><label for="sd-y">Year</label><input id="sd-y" name="year" type="number" value={cal.present.year} /></div>
						</div>
						<button class="btn small">Set date</button>
					</form>
				</details>
				{#if cal.autoAdvance}<p class="hint"><Icon name="clock" size="sm" /> Advances by itself at midnight UTC.</p>{/if}
				<p class="status" role="status">{status}</p>
			</div>
		{/if}
	</header>
	{#if err}<p class="form-error" role="alert">{err}</p>{/if}

	<div class="bar">
		<nav class="views" aria-label="Calendar view">
			{#each [['month', 'Month'], ['year', 'Year'], ['agenda', 'Agenda']] as [v, label]}
				<a href={href({ view: v, ...(shown && v !== 'agenda' ? { y: shown.year, ...(v === 'month' ? { m: shown.month } : {}) } : {}) })} aria-current={cal.view === v ? 'page' : undefined}>{label}</a>
			{/each}
		</nav>
		<form method="GET" class="jump" aria-label="Jump to a date">
			<input type="hidden" name="view" value={cal.view === 'agenda' ? 'month' : cal.view} />
			<label class="visually-hidden" for="jump-m">Month</label>
			<select id="jump-m" name="m" value={cal.month?.month ?? 1}>{#each cal.months as m, i}<option value={i + 1}>{m}</option>{/each}</select>
			<label class="visually-hidden" for="jump-y">Year</label>
			<input id="jump-y" name="y" type="number" value={cal.month?.year ?? cal.year?.year ?? cal.present.year} />
			<button class="btn small">Go</button>
			<a class="btn small" href={href({ view: cal.view })}>Today</a>
		</form>
		{#if gm && editing}<button class="btn small primary" onclick={() => (adding = true)}><Icon name="plus" size="sm" /> Reminder</button>{/if}
	</div>

	{#if cal.view === 'month' && cal.month}
		{@const m = cal.month}
		<div class="nav-row">
			<a class="icon-only" href={href({ view: 'month', y: m.prevYear, m: m.month })} aria-label="Previous year">«</a>
			<a class="icon-only" href={href({ view: 'month', y: m.prev.year, m: m.prev.month })} aria-label="Previous month">‹</a>
			<h2 id="cal-h">{m.title}{#if m.season}<span class="season"> · {m.season}</span>{/if}</h2>
			<a class="icon-only" href={href({ view: 'month', y: m.next.year, m: m.next.month })} aria-label="Next month">›</a>
			<a class="icon-only" href={href({ view: 'month', y: m.nextYear, m: m.month })} aria-label="Next year">»</a>
		</div>
		<div class="grid-wrap">
			<table class="grid" aria-labelledby="cal-h">
				<thead>
					<tr>{#each m.weekdays as w}<th scope="col" abbr={w}>{w.slice(0, 3)}</th>{/each}</tr>
				</thead>
				<tbody>
					{#each m.weeks as week}
						<tr>
							{#each week as c}
								{#if c}
									<td class:today={c.today} aria-current={c.today ? 'date' : undefined}>
										<span class="dn">{c.day}</span>
										{#each c.moons as mo}<span class="mo" style:color={mo.color} title="{mo.name}: {mo.phase}" aria-label="{mo.name}: {mo.phase}">{moonGlyph(mo.index)}</span>{/each}
										<div class="its">
											{#each c.items.slice(0, 3) as it (it.key)}<CalendarItem item={it} compact />{/each}
											{#if c.items.length > 3}<span class="more">+{c.items.length - 3} more</span>{/if}
										</div>
									</td>
								{:else}
									<td class="pad"></td>
								{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<section class="list" aria-labelledby="this-month">
			<h3 id="this-month" class="kicker">This month</h3>
			{#if monthItems.length}
				<ul>
					{#each monthItems as it (it.key)}
						<li>
							<span class="when">{it.day} {m.monthName}</span>
							<CalendarItem item={it} />
							{#if it.recurrence && it.recurrence !== 'none'}<span class="rec">{RECURRENCE_LABEL[it.recurrence]}</span>{/if}
							{#if it.type === 'reminder' && it.ref && it.ref !== 'removed'}<span class="about">about <EntryLink ref={it.ref} /></span>{/if}
							{#if gm && it.type === 'reminder' && !it.inheritedFrom}
								<form method="POST" action="?/reminderDelete" use:enhance>
									<input type="hidden" name="id" value={it.id} />
									<button class="icon-only" aria-label="Delete reminder {it.title}"><Icon name="trash-2" size="sm" /></button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">Nothing this month.</p>
			{/if}
		</section>
	{:else if cal.view === 'year' && cal.year}
		{@const y = cal.year}
		<div class="nav-row">
			<a class="icon-only" href={href({ view: 'year', y: y.prevYear })} aria-label="Previous year">‹</a>
			<h2 id="cal-h">{y.title}</h2>
			<a class="icon-only" href={href({ view: 'year', y: y.nextYear })} aria-label="Next year">›</a>
		</div>
		<div class="year">
			{#each y.months as mo (mo.month)}
				<a class="mini" href={href({ view: 'month', y: y.year, m: mo.month })} aria-label="{mo.name} {y.year}{mo.items ? `, ${mo.items} reminders or events` : ''}">
					<span class="mini-h">{mo.name}{#if mo.items}<span class="badge">{mo.items}</span>{/if}</span>
					{#if mo.season}<span class="mini-s">{mo.season}</span>{/if}
					<table aria-hidden="true">
						<tbody>
							{#each mo.weeks as w}
								<tr>{#each w as c}<td class:today={c?.today} class:marked={!!c?.count}>{c?.day ?? ''}</td>{/each}</tr>
							{/each}
						</tbody>
					</table>
				</a>
			{/each}
		</div>
	{:else if cal.agenda}
		{@const a = cal.agenda}
		<h2 id="cal-h" class="agenda-h">{a.fromLabel} – {a.toLabel}</h2>
		{#if a.items.length}
			<ol class="agenda">
				{#each a.items as it (it.key)}
					<li>
						<span class="when"><strong>{it.date}</strong>{#if it.endDate} – {it.endDate}{/if}<br />{it.weekday} · {it.relative}</span>
						<span class="what">
							<CalendarItem item={it} />
							{#if it.recurrence && it.recurrence !== 'none'}<span class="rec">{RECURRENCE_LABEL[it.recurrence]}</span>{/if}
							{#if it.description}<span class="desc">{it.description}</span>{/if}
							{#if it.type === 'reminder' && it.ref && it.ref !== 'removed'}<span class="about">about <EntryLink ref={it.ref} /></span>{/if}
						</span>
						{#if gm && it.type === 'reminder' && !it.inheritedFrom}
							<form method="POST" action="?/reminderDelete" use:enhance>
								<input type="hidden" name="id" value={it.id} />
								<button class="icon-only" aria-label="Delete reminder {it.title}"><Icon name="trash-2" size="sm" /></button>
							</form>
						{/if}
					</li>
				{/each}
			</ol>
		{:else}
			<p class="empty">Nothing in the next 90 days.</p>
		{/if}
		<a class="btn small" href={href({ view: 'agenda', from: a.to + 1 })}>Later <Icon name="chevron-right" size="sm" /></a>
	{/if}
</section>

{#if adding && editing}
	<Modal open={adding} title="Add a reminder" onClose={() => (adding = false)}>
		<ReminderForm calendars={editing.calendars} entries={editing.entries} {calendarId} error={(form?.reminderError as string) ?? null} onDone={() => (adding = false)} />
	</Modal>
{/if}

<style>
	.calendar {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.cal-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 1rem 2rem;
		padding: 1rem 1.1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.today-date {
		font-family: var(--font-display);
		font-size: clamp(1.5rem, 3vw, 2rem);
		font-weight: 600;
		color: var(--accent);
		line-height: 1.2;
	}
	.today-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.9rem;
		font-weight: 700;
		color: var(--ink-2);
	}
	.moon {
		font-weight: 400;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.gm-tools {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.btns {
		display: flex;
		gap: 0.4rem;
	}
	.set-date summary {
		cursor: pointer;
		font-weight: 700;
		font-size: 0.9rem;
	}
	.set-date form {
		margin-top: 0.4rem;
	}
	.status:empty {
		display: none;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
	}
	.views {
		display: inline-flex;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}
	.views a {
		padding: 0.35rem 0.8rem;
		text-decoration: none;
		color: var(--ink-2);
		font-weight: 700;
	}
	.views a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.jump {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		align-items: center;
	}
	.jump select,
	.jump input {
		padding: 0.3rem 0.4rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		max-width: 9rem;
	}
	.nav-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.nav-row h2 {
		flex: 1;
		text-align: center;
		font-size: 1.4rem;
	}
	.nav-row a {
		text-decoration: none;
		font-size: 1.3rem;
	}
	.season {
		color: var(--ink-3);
		font-size: 1rem;
	}
	.grid-wrap {
		overflow-x: auto;
		max-width: 100%;
	}
	.grid {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		min-width: 36rem;
	}
	@media (max-width: 640px) {
		/* phones: the month fits the screen; the list below carries the detail */
		.grid {
			min-width: 0;
		}
	}
	.grid th {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--ink-3);
		padding: 0.3rem;
	}
	.grid td {
		vertical-align: top;
		height: 5.5rem;
		padding: 0.25rem;
		border: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
	}
	.grid td.pad {
		background: transparent;
	}
	.grid td.today {
		box-shadow: inset 0 0 0 2px var(--accent);
		background: var(--accent-soft);
	}
	.dn {
		font-weight: 700;
		font-size: 0.85rem;
	}
	.mo {
		float: right;
		font-size: 0.8rem;
	}
	.its {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 0.2rem;
	}
	.more {
		font-size: 0.7rem;
		color: var(--ink-3);
	}
	.list ul,
	.agenda {
		list-style: none;
		margin: 0.3rem 0 0;
		padding: 0;
	}
	.list li,
	.agenda li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.8rem;
		padding: 0.45rem 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.agenda li {
		display: grid;
		grid-template-columns: 12rem minmax(0, 1fr) auto;
	}
	.what {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}
	.when {
		font-size: 0.85rem;
		color: var(--ink-2);
		min-width: 6rem;
	}
	.rec,
	.about,
	.desc {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.year {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		gap: 0.9rem;
	}
	.mini {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.6rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		text-decoration: none;
		color: var(--ink);
	}
	.mini:hover {
		border-color: var(--accent);
	}
	.mini-h {
		display: flex;
		justify-content: space-between;
		font-weight: 700;
	}
	.mini-s {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.badge {
		font-size: 0.7rem;
		background: var(--accent-soft);
		color: var(--accent);
		border-radius: 999px;
		padding: 0 0.4rem;
	}
	.mini table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.65rem;
		text-align: center;
	}
	.mini td {
		padding: 1px;
		color: var(--ink-2);
	}
	.mini td.marked {
		color: var(--accent);
		font-weight: 700;
	}
	.mini td.today {
		background: var(--accent-fill);
		color: var(--on-accent, #fff);
		border-radius: 3px;
	}
	.agenda-h {
		font-size: 1.2rem;
	}
	@media (max-width: 640px) {
		.agenda li {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.agenda .when {
			grid-column: 1 / -1;
		}
	}
</style>
