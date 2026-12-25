<script lang="ts">
	import { enhance } from '$app/forms';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Modal from '#lib/components/relations/Modal.svelte';
	import RelationForm from '#lib/components/relations/RelationForm.svelte';
	import { KINDS } from '#lib/nav';
	import { TONE_INFO } from '#lib/relations';
	import type { RelationTone, RelationView } from '#lib/types';

	let { data } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);

	let q = $state('');
	let tone = $state<RelationTone | ''>('');
	const shown = $derived.by(() => {
		const needle = q.trim().toLocaleLowerCase();
		return data.relations.filter(
			(r) =>
				(!tone || r.tone === tone) &&
				(!needle || [r.from.name, r.to.name, r.label, r.reverseLabel ?? '', r.description].some((s) => s.toLocaleLowerCase().includes(needle)))
		);
	});

	// ---- create / edit ----
	let editing = $state<RelationView | 'new' | null>(null);
	let status = $state('');

	// ---- bulk actions (GM) ----
	let ticked = $state<string[]>([]);
	const visibleTicked = $derived(ticked.filter((id) => shown.some((r) => r.id === id)));
	const allTicked = $derived(shown.length > 0 && visibleTicked.length === shown.length);
	function toggleAll() {
		ticked = allTicked ? [] : shown.map((r) => r.id);
	}
	let bulkPending = $state(false);
	let bulkError = $state('');
	let confirmDelete = $state(false);
</script>

<svelte:head><title>Relations · {data.campaign.name}</title></svelte:head>

