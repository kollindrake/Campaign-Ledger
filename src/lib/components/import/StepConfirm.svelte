<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { FORMAT_LABEL } from '#lib/import/parse';
	import type { Issue } from '#lib/import/validate';
	import type { RunSummary, Wizard } from './wizard.svelte';

	// Step 6: the last look before anything is written, and the import itself.
	// Records go to the server in batches (with progress and Cancel), then one
	// commit checks everything again and writes it in a single transaction. The
	// import id is kept, so a retry after a dropped connection can never import
	// twice.
	let { w, ondone }: { w: Wizard; ondone: () => void } = $props();

	const a = $derived(w.analysis);
	const n = (x: number) => x.toLocaleString('en');
	const overwrites = $derived((a?.counts.update ?? 0) + (a?.counts.merge ?? 0));
	const errorRids = $derived(w.records.filter((r) => !r.excluded && w.info(r.rid)?.status === 'error').map((r) => r.rid));
	const dirLabel = $derived.by(() => {
		const id = w.options.defaultDirectoryId;
		if (id === 'auto') return w.dest?.defaultDirectoryId ? (w.ctx?.directories.find((d) => d.id === w.dest!.defaultDirectoryId)?.path ?? 'World') : 'World';
		return id ? (w.ctx?.directories.find((d) => d.id === id)?.path ?? 'World') : 'World';
	});

	let confirmed = $state(false);
	let busy = $state(false);
	let phase = $state('');
	let sent = $state(0);
	let error = $state('');
	let problems = $state.raw<{ row: number; name: string; issues: Issue[] }[]>([]);
	let expired = $state(false);
	let cancelled = false;
	let importId = '';
	let sentVersion: unknown = null;

	const canImport = $derived(!!a && !busy && a.counts.ready > 0 && a.counts.errors === 0 && (!overwrites || confirmed));

	async function call(body: Record<string, unknown>) {
		const res = await fetch(`/c/${w.slug}/configuration/data/import/api`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
		let data: Record<string, unknown> = {};
		try {
			data = await res.json();
		} catch {
			data = { error: res.status === 413 ? 'This batch was too large for the server.' : `The server answered ${res.status}.` };
		}
		return { status: res.status, ok: res.ok, data };
	}

	async function retrying<T>(fn: () => Promise<T>): Promise<T> {
		let last: unknown;
		for (let i = 0; i < 3; i++) {
			try {
				return await fn();
			} catch (e) {
				// network failures only; the server's answers are not retried
				last = e;
				await new Promise((r) => setTimeout(r, 800 * (i + 1)));
			}
		}
		throw last;
	}

	async function run() {
		if (busy) return;
		busy = true;
		cancelled = false;
		error = '';
		problems = [];
		expired = false;
		try {
			await w.runAnalysis();
			if ((w.analysis?.counts.errors ?? 0) > 0) throw new Error('Some records have errors. Correct or exclude them first.');
			// the same records keep the same import id, so a retry is never a second import
			if (sentVersion !== w.records || !importId) importId = crypto.randomUUID();
			sentVersion = w.records;
			const records = w.records;
			const decisions = $state.snapshot(w.decisions);
			phase = 'Sending records';
			sent = 0;
			const begin = await retrying(() =>
				call({
					op: 'begin',
					importId,
					destination: w.destKey,
					options: $state.snapshot(w.options),
					total: records.length,
					file: { name: w.file?.name ?? 'import', format: w.parsed?.meta.innerFormat ?? w.parsed?.meta.format ?? '' },
					mapping: $state.snapshot(w.mapping),
					columns: w.parsed?.columns ?? []
				})
			);
			if (!begin.ok) throw new Error(String(begin.data.error ?? 'The import could not start.'));
			if (begin.data.done) return finish(begin.data.done as RunSummary);
			// batches of up to batchSize records and about 4 MB, so long texts never hit the request limit
			const size = w.ctx?.limits.batchSize ?? 500;
			const MAX_BYTES = 4 * 1024 * 1024;
			let offset = 0;
			while (offset < records.length) {
				if (cancelled) return;
				let end = offset;
				let bytes = 0;
				while (end < records.length && end - offset < size) {
					const b = JSON.stringify(records[end]).length;
					if (end > offset && bytes + b > MAX_BYTES) break;
					bytes += b;
					end++;
				}
				const batch = records.slice(offset, end);
				const dec: Record<string, unknown> = {};
				for (const r of batch) if (decisions[r.rid]) dec[r.rid] = decisions[r.rid];
				const at = offset;
				const res = await retrying(() => call({ op: 'chunk', importId, offset: at, records: batch, decisions: dec }));
				if (!res.ok) {
					if (res.status === 410) expired = true;
					throw new Error(String(res.data.error ?? 'A batch was refused.'));
				}
				offset = end;
				sent = end;
			}
			if (cancelled) return;
			phase = 'Writing records';
			const res = await retrying(() => call({ op: 'commit', importId, confirmOverwrite: confirmed }));
			if (!res.ok) {
				if (res.status === 410) expired = true;
				if (Array.isArray(res.data.problems)) problems = res.data.problems as typeof problems;
				throw new Error(String(res.data.error ?? 'The import failed. Nothing was written.'));
			}
			finish(res.data.run as RunSummary);
		} catch (e) {
			if (cancelled) return;
			error = (e as Error).message === 'Failed to fetch' ? 'The server could not be reached. Check the connection and try again; nothing is imported twice.' : (e as Error).message;
		} finally {
			busy = false;
			phase = '';
		}
	}

	function finish(run: RunSummary) {
		w.result = run;
		ondone();
	}

	async function cancel() {
		cancelled = true;
		busy = false;
		phase = '';
		if (importId) await call({ op: 'cancel', importId }).catch(() => {});
		importId = '';
		error = 'Import cancelled. Nothing was written.';
	}

	function excludeErrors() {
		w.setExcluded(new Set(errorRids), true);
	}
</script>

<div class="confirm">
	{#if !a}
		<p class="muted">Checking the records…</p>
	{:else}
		<table class="facts">
			<tbody>
				<tr><th>Destination</th><td>{w.dest?.label}</td></tr>
				<tr><th>File</th><td>{w.file?.name} · {w.parsed ? FORMAT_LABEL[w.parsed.meta.format] : ''}</td></tr>
				<tr><th>Records to create</th><td class="num ok">{n(a.counts.create)}</td></tr>
				<tr><th>Records to update</th><td class="num">{n(a.counts.update)}</td></tr>
				<tr><th>Records to merge</th><td class="num">{n(a.counts.merge)}</td></tr>
				<tr><th>Records to skip</th><td class="num">{n(a.counts.skip)}</td></tr>
				<tr><th>Excluded</th><td class="num">{n(a.counts.excluded)}</td></tr>
				<tr><th>With errors</th><td class="num" class:bad={a.counts.errors > 0}>{n(a.counts.errors)}</td></tr>
				<tr>
					<th>New directories</th>
					<td>
						{n(a.planned.length)}
						{#if a.planned.length}<span class="muted">({a.planned.slice(0, 6).map((d) => d.path).join(', ')}{a.planned.length > 6 ? ', …' : ''})</span>{/if}
					</td>
				</tr>
				<tr><th>Relationships</th><td class="num">{n(a.relations)}</td></tr>
				<tr><th>Default visibility</th><td>{w.options.visibility === 'gm' ? 'GM only' : 'Players can see'}</td></tr>
				<tr><th>Records without a directory go to</th><td>{dirLabel}</td></tr>
				<tr>
					<th>Duplicates</th>
					<td>
						{n(a.counts.duplicates)} found · {n(a.counts.update + a.counts.merge)} update existing records · the rest are {a.counts.duplicates ? 'skipped or created as you chose' : 'none'}
					</td>
				</tr>
			</tbody>
		</table>

		{#if a.counts.errors > 0}
			<div class="block" role="alert">
				<Icon name="circle-x" size="sm" />
				<p>{n(a.counts.errors)} {a.counts.errors === 1 ? 'record has' : 'records have'} errors and can’t be imported. Correct {a.counts.errors === 1 ? 'it' : 'them'} in Refine Data, or leave {a.counts.errors === 1 ? 'it' : 'them'} out.</p>
				<button type="button" class="btn small" onclick={() => (w.step = 3)}>Go to Refine Data</button>
				<button type="button" class="btn small" onclick={excludeErrors}>Exclude {n(errorRids.length)} {errorRids.length === 1 ? 'record' : 'records'} with errors</button>
			</div>
		{/if}

		{#if overwrites > 0}
			<label class="overwrite">
				<input type="checkbox" bind:checked={confirmed} />
				<span>I understand that <strong>{n(overwrites)}</strong> existing {overwrites === 1 ? 'record' : 'records'} will be changed. Their previous values are kept so this import can be rolled back from Import History.</span>
			</label>
		{/if}

		<div class="go">
			<button type="button" class="btn primary" onclick={run} disabled={!canImport}>
				<Icon name="file-up" size="sm" /> Import Records
			</button>
			{#if busy}
				<span class="progress" role="status">
					{phase}{phase === 'Sending records' ? ` ${n(sent)} of ${n(w.records.length)}` : '…'}
					<progress max={w.records.length} value={phase === 'Writing records' ? undefined : sent}></progress>
				</span>
				{#if phase === 'Sending records'}<button type="button" class="btn small" onclick={cancel}>Cancel</button>{/if}
			{:else if a.counts.ready === 0}
				<span class="muted">No record is ready to import.</span>
			{/if}
		</div>

		{#if error}
			<div class="form-error" role="alert">
				<p>{error}</p>
				{#if expired}
					<p>The records you sent were cleared after a long pause. Press Import Records to send them again.</p>
				{/if}
				{#if problems.length}
					<ul>
						{#each problems.slice(0, 20) as p (p.row + p.name)}<li>Row {p.row}{p.name ? ` (${p.name})` : ''}: {p.issues.map((i) => i.message).join(' ')}</li>{/each}
					</ul>
				{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 48rem;
		font-size: 0.875rem;
	}
	.muted {
		color: var(--ink-3);
	}
	.facts {
		border-collapse: collapse;
		width: 100%;
	}
	.facts th,
	.facts td {
		text-align: left;
		padding: 0.35rem 0.6rem;
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
	}
	.facts th {
		width: 16rem;
		font-weight: 600;
		color: var(--ink-2);
	}
	.num {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}
	.ok {
		color: var(--imp-valid);
	}
	.bad {
		color: var(--imp-error);
	}
	.block {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.6rem 0.8rem;
		border: 1px solid var(--imp-error);
		border-radius: var(--radius-sm, 6px);
		color: var(--imp-error);
	}
	.block p {
		flex: 1 1 20rem;
		color: var(--ink);
	}
	.overwrite {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		padding: 0.6rem 0.8rem;
		border: 1px solid var(--imp-warn);
		border-radius: var(--radius-sm, 6px);
	}
	.go {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.progress {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--ink-2);
	}
	progress {
		width: 12rem;
	}
	.form-error ul {
		margin: 0.4rem 0 0;
		padding-left: 1.1rem;
	}
</style>
