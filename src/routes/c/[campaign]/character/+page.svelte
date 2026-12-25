<script lang="ts">
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SyncBadge from '#lib/components/character/SyncBadge.svelte';
	import MockNotice from '#lib/components/character/MockNotice.svelte';
	import { exactTime, timeAgo, timeUntil } from '#lib/time';
	import { page } from '$app/state';

	let { data } = $props();
	const ch = $derived(data.character);
	const base = $derived(`/c/${data.campaign.slug}`);

	// Search and filters run in the browser over the items already sent.
	// Nothing here writes anywhere, least of all to Foundry.
	let q = $state('');
	let category = $state('all');
	let equippedOnly = $state(false);
	const items = $derived(
		(ch?.items ?? []).filter(
			(i) =>
				(category === 'all' || i.category === category) &&
				(!equippedOnly || i.equipped === true) &&
				(!q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()))
		)
	);
	const groups = $derived(
		[...new Set(items.map((i) => i.category))].sort().map((c) => ({ category: c, items: items.filter((i) => i.category === c) }))
	);
	const fmtWeight = (w: number | null, unit: string | null) => (w === null ? '—' : `${Number.isInteger(w) ? w : w.toFixed(2).replace(/0+$/, '')} ${unit ?? ''}`.trim());
	const totalWeight = $derived(
		(ch?.items ?? []).reduce((t, i) => (i.weight === null || i.quantity === null ? t : t + i.weight * i.quantity), 0)
	);
	const unknownWeight = $derived((ch?.items ?? []).filter((i) => i.weight === null).length);

	const STATES = ['ok', 'offline', 'missing', 'forbidden', 'pending'];
	const current = $derived(page.url.searchParams.get('state') ?? ch?.status ?? 'ok');
</script>

<svelte:head><title>My Character · {data.campaign.name}</title></svelte:head>