<div class="page">
	<header class="head">
		<div>
			<p class="kicker">{data.campaign.name}</p>
			<h1>Relations</h1>
			<p class="lede">Who owes whom, who hunts whom, and where everyone stands.</p>
		</div>
		<div class="head-tools">
			<a class="btn primary" href="{base}/relations/web"><Icon name="network" size="md" /> Open the web</a>
			{#if data.isGm}
				<button class="btn" onclick={() => ((editing = 'new'), (status = ''))}><Icon name="plus" size="md" /> New relation</button>
			{/if}
		</div>
	</header>

	<p class="status" role="status">{status}</p>

	{#if data.relations.length}
		<div class="filters">
			<label class="search">
				<span class="visually-hidden">Filter relations</span>
				<Icon name="search" size="md" />
				<input type="search" bind:value={q} placeholder="Filter by name or description" autocomplete="off" />
			</label>
			<div class="tone-filter" role="group" aria-label="Tone">
				<button class="chip" aria-pressed={tone === ''} onclick={() => (tone = '')}>All</button>
				{#each Object.entries(TONE_INFO) as [t, info] (t)}
					<button class="chip tone-{t}" aria-pressed={tone === t} onclick={() => (tone = tone === t ? '' : (t as RelationTone))}>{info.label}</button>
				{/each}
			</div>
		</div>

		{#if data.isGm}
			<form
				class="bulk"
				class:active={visibleTicked.length > 0}
				method="POST"
				action="?/bulk"
				use:enhance={({ formData }) => {
					bulkPending = true;
					bulkError = '';
					const op = formData.get('op');
					return async ({ result, update }) => {
						bulkPending = false;
						confirmDelete = false;
						if (result.type === 'success') {
							const n = Number(result.data?.bulkCount ?? 0);
							const what = n === 1 ? '1 relation' : `${n} relations`;
							status = op === 'remove' ? `Deleted ${what}.` : op === 'share' ? `${what} now shown to players.` : `${what} now GM only.`;
							ticked = [];
							await update();
						} else bulkError = result.type === 'failure' ? String(result.data?.bulkError ?? 'Could not apply that.') : 'Could not apply that.';
					};
				}}
			>
				{#each visibleTicked as id (id)}<input type="hidden" name="ids" value={id} />{/each}
				<label class="check-all">
					<input type="checkbox" checked={allTicked} indeterminate={visibleTicked.length > 0 && !allTicked} onchange={toggleAll} />
					{visibleTicked.length ? `${visibleTicked.length} selected` : 'Select all'}
				</label>
				{#if visibleTicked.length}
					<button class="btn" name="op" value="share" disabled={bulkPending}>Show to players</button>
					<button class="btn" name="op" value="hide" disabled={bulkPending}><Icon name="eye-off" size="sm" /> Make GM only</button>
					{#if confirmDelete}
						<button class="btn danger-solid" name="op" value="remove" disabled={bulkPending}>Delete {visibleTicked.length}</button>
						<button class="btn ghost" type="button" onclick={() => (confirmDelete = false)}>Keep them</button>
					{:else}
						<button class="btn ghost danger" type="button" onclick={() => (confirmDelete = true)}><Icon name="trash-2" size="sm" /> Delete…</button>
					{/if}
				{/if}
				{#if bulkError}<p class="error" role="alert">{bulkError}</p>{/if}
			</form>
		{/if}

		{#if shown.length}
			<ul class="rows" aria-label="Relations">
				{#each shown as r (r.id)}
					<li class="row tone-{r.tone}" class:gm={data.isGm}>
						{#if data.isGm}
							<input class="tick" type="checkbox" value={r.id} bind:group={ticked} aria-label="Select: {r.from.name} {r.label} {r.to.name}" />
						{/if}
						<div class="from"><EntryLink ref={r.from} thumb showGm={false} /><span class="kind">{KINDS[r.from.kind].singular}</span></div>
						<div class="desc">
							<span class="line" aria-hidden="true"><svg width="100%" height="10" preserveAspectRatio="none"><line x1="0" y1="5" x2="100%" y2="5" /></svg>{#if r.reverseLabel}<span class="arrow both">⟷</span>{:else}<span class="arrow">→</span>{/if}</span>
							<span class="label">{r.label}</span>
							{#if r.reverseLabel && r.reverseLabel !== r.label}<span class="rev">back: {r.reverseLabel}</span>{/if}
							{#if r.details.length}<span class="rev">{r.details.map((d) => `${d.label}: ${d.value}`).join(' · ')}</span>{/if}
							{#if r.description}<span class="rev note">{r.description}</span>{/if}
						</div>
						<div class="to"><EntryLink ref={r.to} thumb showGm={false} /><span class="kind">{KINDS[r.to.kind].singular}</span></div>
						<div class="meta">
							<span class="chip tone-chip">{TONE_INFO[r.tone].label}</span>
							{#if r.gmOnly}<span class="chip gm">GM only</span>{:else if !r.playersSee}<span class="chip gm" title="Shared, but one end is a GM-only entry, so players don’t see it">Hidden end</span>{/if}
							{#if data.isGm}
								<button class="btn ghost edit" onclick={() => ((editing = r), (status = ''))} aria-label="Edit: {r.from.name} {r.label} {r.to.name}"><Icon name="pencil" size="sm" /></button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
			<p class="count">{shown.length === data.relations.length ? `${shown.length} relations` : `${shown.length} of ${data.relations.length} relations`}</p>
		{:else}
			<p class="empty">No relations match that filter.</p>
		{/if}
	{:else}
		<div class="empty-state panel">
			<Icon name="network" size={32} />
			<p>No relations yet.</p>
			<p class="hint">{data.isGm ? 'Add one to say how two entries are connected: a rivalry, a debt, a family tie.' : 'When the GM shares how characters and places are connected, they appear here.'}</p>
			{#if data.isGm}<button class="btn primary" onclick={() => (editing = 'new')}><Icon name="plus" size="md" /> New relation</button>{/if}
		</div>
	{/if}
</div>

{#if data.isGm}
	<Modal open={editing !== null} title={editing === 'new' ? 'New relation' : 'Edit relation'} onClose={() => (editing = null)}>
		{#key editing}
			<RelationForm
				entries={data.entries}
				types={data.relationTypes}
				relation={editing === 'new' ? null : editing}
				onDone={(m) => ((status = m), (editing = null))}
				onCancel={() => (editing = null)}
			/>
		{/key}
	</Modal>
{/if}

<style>
	.page {
		max-width: 64rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
	}
	.lede {
		color: var(--ink-2);
		margin-top: 0.25rem;
	}
	.head-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.status:empty {
		display: none;
	}
	.status {
		font-weight: 700;
		color: var(--accent);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 1rem;
		align-items: center;
	}
	.search {
		flex: 1 1 16rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0 0.65rem;
		min-height: 2.5rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink-3);
	}
	.search input {
		flex: 1;
		border: 0;
		background: transparent;
		min-height: 2.3rem;
		color: var(--ink);
		outline: none;
	}
	.search:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.tone-filter {
		display: flex;
		gap: 0.35rem;
		flex-wrap: wrap;
	}
	.tone-filter .chip {
		border: var(--border-w, 1px) solid var(--rule-strong);
		cursor: pointer;
		min-height: 2rem;
		padding: 0.2rem 0.7rem;
		font-size: 0.85rem;
	}
	.tone-filter .chip[aria-pressed='true'] {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.bulk {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0.6rem;
		border-radius: var(--radius-sm);
		min-height: 3rem;
	}
	.bulk.active {
		background: var(--accent-soft);
	}
	.check-all {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 700;
		font-size: 0.9rem;
		margin-right: 0.5rem;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 2px solid var(--accent-rule);
	}
	.row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr) 11rem;
		align-items: center;
		gap: 0.75rem;
		padding: 0.55rem 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.row:not(.gm) {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr) 8rem;
	}
	.from,
	.to {
		display: flex;
		flex-direction: column;
		min-width: 0;
		font-weight: 700;
	}
	.kind {
		margin-left: 2.6rem;
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--ink-3);
	}
	.desc {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		min-width: 0;
	}
	.line {
		position: relative;
		width: 100%;
		display: block;
		height: 10px;
	}
	.line svg {
		position: absolute;
		inset: 0;
	}
	.line line {
		stroke: var(--tone-neutral);
		stroke-width: 2;
	}
	.tone-ally .line line {
		stroke: var(--tone-ally);
		stroke-width: 3.5;
	}
	.tone-rival .line line {
		stroke: var(--tone-rival);
		stroke-width: 2.5;
		stroke-dasharray: 6 5;
	}
	.arrow {
		position: absolute;
		right: -0.2rem;
		top: -0.62rem;
		font-size: 1rem;
		color: var(--ink-3);
	}
	.arrow.both {
		right: 50%;
		transform: translateX(50%);
		background: var(--paper);
		padding: 0 0.25rem;
	}
	.label {
		font-family: var(--font-lore);
		font-style: italic;
	}
	.rev {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.meta {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		justify-content: flex-end;
	}
	.tone-ally .tone-chip {
		color: var(--tone-ally);
	}
	.tone-rival .tone-chip {
		color: var(--tone-rival);
	}
	.edit {
		min-height: 2.25rem;
		padding: 0.3rem 0.5rem;
	}
	.tick {
		width: 1.1rem;
		height: 1.1rem;
	}
	.count {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.danger {
		color: var(--hidden);
	}
	.danger-solid {
		background: var(--hidden);
		border-color: var(--hidden);
		color: #fff;
	}
	.error {
		color: var(--hidden);
		font-weight: 700;
		width: 100%;
	}
	.empty-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 2.5rem 1rem;
		text-align: center;
		color: var(--ink-2);
	}
	.empty-state .hint {
		max-width: 32rem;
		color: var(--ink-3);
	}
	@media (max-width: 46rem) {
		.row {
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-areas: 'tick from meta' 'tick desc desc' 'tick to to';
			row-gap: 0.3rem;
		}
		.row:not(.gm) {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas: 'from meta' 'desc desc' 'to to';
		}
		.tick {
			grid-area: tick;
			align-self: start;
			margin-top: 0.6rem;
		}
		.from {
			grid-area: from;
		}
		.desc {
			grid-area: desc;
			align-items: flex-start;
			text-align: left;
			padding-left: 2.6rem;
		}
		.line {
			display: none;
		}
		.desc .label::before {
			content: '↳ ';
			font-style: normal;
			color: var(--ink-3);
		}
		.to {
			grid-area: to;
		}
		.meta {
			grid-area: meta;
		}
	}
</style>
