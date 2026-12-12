<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { exactTime } from '#lib/time';

	let { data, form } = $props();

	const STATUS: Record<string, string> = {
		completed: 'Completed',
		'completed-with-errors': 'Completed with skipped records',
		failed: 'Failed',
		'rolled-back': 'Rolled back',
		'partly-rolled-back': 'Partly rolled back'
	};
	const FORMAT: Record<string, string> = { csv: 'CSV', tsv: 'TSV', json: 'JSON', yaml: 'YAML', md: 'Markdown', xlsx: 'Excel', zip: 'ZIP' };
	const n = (x: number) => x.toLocaleString('en');
	const duration = (ms: number) => (ms < 1000 ? `${ms} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
	const base = $derived(`/c/${data.campaign.slug}/configuration/data`);
	let saving = $state(false);
</script>

<svelte:head><title>Import History · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">Data Management</p>
	<div class="head">
		<h1>Import History</h1>
		<a class="btn small" href="{base}/import"><Icon name="file-up" size="sm" /> Import Data</a>
	</div>

	{#if data.rows.length}
		<div class="scroll">
			<table class="runs">
				<thead>
					<tr>
						<th>Date</th>
						<th>Imported by</th>
						<th>File</th>
						<th>Format</th>
						<th>Destination</th>
						<th class="num">Created</th>
						<th class="num">Updated</th>
						<th class="num">Skipped</th>
						<th class="num">Failed</th>
						<th>Status</th>
						<th class="num">Duration</th>
						<th><span class="visually-hidden">Actions</span></th>
					</tr>
				</thead>
				<tbody>
					{#each data.rows as r (r.id)}
						<tr>
							<td><time datetime={r.at}>{exactTime(r.at)}</time></td>
							<td>{r.by}</td>
							<td class="file"><a href="{base}/history/{r.id}">{r.fileName}</a></td>
							<td>{FORMAT[r.format] ?? r.format.toUpperCase()}</td>
							<td>{r.destination}</td>
							<td class="num">{n(r.counts.created)}</td>
							<td class="num">{n(r.counts.updated + r.counts.merged)}</td>
							<td class="num">{n(r.counts.skipped + r.counts.excluded)}</td>
							<td class="num" class:bad={r.counts.failed > 0}>{n(r.counts.failed)}</td>
							<td><span class="status {r.status}">{STATUS[r.status] ?? r.status}</span></td>
							<td class="num">{duration(r.durationMs)}</td>
							<td class="acts">
								<a class="btn small ghost" href="{base}/history/{r.id}" data-tip="Details and roll back" aria-label="Details for {r.fileName}"><Icon name="list" size="sm" /></a>
								<a class="btn small ghost" href="{base}/history/{r.id}/download/errors" download data-tip="Download the error report" aria-label="Error report for {r.fileName}"><Icon name="download" size="sm" /></a>
								<a class="btn small ghost" href="{base}/import?reuse={r.id}" data-tip="Import another file with this mapping" aria-label="Reuse the mapping of {r.fileName}"><Icon name="copy" size="sm" /></a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<p class="empty">No imports yet.</p>
	{/if}

	{#if data.canManage}
		<section class="access">
			<h2>Who can import</h2>
			<form
				method="POST"
				action="?/access"
				use:enhance={() => {
					saving = true;
					return async ({ update }) => {
						await update({ reset: false });
						saving = false;
					};
				}}
			>
				<p>Campaign Owners and Game Masters can always import. Players never can.</p>
				<label>
					<input type="checkbox" name="assistantGameMasters" checked={data.access.assistantGameMasters} onchange={(e) => e.currentTarget.form?.requestSubmit()} disabled={saving} />
					Assistant Game Masters can import data and roll imports back
				</label>
				<noscript><button class="btn small" type="submit">Save</button></noscript>
				{#if form && 'saved' in form}<span class="saved" role="status">Saved.</span>{/if}
				{#if form && 'error' in form}<p class="form-error" role="alert">{form.error}</p>{/if}
			</form>
		</section>
	{/if}
</div>

<style>
	.page {
		max-width: 80rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1rem;
	}
	.scroll {
		overflow-x: auto;
	}
	.runs {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8125rem;
	}
	.runs th,
	.runs td {
		text-align: left;
		padding: 0.4rem 0.5rem;
		border-bottom: 1px solid var(--rule);
		white-space: nowrap;
	}
	.runs thead th {
		font-size: 0.75rem;
		color: var(--ink-3);
		border-bottom-color: var(--rule-strong);
	}
	.runs .num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.file {
		max-width: 16rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.bad {
		color: var(--tone-rival);
		font-weight: 700;
	}
	.status {
		font-weight: 600;
	}
	.status.completed {
		color: var(--tone-ally);
	}
	.status.rolled-back,
	.status.partly-rolled-back {
		color: var(--ink-3);
	}
	.status.failed {
		color: var(--tone-rival);
	}
	.acts {
		display: flex;
		gap: 0.1rem;
	}
	.empty {
		color: var(--ink-3);
	}
	.access {
		margin-top: 2rem;
		max-width: 44rem;
		font-size: 0.875rem;
	}
	.access h2 {
		font-size: 1rem;
		margin-bottom: 0.4rem;
	}
	.access p {
		color: var(--ink-2);
		margin-bottom: 0.4rem;
	}
	.access label {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.saved {
		color: var(--ink-3);
		margin-left: 0.5rem;
	}
</style>
