<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import CalendarsSection from '#lib/components/sections/CalendarsSection.svelte';
	import { KINDS } from '#lib/nav';
	import { timeAgo } from '#lib/time';

	let { data, form } = $props();
	const info = $derived(KINDS[data.kind]);
	let selected = $state<string[]>([]);
	const allSelected = $derived(data.rows.length > 0 && selected.length === data.rows.length);
	const justDeleted = $derived(page.url.searchParams.get('deleted'));
	const bulk = $derived(data.isGm && data.kits.length > 0 && data.rows.length > 0);
</script>

<svelte:head><title>{info.label} · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name} <span aria-hidden="true">/</span> Collection</p>
	<div class="head">
		<div class="heading-title">
			<h1>{info.label}</h1>
			{#if data.rows.length}<span class="chip">{data.rows.length}</span>{/if}
		</div>
		{#if data.canCreate && data.rows.length}
			<a class="btn primary" href="/c/{data.campaign.slug}/new?kind={data.kind}"><Icon name="plus" size="md" /> New {info.singular.toLowerCase()}</a>
		{/if}
	</div>

	{#if justDeleted && data.deleted.some((d) => d.id === justDeleted)}
		<p class="notice" role="status">Deleted. You can restore it below.</p>
	{/if}

	{#if data.kind === 'calendar' && data.calendars.length}
		<CalendarsSection id="cal" title="Today in each calendar" calendars={data.calendars} />
	{/if}

	{#if bulk}
		<form
			id="bulk"
			method="POST"
			action="?/applyKit"
			class="bulk ledger-form"
			use:enhance={() =>
				async ({ update }) => {
					await update({ reset: false });
					selected = [];
				}}
		>
			<label class="check"><input type="checkbox" checked={allSelected} onchange={() => (selected = allSelected ? [] : data.rows.map((r) => r.ref.id))} /> Select all</label>
			<div class="field">
				<label for="bulk-kit" class="visually-hidden">Property kit</label>
				<select id="bulk-kit" name="kitId">
					{#each data.kits as k (k.id)}<option value={k.id}>{k.name}</option>{/each}
				</select>
			</div>
			<label class="check"><input type="checkbox" name="replace" /> Replace existing values</label>
			<button class="btn" disabled={!selected.length}><Icon name="layers" size="md" /> Apply kit to {selected.length || 'selected'}</button>
			{#if form?.kitError}<p class="form-error" role="alert">{form.kitError}</p>{/if}
			{#if form?.kitApplied}
				<p role="status" class="ok">
					Applied to {form.kitApplied.entries} {form.kitApplied.entries === 1 ? 'entry' : 'entries'}: {form.kitApplied.added} added{form.kitApplied.replaced ? `, ${form.kitApplied.replaced} replaced` : ''}, {form.kitApplied.kept} kept as they were.
				</p>
			{/if}
		</form>
	{/if}

	{#if data.rows.length}
		<section class="list-card panel" aria-label={info.label}>
		<ul class="rows">
			{#each data.rows as r (r.ref.id)}
				<li class:selectable={bulk}>
					{#if bulk}<input type="checkbox" form="bulk" name="ids" value={r.ref.id} bind:group={selected} aria-label="Select {r.ref.name}" />{/if}
					<div>
						<EntryLink ref={r.ref} thumb thumbSize="md" class="t" />
						{#if r.title || r.summary || r.player}
							<p class="sum">
								{#if r.title}<strong>{r.title}.</strong>{/if}
								{r.summary}
								{#if r.player}<span class="player"><span class="label">Player</span> {r.player}</span>{/if}
							</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
		</section>
	{:else}
		<div class="empty-card panel">
			<p class="empty">No {info.label.toLowerCase()} are visible to you in this campaign yet.</p>
			<div class="empty-actions">
				{#if data.canCreate}
					<a class="btn primary" href="/c/{data.campaign.slug}/new?kind={data.kind}"><Icon name="plus" size="md" /> Create first {info.singular.toLowerCase()}</a>
				{/if}
				<a class="btn" href="/c/{data.campaign.slug}">Back to dashboard</a>
			</div>
		</div>
	{/if}

	{#if data.deleted.length}
		<section class="deleted" aria-labelledby="del-h">
			<h2 id="del-h" class="kicker">Recently deleted</h2>
			<ul>
				{#each data.deleted as d (d.id)}
					<li>
						<span>{d.name} <span class="when">· deleted {timeAgo(d.deletedAt)}</span></span>
						<form method="POST" action="?/restore" use:enhance>
							<input type="hidden" name="id" value={d.id} />
							<button class="btn small">Restore</button>
						</form>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.page {
		max-width: 56rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.kicker span {
		color: var(--accent);
		padding: 0 0.2rem;
	}
	.heading-title {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.6rem;
		min-width: 0;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		margin-bottom: 0.5rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
		overflow-wrap: anywhere;
	}
	.notice,
	.ok {
		color: var(--ink-2);
		font-weight: 700;
	}
	.bulk {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
		padding: 0.6rem 0.8rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.bulk .field {
		width: auto;
	}
	.bulk p {
		flex-basis: 100%;
	}
	.list-card {
		overflow: hidden;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.rows > li {
		padding: 0.85rem clamp(0.9rem, 2vw, 1.25rem);
		border-bottom: var(--border-w, 1px) solid var(--rule);
		transition: background-color 140ms ease;
	}
	.rows > li:last-child {
		border-bottom: 0;
	}
	.rows > li:hover {
		background: var(--accent-soft);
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
	.empty-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	li.selectable {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.75rem;
		align-items: start;
	}
	li.selectable > input {
		margin-top: 0.9rem;
		width: 1.1rem;
		height: 1.1rem;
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
	.deleted ul {
		list-style: none;
		padding: 0;
		margin: 0.4rem 0 0;
	}
	.deleted li {
		padding: 0.6rem 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
	}
	.when {
		color: var(--ink-3);
		font-size: 0.875rem;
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
