<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { exactTime } from '#lib/time';

	let { data, form } = $props();

	const n = (x: number) => x.toLocaleString('en');
	const run = $derived(data.run);
	const p = $derived(data.preview);
	const base = $derived(`/c/${data.campaign.slug}/configuration/data`);
	const ACTION: Record<string, string> = { created: 'Created', updated: 'Updated', merged: 'Merged', stub: 'Created (from a reference)' };
	const STATUS: Record<string, string> = {
		completed: 'Completed',
		'completed-with-errors': 'Completed with skipped records',
		failed: 'Failed',
		'rolled-back': 'Rolled back',
		'partly-rolled-back': 'Partly rolled back'
	};
	const left = $derived(p.remove + p.restore + p.conflicts.length);
	let confirm = $state(false);
	let include = $state<string[]>([]);
	let busy = $state(false);
	let filter = $state('');
	const items = $derived(filter ? data.items.filter((i) => i.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase())) : data.items);
</script>

<svelte:head><title>{run.fileName} · Import History · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker"><a href="{base}/history">Import History</a></p>
	<h1>{run.fileName}</h1>
	<p class="meta">
		{run.destination} · imported {exactTime(run.at)} by {run.by} ·
		<span class="status {run.status}">{STATUS[run.status] ?? run.status}</span>
		{#if run.rolledBackAt}· rolled back {exactTime(run.rolledBackAt)}{data.rolledBackBy ? ` by ${data.rolledBackBy}` : ''}{/if}
	</p>

	<dl class="counts">
		<div><dt>Created</dt><dd>{n(run.counts.created)}</dd></div>
		<div><dt>Updated</dt><dd>{n(run.counts.updated)}</dd></div>
		<div><dt>Merged</dt><dd>{n(run.counts.merged)}</dd></div>
		<div><dt>Skipped</dt><dd>{n(run.counts.skipped)}</dd></div>
		<div><dt>Excluded</dt><dd>{n(run.counts.excluded)}</dd></div>
		<div><dt>Failed</dt><dd>{n(run.counts.failed)}</dd></div>
		<div><dt>Directories</dt><dd>{n(run.counts.directories)}</dd></div>
		<div><dt>Relationships</dt><dd>{n(run.counts.relations)}</dd></div>
	</dl>

	<div class="actions">
		<a class="btn small" href="{base}/history/{run.id}/download/refined" download><Icon name="download" size="sm" /> Refined dataset (CSV)</a>
		<a class="btn small" href="{base}/history/{run.id}/download/errors" download><Icon name="download" size="sm" /> Error report (CSV)</a>
		<a class="btn small" href="{base}/import?reuse={run.id}"><Icon name="copy" size="sm" /> Reuse this mapping</a>
	</div>

	{#if form && 'rolledBack' in form && form.rolledBack}
		<p class="done" role="status">Rolled back: {n(form.rolledBack.removed)} removed, {n(form.rolledBack.restored)} restored, {n(form.rolledBack.kept)} kept.</p>
	{/if}

	{#if run.status !== 'rolled-back' && left > 0}
		<section class="rollback">
			<h2>Roll back</h2>
			<p>
				{n(p.remove)} {p.remove === 1 ? 'record' : 'records'} created by this import will be deleted,
				{n(p.restore)} updated {p.restore === 1 ? 'record goes' : 'records go'} back to {p.restore === 1 ? 'its' : 'their'} earlier values,
				{n(p.relations)} {p.relations === 1 ? 'relationship is' : 'relationships are'} removed, and empty directories the import created are deleted.
			</p>
			<form
				method="POST"
				action="?/rollback"
				use:enhance={() => {
					busy = true;
					return async ({ update }) => {
						await update({ reset: false });
						busy = false;
						confirm = false;
						include = [];
					};
				}}
			>
				{#if p.conflicts.length}
					<h3>{n(p.conflicts.length)} {p.conflicts.length === 1 ? 'record was' : 'records were'} changed after the import</h3>
					<p class="muted">These are kept as they are now unless you tick them. Ticked records are rolled back too, losing the later edits.</p>
					<ul class="conflicts">
						{#each p.conflicts as c (c.entryId)}
							<li>
								<label>
									<input type="checkbox" name="include" value={c.entryId} bind:group={include} />
									<span><a href="/c/{data.campaign.slug}/e/{c.entryId}">{c.name}</a></span>
									<span class="muted">
										{c.reason === 'deleted' ? 'deleted since' : `edited${c.updatedBy ? ` by ${c.updatedBy}` : ''}${c.updatedAt ? ` ${exactTime(c.updatedAt)}` : ''}`} · {ACTION[c.action]}
									</span>
								</label>
							</li>
						{/each}
					</ul>
				{/if}
				<label class="confirm">
					<input type="checkbox" name="confirm" bind:checked={confirm} />
					Roll back this import{p.conflicts.length ? ` (keeping ${n(p.conflicts.length - include.length)} changed ${p.conflicts.length - include.length === 1 ? 'record' : 'records'})` : ''}
				</label>
				<button type="submit" class="btn danger" disabled={!confirm || busy}><Icon name="rotate-ccw" size="sm" /> Roll back import</button>
				{#if form && 'error' in form && form.error}<p class="form-error" role="alert">{form.error}</p>{/if}
			</form>
		</section>
	{/if}

	{#if data.unresolved.length}
		<section>
			<h2>References left unresolved <span class="muted">({n(data.unresolvedTotal)})</span></h2>
			<table class="list">
				<thead><tr><th>Row</th><th>Record</th><th>Field</th><th>Reference</th></tr></thead>
				<tbody>
					{#each data.unresolved as u, i (i)}
						<tr><td>{u.row}</td><td>{u.name}</td><td>{u.field}</td><td>{u.text}</td></tr>
					{/each}
				</tbody>
			</table>
		</section>
	{/if}

	<section>
		<div class="sh">
			<h2>Records <span class="muted">({n(data.itemTotal)})</span></h2>
			<input type="search" placeholder="Find a record" bind:value={filter} aria-label="Find a record" />
		</div>
		<table class="list">
			<thead><tr><th>Row</th><th>Record</th><th>Action</th><th>Now</th></tr></thead>
			<tbody>
				{#each items as it (it.entryId + it.row)}
					<tr>
						<td class="num">{it.row || ''}</td>
						<td>{#if it.exists}<a href="/c/{data.campaign.slug}/e/{it.entryId}">{it.name}</a>{:else}{it.name}{/if}</td>
						<td>{ACTION[it.action] ?? it.action}</td>
						<td class="muted">{it.rolledBack ? 'Rolled back' : it.exists ? '' : 'Deleted'}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if data.itemTotal > data.items.length}<p class="muted">The first {n(data.items.length)} are shown. The refined dataset lists every record.</p>{/if}
	</section>
</div>

<style>
	.page {
		max-width: 64rem;
		font-size: 0.875rem;
	}
	h1 {
		margin-bottom: 0.25rem;
		word-break: break-word;
	}
	h2 {
		font-size: 1rem;
		margin: 1.5rem 0 0.5rem;
	}
	h3 {
		font-size: 0.875rem;
		margin: 0.75rem 0 0.25rem;
	}
	.meta,
	.muted {
		color: var(--ink-3);
	}
	.status {
		font-weight: 600;
	}
	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.75rem;
		margin: 1rem 0;
	}
	.counts div {
		display: flex;
		flex-direction: column;
	}
	dt {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		font-size: 1.2rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.done {
		margin-top: 1rem;
		color: var(--tone-ally);
		font-weight: 600;
	}
	.rollback {
		margin-top: 1.5rem;
		padding: 0.25rem 1rem 1rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
	}
	.rollback p {
		color: var(--ink-2);
		max-width: 50rem;
	}
	.conflicts {
		list-style: none;
		margin: 0.4rem 0;
		padding: 0;
		max-height: 20rem;
		overflow: auto;
	}
	.conflicts label {
		display: flex;
		gap: 0.5rem;
		align-items: baseline;
		padding: 0.2rem 0;
	}
	.confirm {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin: 0.75rem 0 0.5rem;
		font-weight: 600;
	}
	.danger {
		color: var(--tone-rival);
	}
	.sh {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}
	.list {
		width: 100%;
		border-collapse: collapse;
	}
	.list th,
	.list td {
		text-align: left;
		padding: 0.3rem 0.5rem;
		border-bottom: 1px solid var(--rule);
	}
	.list thead th {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
</style>
