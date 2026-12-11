<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { applyCleanup, cleanupPreview, CLEANUP_OPS, type CleanupArgs, type CleanupChange, type CleanupTarget } from '#lib/import/cleanup';
	import type { ImportField } from '#lib/import/schema';
	import type { Wizard } from './wizard.svelte';

	// Refine Data's Data Cleanup panel. A tool never runs straight away: Preview
	// lists every value it would change and how many records, and Apply writes
	// exactly those changes as one undoable step.
	let {
		w,
		columns,
		selectedRids,
		cells,
		activeKey,
		viewRids,
		filtered,
		onidentify,
		onclose
	}: {
		w: Wizard;
		columns: ImportField[];
		selectedRids: string[];
		cells: Record<string, string[]> | null;
		activeKey: string | null;
		viewRids: string[];
		filtered: boolean;
		onidentify: (code: string, label: string) => void;
		onclose: () => void;
	} = $props();

	type Scope = 'all' | 'rows' | 'cells' | 'filtered' | 'errors';

	let opId = $state('trim');
	let args = $state<CleanupArgs>({ find: '', replace: '', regex: false, matchCase: false, value: '', chars: '' });
	let allColumns = $state(true);
	let chosen = $state<string[]>([]);
	let scope = $state<Scope>('all');
	let emptyOnly = $state(false);
	let keepMarkdown = $state(true);
	let preview = $state.raw<{ changes: CleanupChange[]; records: number } | null>(null);
	let done = $state('');

	const op = $derived(CLEANUP_OPS.find((o) => o.id === opId)!);
	const byKey = $derived(new Map(columns.map((f) => [f.key, f])));
	const errorRids = $derived(w.records.filter((r) => !r.excluded && w.info(r.rid)?.status === 'error').map((r) => r.rid));
	const cellCount = $derived(cells ? Object.values(cells).reduce((n, l) => n + l.length, 0) : 0);

	// a column picked in the table becomes the tool's column
	$effect(() => {
		if (activeKey && !chosen.length) chosen = [activeKey];
	});
	// anything changing the outcome drops a stale preview
	$effect(() => {
		void opId;
		void JSON.stringify(args);
		void allColumns;
		void chosen.length;
		void scope;
		void emptyOnly;
		void keepMarkdown;
		void w.records;
		preview = null;
	});

	// tools that could break Markdown leave Markdown fields alone when asked
	const markdownUnsafe = new Set(['collapse-spaces', 'empty-lines', 'title-case', 'upper', 'lower', 'remove-chars', 'normalize-special', 'strip-html']);

	function target(): CleanupTarget {
		let fields = allColumns ? columns.map((f) => f.key) : chosen.filter((k) => byKey.has(k));
		if (keepMarkdown && markdownUnsafe.has(opId)) fields = fields.filter((k) => byKey.get(k)?.type !== 'markdown');
		if (scope === 'cells' && cells) {
			const only: Record<string, string[]> = {};
			for (const [rid, keys] of Object.entries(cells)) only[rid] = keys.filter((k) => fields.includes(k));
			return { fields, rids: Object.keys(only), emptyOnly, cells: only };
		}
		const rids = scope === 'rows' ? selectedRids : scope === 'filtered' ? viewRids : scope === 'errors' ? errorRids : null;
		return { fields, rids, emptyOnly };
	}

	function run() {
		done = '';
		const a: CleanupArgs = { ...$state.snapshot(args), dayFirst: w.options.dayFirst, defaultVisibility: w.options.visibility, knownTags: w.ctx?.tags ?? [] };
		preview = cleanupPreview(w.records, op, target(), a, byKey);
	}

	function apply() {
		if (!preview?.changes.length) return;
		w.commit(applyCleanup(w.records, preview.changes));
		done = `${op.label}: changed ${preview.changes.length.toLocaleString('en')} ${preview.changes.length === 1 ? 'value' : 'values'} in ${preview.records.toLocaleString('en')} ${preview.records === 1 ? 'record' : 'records'}. Undo reverses it.`;
		preview = null;
	}

	const rowOf = (rid: string) => w.records.find((r) => r.rid === rid)?.row ?? 0;
	const show = (s: string) => (s === '' ? '(empty)' : s.length > 80 ? `${s.slice(0, 80)}…` : s.replace(/\r?\n/g, ' ⏎ '));
	const n = (x: number) => x.toLocaleString('en');
</script>

