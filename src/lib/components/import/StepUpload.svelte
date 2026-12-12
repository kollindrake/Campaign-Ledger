<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { ImportLimits } from '#lib/import/schema';
	import { ACCEPT, ENCODINGS, FORMAT_LABEL } from '#lib/import/parse';
	import { DELIMITERS, DELIMITER_LABEL, type Delimiter } from '#lib/import/formats/csv';
	import type { Wizard } from './wizard.svelte';

	// Step 2: the file. Drag and drop or choose; it is read in the import
	// worker. What was detected is shown with the switches to change it
	// (delimiter, encoding, header row, worksheet, file in an archive, list in
	// a JSON or YAML document), and the first rows are previewed.
	let { w, limits }: { w: Wizard; limits: ImportLimits } = $props();

	let over = $state(false);
	let input: HTMLInputElement;
	const meta = $derived(w.parsed?.meta ?? null);
	const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

	function choose(list: FileList | null | undefined) {
		const f = list?.[0];
		if (f) void w.parse(f);
	}

	function drop(e: DragEvent) {
		e.preventDefault();
		over = false;
		choose(e.dataTransfer?.files);
	}
</script>

<div class="upload">
	<div
		class="drop"
		class:over
		role="button"
		tabindex="0"
		aria-label="Drop a file here or press Enter to choose one"
		ondragover={(e) => {
			e.preventDefault();
			over = true;
		}}
		ondragleave={() => (over = false)}
		ondrop={drop}
		onclick={() => input.click()}
		onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.click())}
	>
		<Icon name="file-up" size="lg" />
		<p><strong>Drop a file here</strong> or <span class="pick">choose a file</span></p>
		<p class="small">CSV, TSV, JSON, YAML, Markdown, Excel (.xlsx) or a ZIP archive of them · up to {Math.round(limits.maxFileBytes / 1048576)} MB</p>
		<input bind:this={input} type="file" accept={ACCEPT} class="visually-hidden" tabindex="-1" onchange={(e) => choose(e.currentTarget.files)} />
	</div>

	{#if w.parsing}
		<div class="progress" role="status">
			<span>Reading {w.file?.name}…</span>
			<progress max="1" value={w.parseProgress}></progress>
			<button type="button" class="btn small" onclick={() => w.cancelParse()}>Cancel</button>
		</div>
	{/if}
	{#if w.parseError}
		<p class="form-error" role="alert"><Icon name="circle-x" size="sm" /> {w.parseError}</p>
	{/if}

	{#if meta && w.parsed && !w.parsing}
		<dl class="facts">
			<div><dt>File</dt><dd>{meta.fileName}</dd></div>
			<div><dt>Format</dt><dd>{FORMAT_LABEL[meta.format]}{meta.innerFormat ? ` (${FORMAT_LABEL[meta.innerFormat]} inside)` : ''}</dd></div>
			<div><dt>Size</dt><dd>{size(meta.size)}</dd></div>
			<div><dt>Records</dt><dd>{w.parsed.rows.length.toLocaleString('en')}</dd></div>
			<div><dt>Columns</dt><dd>{w.parsed.columns.length}</dd></div>
			<div><dt>Encoding</dt><dd>{meta.encoding.toUpperCase()}</dd></div>
			{#if meta.delimiter}<div><dt>Delimiter</dt><dd>{DELIMITER_LABEL[meta.delimiter]}</dd></div>{/if}
		</dl>

		<div class="adjust">
			{#if meta.delimiter}
				<label>Delimiter
					<select value={w.parseOptions.delimiter ?? 'auto'} onchange={(e) => w.reparse({ delimiter: e.currentTarget.value as Delimiter | 'auto' })}>
						<option value="auto">Detect ({DELIMITER_LABEL[meta.delimiter]})</option>
						{#each DELIMITERS as d (d)}<option value={d}>{DELIMITER_LABEL[d]}</option>{/each}
					</select>
				</label>
			{/if}
			{#if meta.format !== 'xlsx'}
				<label>Encoding
					<select value={w.parseOptions.encoding ?? 'auto'} onchange={(e) => w.reparse({ encoding: e.currentTarget.value })}>
						{#each ENCODINGS as enc (enc.value)}<option value={enc.value}>{enc.label}</option>{/each}
					</select>
				</label>
			{/if}
			{#if meta.sheets.length > 1}
				<label>Worksheet
					<select value={meta.sheet} onchange={(e) => w.reparse({ sheet: e.currentTarget.value })}>
						{#each meta.sheets as s (s)}<option value={s}>{s}</option>{/each}
					</select>
				</label>
			{/if}
			{#if meta.entries.length > 1}
				<label>File in the archive
					<select value={meta.entry} onchange={(e) => w.reparse({ entry: e.currentTarget.value })}>
						{#each meta.entries as en (en)}<option value={en}>{en === '*' ? 'Every Markdown note together' : en}</option>{/each}
					</select>
				</label>
			{/if}
			{#if meta.lists.length > 1}
				<label>Records
					<select value={meta.jsonPath} onchange={(e) => w.reparse({ jsonPath: e.currentTarget.value })}>
						{#each meta.lists as l (l.path)}<option value={l.path}>{l.path || 'The whole file'} ({l.count})</option>{/each}
					</select>
				</label>
			{/if}
			{#if meta.tabular}
				<label class="check"><input type="checkbox" checked={w.parseOptions.hasHeader !== false} onchange={(e) => w.reparse({ hasHeader: e.currentTarget.checked })} /> First row holds column names</label>
			{/if}
		</div>

		{#if meta.warnings.length}
			<ul class="warnings" aria-label="Parsing warnings">
				{#each meta.warnings as m, i (i)}<li><Icon name="triangle-alert" size="sm" /> {m}</li>{/each}
			</ul>
		{/if}

		<div class="preview">
			<table>
				<thead><tr>{#each w.parsed.columns as c (c)}<th scope="col">{c}</th>{/each}</tr></thead>
				<tbody>
					{#each w.parsed.rows.slice(0, 5) as row, i (i)}
						<tr>{#each row as v, j (j)}<td title={v}>{v}</td>{/each}</tr>
					{/each}
				</tbody>
			</table>
			{#if w.parsed.rows.length > 5}<p class="small">First 5 of {w.parsed.rows.length.toLocaleString('en')} records.</p>{/if}
		</div>
	{/if}
</div>

<style>
	.upload {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.drop {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 1.5rem 1rem;
		border: 2px dashed var(--rule-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink-2);
		text-align: center;
		cursor: pointer;
	}
	.drop.over,
	.drop:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.pick {
		color: var(--accent);
		text-decoration: underline;
	}
	.small {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.progress {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		font-size: 0.875rem;
	}
	progress {
		flex: 1;
		accent-color: var(--accent);
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		margin: 0;
		font-size: 0.875rem;
	}
	.facts div {
		display: flex;
		gap: 0.35rem;
	}
	.facts dt {
		color: var(--ink-3);
	}
	.facts dd {
		margin: 0;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.adjust {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: flex-end;
		font-size: 0.8125rem;
		color: var(--ink-2);
	}
	.adjust label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.adjust .check {
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.25rem;
	}
	.adjust select {
		min-height: 2.25rem;
		max-width: 22rem;
	}
	.warnings {
		list-style: none;
		margin: 0;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--imp-warn);
		background: color-mix(in srgb, var(--imp-warn) 8%, var(--surface));
		font-size: 0.8125rem;
	}
	.warnings li {
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		padding: 0.1rem 0;
	}
	.warnings :global(svg) {
		color: var(--imp-warn);
		flex: none;
		margin-top: 0.15rem;
	}
	.preview {
		overflow-x: auto;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
	}
	.preview table {
		border-collapse: collapse;
		font-size: 0.8125rem;
		width: max-content;
		min-width: 100%;
	}
	.preview th,
	.preview td {
		padding: 0.3rem 0.55rem;
		border-bottom: 1px solid var(--rule);
		text-align: left;
		max-width: 16rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.preview th {
		background: var(--surface-2);
		font-size: 0.75rem;
		color: var(--ink-2);
	}
	.preview p {
		padding: 0.3rem 0.55rem;
	}
</style>
