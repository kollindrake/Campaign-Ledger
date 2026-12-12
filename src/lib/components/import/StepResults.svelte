<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { Wizard } from './wizard.svelte';

	// Step 7: what the import did, with the downloads and the way to its
	// history entry (details and roll back).
	let { w, slug, onrestart }: { w: Wizard; slug: string; onrestart: () => void } = $props();

	const run = $derived(w.result);
	const c = $derived((run?.counts ?? {}) as Record<string, number>);
	const n = (x: number | undefined) => (x ?? 0).toLocaleString('en');
	const base = $derived(`/c/${slug}/configuration/data/history/${run?.id}`);
	const seconds = $derived(run ? (run.durationMs / 1000).toFixed(run.durationMs < 10000 ? 1 : 0) : '0');
</script>

{#if run}
	<div class="results">
		<p class="status" class:partial={run.status !== 'completed'}>
			<Icon name={run.status === 'completed' ? 'circle-check' : 'triangle-alert'} size="nav" />
			{run.status === 'completed' ? 'Import complete.' : 'Import complete, with records left out.'}
			<span class="muted">{run.fileName} into {run.destination} in {seconds} s</span>
		</p>
		<dl class="counts">
			<div><dt>Created</dt><dd class="ok">{n(c.created)}</dd></div>
			<div><dt>Updated</dt><dd>{n((c.updated ?? 0) + (c.merged ?? 0))}</dd></div>
			<div><dt>Skipped</dt><dd>{n(c.skipped)}</dd></div>
			<div><dt>Excluded</dt><dd>{n(c.excluded)}</dd></div>
			<div><dt>Failed</dt><dd class:bad={(c.failed ?? 0) > 0}>{n(c.failed)}</dd></div>
			<div><dt>New directories</dt><dd>{n(c.directories)}</dd></div>
			<div><dt>Relationships</dt><dd>{n(c.relations)}</dd></div>
		</dl>
		<div class="actions">
			<a class="btn primary" href={base}><Icon name="list" size="sm" /> View details</a>
			<a class="btn" href="{base}/download/refined" download><Icon name="download" size="sm" /> Refined dataset (CSV)</a>
			<a class="btn" href="{base}/download/errors" download><Icon name="download" size="sm" /> Error report (CSV)</a>
			<button type="button" class="btn" onclick={onrestart}><Icon name="file-up" size="sm" /> Import another file</button>
		</div>
		<p class="muted">Every change this import made can be rolled back from Import History.</p>
	</div>
{/if}

<style>
	.results {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 48rem;
	}
	.status {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		font-size: 1.1rem;
		font-weight: 700;
		color: var(--imp-valid);
	}
	.status.partial {
		color: var(--imp-warn);
	}
	.status .muted {
		font-size: 0.875rem;
		font-weight: 400;
	}
	.muted {
		color: var(--ink-3);
	}
	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 2rem;
		margin: 0;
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
		font-size: 1.4rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.ok {
		color: var(--imp-valid);
	}
	.bad {
		color: var(--imp-error);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
</style>