<aside class="cleanup" aria-label="Data cleanup">
	<header>
		<h2><Icon name="wand-sparkles" size="sm" /> Data Cleanup</h2>
		<button type="button" class="btn small ghost" onclick={onclose} aria-label="Close the cleanup panel"><Icon name="x" size="sm" /></button>
	</header>

	<label class="field">
		<span>Tool</span>
		<select bind:value={opId}>
			<optgroup label="Text Cleanup">
				{#each CLEANUP_OPS.filter((o) => o.group === 'text') as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
			</optgroup>
			<optgroup label="Data Correction">
				{#each CLEANUP_OPS.filter((o) => o.group === 'correction') as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
			</optgroup>
		</select>
		<small>{op.help}</small>
	</label>

	{#if op.args?.includes('find')}
		<label class="field"><span>Find</span><input type="text" bind:value={args.find} /></label>
		<label class="field"><span>Replace with</span><input type="text" bind:value={args.replace} /></label>
		<div class="checks">
			<label><input type="checkbox" bind:checked={args.regex} /> Regular expression</label>
			<label><input type="checkbox" bind:checked={args.matchCase} /> Match case</label>
		</div>
	{/if}
	{#if op.args?.includes('value')}
		<label class="field"><span>Value</span><input type="text" bind:value={args.value} /></label>
	{/if}
	{#if op.args?.includes('chars')}
		<label class="field"><span>Characters to remove</span><input type="text" bind:value={args.chars} placeholder="e.g. *#_" /></label>
	{/if}

	<fieldset>
		<legend>Columns</legend>
		<label><input type="radio" bind:group={allColumns} value={true} /> Every column</label>
		<label><input type="radio" bind:group={allColumns} value={false} /> Selected columns</label>
		{#if !allColumns}
			<div class="cols">
				{#each columns as f (f.key)}
					<label><input type="checkbox" bind:group={chosen} value={f.key} /> {f.label}</label>
				{/each}
			</div>
		{/if}
	</fieldset>

	<fieldset>
		<legend>Records</legend>
		<label><input type="radio" bind:group={scope} value="all" /> Entire dataset</label>
		<label class:off={!selectedRids.length}><input type="radio" bind:group={scope} value="rows" disabled={!selectedRids.length} /> Selected rows ({n(selectedRids.length)})</label>
		<label class:off={!cellCount}><input type="radio" bind:group={scope} value="cells" disabled={!cellCount} /> Selected cells ({n(cellCount)})</label>
		<label class:off={!filtered}><input type="radio" bind:group={scope} value="filtered" disabled={!filtered} /> Filtered records ({n(viewRids.length)})</label>
		<label class:off={!errorRids.length}><input type="radio" bind:group={scope} value="errors" disabled={!errorRids.length} /> Records with errors ({n(errorRids.length)})</label>
		<label class="sep"><input type="checkbox" bind:checked={emptyOnly} /> Empty fields only</label>
		{#if markdownUnsafe.has(opId)}
			<label><input type="checkbox" bind:checked={keepMarkdown} /> Preserve Markdown formatting</label>
		{/if}
	</fieldset>

	<button type="button" class="btn" onclick={run}><Icon name="eye" size="sm" /> Preview changes</button>

	{#if preview}
		<div class="preview" role="status">
			{#if preview.changes.length}
				<p><strong>{n(preview.changes.length)}</strong> {preview.changes.length === 1 ? 'value' : 'values'} in <strong>{n(preview.records)}</strong> {preview.records === 1 ? 'record' : 'records'} will change.</p>
				<ul>
					{#each preview.changes.slice(0, 30) as c (c.rid + c.field)}
						<li>
							<span class="where">Row {rowOf(c.rid) || 'new'} · {byKey.get(c.field)?.label ?? c.field}</span>
							<del>{show(c.before)}</del>
							<ins>{show(c.after)}</ins>
						</li>
					{/each}
				</ul>
				{#if preview.changes.length > 30}<p class="more">and {n(preview.changes.length - 30)} more</p>{/if}
				<div class="actions">
					<button type="button" class="btn primary small" onclick={apply}>Apply to {n(preview.records)} {preview.records === 1 ? 'record' : 'records'}</button>
					<button type="button" class="btn small" onclick={() => (preview = null)}>Cancel</button>
				</div>
			{:else}
				<p>Nothing would change.</p>
			{/if}
		</div>
	{/if}
	{#if done}<p class="done" role="status">{done}</p>{/if}

	<section class="identify">
		<h3>Identify</h3>
		<button type="button" class="link" onclick={() => onidentify('required', 'Missing required fields')}>Missing required fields</button>
		<button type="button" class="link" onclick={() => onidentify('image', 'Image references')}>Invalid image references</button>
		<button type="button" class="link" onclick={() => onidentify('reference', 'Broken references')}>Broken internal references</button>
		<button type="button" class="link" onclick={() => onidentify('directory', 'Directory problems')}>Directory assignments</button>
		<button type="button" class="link" onclick={() => onidentify('visibility', 'Invalid visibility')}>Invalid visibility</button>
	</section>
</aside>

<style>
	.cleanup {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.75rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm, 6px);
		background: var(--surface);
		font-size: 0.8125rem;
		overflow: auto;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.95rem;
	}
	h3 {
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--ink-3);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.field > span {
		font-weight: 600;
	}
	.field small {
		color: var(--ink-3);
	}
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		font-weight: 600;
		margin-bottom: 0.2rem;
	}
	.off {
		color: var(--ink-3);
	}
	.sep {
		margin-top: 0.3rem;
	}
	.checks {
		display: flex;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.cols {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		max-height: 10rem;
		overflow: auto;
		padding-left: 1.2rem;
	}
	.preview {
		border-top: 1px solid var(--rule);
		padding-top: 0.5rem;
	}
	.preview ul {
		list-style: none;
		margin: 0.4rem 0;
		padding: 0;
		max-height: 16rem;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.preview li {
		display: flex;
		flex-direction: column;
	}
	.where {
		color: var(--ink-3);
		font-size: 0.75rem;
	}
	del {
		color: var(--imp-error);
		word-break: break-word;
	}
	ins {
		color: var(--imp-valid);
		text-decoration: none;
		word-break: break-word;
	}
	.more {
		color: var(--ink-3);
	}
	.actions {
		display: flex;
		gap: 0.4rem;
	}
	.done {
		color: var(--ink-2);
	}
	.identify {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.2rem;
		border-top: 1px solid var(--rule);
		padding-top: 0.5rem;
	}
	.link {
		border: 0;
		background: none;
		padding: 0.1rem 0;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
		text-align: left;
	}
	.link:hover {
		text-decoration: underline;
	}
</style>