<div class="page ledger-character">
	<MockNotice text={data.mock}>
		{#if ch}
			<span class="states">
				Preview sync state:
				{#each STATES as s (s)}
					<a href="?state={s}" aria-current={current === s ? 'true' : undefined}>{s}</a>
				{/each}
			</span>
		{/if}
	</MockNotice>

	{#if data.role === 'gm'}
		<h1>My Character</h1>
		<p class="lead">Members who can see GM-only content don't link a character. Player links and sync status are under <a href="{base}/configuration/integrations/players">Campaign Settings → Players</a>.</p>
	{:else if !data.connected}
		<h1>My Character</h1>
		<p class="lead">This campaign isn't connected to a Foundry world yet. Once your GM connects it, you can link your character here.</p>
	{:else if !ch}
		<h1>My Character</h1>
		<p class="lead">You haven't linked a Foundry character in this campaign.</p>
		<a class="btn primary" href="{base}/character/change">Link a character</a>
	{:else}
		<header class="head">
			<Art art={ch.art} crop="face" class="portrait" fallback={ch.sheet.name} />
			<div class="title">
				<p class="kicker">My character · {data.world?.system}</p>
				<h1>{ch.sheet.name}</h1>
				<p class="facts">
					{ch.sheet.facts.map((f) => (f.label === 'Level' ? `Level ${f.value}` : f.value)).join(' · ')}
				</p>
			</div>
			<div class="sync">
				<SyncBadge status={ch.status} />
				<p title={ch.lastSuccessAt ? exactTime(ch.lastSuccessAt) : undefined}>
					{ch.lastSuccessAt ? `Last refreshed ${timeAgo(ch.lastSuccessAt)}` : 'Not fetched yet'}
				</p>
				<a class="change" href="{base}/character/change"><Icon name="arrow-left-right" size="sm" /> Change linked character</a>
			</div>
		</header>

		{#if ch.status !== 'ok'}
			<div class="status-note {ch.status}" role="status">
				<Icon name="triangle-alert" size="md" />
				<div>
					{#if ch.status === 'offline' || ch.status === 'error'}
						<strong>Showing the last data we could read from Foundry.</strong>
						{ch.detail} We'll try again {ch.nextAttemptAt ? timeUntil(ch.nextAttemptAt) : 'soon'}.
					{:else if ch.status === 'missing'}
						<strong>Foundry can't find this character any more.</strong>
						{ch.detail} This doesn't mean your character died. Ask your GM, or change your linked character.
					{:else if ch.status === 'forbidden'}
						<strong>The Ledger can't see this character in Foundry.</strong>
						{ch.detail} Your GM can fix the actor's permissions.
					{:else if ch.status === 'pending'}
						<strong>Fetching your character from Foundry.</strong> This usually takes a few seconds.
					{/if}
					{#if ch.lastAttemptAt}<span class="attempt">Last attempt {timeAgo(ch.lastAttemptAt)}.</span>{/if}
				</div>
			</div>
		{/if}

		{#if ch.status !== 'pending'}
			<section class="card ledger-card" aria-labelledby="stats-h">
				<h2 id="stats-h">Character</h2>
				<dl class="stat-grid">
					{#each ch.sheet.stats as s (s.label)}
						<div class="stat">
							<dt>{s.label}</dt>
							<dd>
								{#if s.value === null}<span class="na" title="Not provided by the game system">—</span>{:else}{s.value}{/if}{#if s.max != null}<span class="max"> / {s.max}</span>{/if}
							</dd>
						</div>
					{/each}
				</dl>
				{#if ch.sheet.currency}
					<h3>Currency</h3>
					<ul class="coins">
						{#each ch.sheet.currency as c (c.label)}
							<li><strong>{c.amount}</strong> {c.label}</li>
						{/each}
					</ul>
				{/if}
			</section>

			<section id="inventory" class="card ledger-card ledger-inventory" aria-labelledby="inv-h">
				<div class="inv-head">
					<h2 id="inv-h">Inventory</h2>
					<p class="inv-meta">
						{ch.items.length} items · carried weight {fmtWeight(totalWeight, 'lb')}{#if unknownWeight}, plus {unknownWeight} item{unknownWeight === 1 ? '' : 's'} with no weight listed{/if}
					</p>
				</div>
				<div class="controls" role="search" aria-label="Filter inventory">
					<label class="field">
						<span class="visually-hidden">Search inventory</span>
						<Icon name="search" size="md" />
						<input type="search" bind:value={q} placeholder="Search items" autocomplete="off" />
					</label>
					<label class="select">
						<span class="visually-hidden">Category</span>
						<select bind:value={category}>
							<option value="all">All categories</option>
							{#each ch.categories as c (c)}<option value={c}>{c}</option>{/each}
						</select>
					</label>
					<label class="check"><input type="checkbox" bind:checked={equippedOnly} /> Equipped only</label>
				</div>
				<p class="visually-hidden" role="status">{items.length} items shown</p>

				{#if !items.length}
					<p class="empty">No items match.</p>
				{:else}
					<table>
						<thead>
							<tr><th scope="col">Item</th><th scope="col" class="num">Qty</th><th scope="col">Equipped</th><th scope="col" class="num">Weight</th></tr>
						</thead>
						{#each groups as g (g.category)}
							<tbody>
								<tr class="group"><th scope="rowgroup" colspan="4">{g.category} <span class="count">{g.items.length}</span></th></tr>
								{#each g.items as i (i.id)}
									<tr class="ledger-inventory-row" data-equipped={i.equipped === true ? 'true' : 'false'}>
										<th scope="row" class="name">{i.name}</th>
										<td class="num" class:zero={i.quantity === 0}>{i.quantity === null ? '—' : i.quantity}</td>
										<td>{i.equipped === null ? '—' : i.equipped ? 'Equipped' : 'Not equipped'}</td>
										<td class="num">{fmtWeight(i.weight, i.weightUnit)}</td>
									</tr>
								{/each}
							</tbody>
						{/each}
					</table>
					<p class="legend">— means Foundry doesn't provide that value for the item.</p>
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	.page {
		max-width: var(--content-w, 60rem);
		display: flex;
		flex-direction: column;
		gap: calc(1.25rem * var(--space, 1));
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.5vw, 2.5rem) * var(--heading-scale, 1));
	}
	.lead {
		color: var(--ink-2);
	}
	.states a {
		margin-left: 0.4rem;
	}
	.states a[aria-current] {
		font-weight: 700;
		text-decoration-thickness: 2px;
	}
	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 1.1rem;
		align-items: center;
	}
	.head :global(.portrait) {
		width: 6.5rem;
		height: 6.5rem;
		border-radius: var(--radius);
		overflow: hidden;
		box-shadow: var(--shadow);
	}
	.title {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.facts {
		color: var(--ink-2);
	}
	.sync {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.35rem;
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.change {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 700;
	}
	.status-note {
		display: flex;
		gap: 0.6rem;
		padding: 0.75rem 0.9rem;
		border-radius: var(--radius);
		border: var(--border-w, 1px) solid color-mix(in srgb, var(--warn) 45%, var(--rule));
		background: color-mix(in srgb, var(--warn) 10%, var(--surface));
	}
	.status-note.missing,
	.status-note.forbidden {
		border-color: color-mix(in srgb, var(--hidden) 45%, var(--rule));
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	.status-note.pending {
		border-color: var(--rule);
		background: var(--surface-2);
	}
	.attempt {
		color: var(--ink-3);
		font-size: 0.875rem;
		margin-left: 0.25rem;
	}
	.card {
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		padding: 1rem 1.1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	h2 {
		font-size: calc(1.3rem * var(--heading-scale, 1));
	}
	h3 {
		font-size: calc(1.05rem * var(--heading-scale, 1));
		margin-top: 0.4rem;
	}
	.stat-grid {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: 0.6rem;
	}
	.stat {
		padding: 0.55rem 0.7rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	dt {
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		font-size: 1.35rem;
		font-weight: 700;
	}
	.max,
	.na {
		font-weight: 400;
		color: var(--ink-3);
		font-size: 1rem;
	}
	.coins {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1.1rem;
	}
	.inv-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.3rem 1rem;
		border-bottom: 2px solid var(--accent-rule);
		padding-bottom: 0.45rem;
	}
	.inv-meta {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		align-items: center;
	}
	.field {
		flex: 1 1 14rem;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0 0.65rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink-3);
	}
	.field:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.field input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		padding: 0.5rem 0;
		color: var(--ink);
	}
	.field input:focus-visible {
		outline: none;
	}
	.select select {
		min-height: 2.5rem;
		padding: 0.35rem 0.5rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
	}
	.check {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	thead th {
		text-align: left;
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
		padding: 0.3rem 0.4rem;
	}
	.group th {
		text-align: left;
		padding: 0.7rem 0.4rem 0.25rem;
		font-family: var(--font-display);
		font-size: 1rem;
		color: var(--heading, var(--ink));
		border-bottom: var(--border-w, 1px) solid var(--rule-strong);
	}
	.count {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	td,
	.name {
		padding: var(--row-pad, 0.6rem) 0.4rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		text-align: left;
		font-weight: 400;
	}
	.name {
		font-weight: 600;
	}
	.num {
		text-align: right;
	}
	td.zero {
		color: var(--hidden);
		font-weight: 700;
	}
	[data-equipped='true'] .name::after {
		content: ' ●';
		color: var(--accent);
		font-size: 0.7em;
		vertical-align: middle;
	}
	.legend {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	@media (max-width: 640px) {
		.head {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.head :global(.portrait) {
			width: 4.5rem;
			height: 4.5rem;
		}
		.sync {
			grid-column: 1 / -1;
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.5rem 0.9rem;
		}
		thead th:nth-child(3),
		tbody td:nth-child(3) {
			display: none;
		}
	}
</style>
