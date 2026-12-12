<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { ImportDestination, ImportLimits } from '#lib/import/schema';
	import { fieldGuide, templateFor, type TemplateVariant } from '#lib/import/templates';
	import type { Wizard } from './wizard.svelte';

	// Step 1: where the records go (an entry kind, a page template or mixed
	// entries), the directory for records that don't name one, and the
	// downloadable templates with what each column accepts.
	let {
		w,
		destinations,
		directories,
		limits,
		onpick
	}: {
		w: Wizard;
		destinations: ImportDestination[];
		directories: { id: string; label: string; path: string; archived: boolean }[];
		limits: ImportLimits;
		onpick: (key: string) => void;
	} = $props();

	const groups = $derived([
		{ label: 'Entry types', items: destinations.filter((d) => d.key.startsWith('kind:') || d.key.startsWith('preset:')) },
		{ label: 'Page templates (custom entry types)', items: destinations.filter((d) => d.key.startsWith('template:')) },
		{ label: 'Other', items: destinations.filter((d) => d.key === 'mixed') }
	]);
	const dest = $derived(destinations.find((d) => d.key === w.destKey) ?? null);

	let format = $state<'csv' | 'json'>('csv');
	let variant = $state<TemplateVariant>('example');
	let templateDir = $state('');
	let showGuide = $state(false);

	const dirPath = (id: string) => directories.find((d) => d.id === id)?.path ?? '';

	function download() {
		if (!dest || !w.ctx) return;
		const t = templateFor(dest, w.ctx, { format, variant, directoryPath: variant === 'directory' ? dirPath(templateDir) : undefined });
		const url = URL.createObjectURL(new Blob([t.text], { type: `${t.mime};charset=utf-8` }));
		const a = Object.assign(document.createElement('a'), { href: url, download: t.fileName });
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

<div class="dest">
	<section class="pick" aria-labelledby="dest-h">
		<h2 id="dest-h">Where should the records go?</h2>
		{#each groups.filter((g) => g.items.length) as g (g.label)}
			<p class="group">{g.label}</p>
			<div class="options" role="radiogroup" aria-label={g.label}>
				{#each g.items as d (d.key)}
					<label class="option" class:on={w.destKey === d.key}>
						<input type="radio" name="destination" value={d.key} checked={w.destKey === d.key} onchange={() => onpick(d.key)} />
						<Icon name={d.icon} size="md" />
						<span class="text"><strong>{d.label}</strong><small>{d.description}</small></span>
					</label>
				{/each}
			</div>
		{/each}
	</section>

	<aside class="side">
		{#if dest}
			<section class="box" aria-labelledby="dir-h">
				<h3 id="dir-h"><Icon name="folder" size="sm" /> Directory</h3>
				<label for="imp-dir" class="small">Records without a Directory column go to</label>
				<select id="imp-dir" bind:value={w.options.defaultDirectoryId}>
					<option value="auto">Default for {dest.label.toLocaleLowerCase()}{dest.defaultDirectoryId ? ` (${dirPath(dest.defaultDirectoryId)})` : ' (World)'}</option>
					<option value={null}>World (not in a directory)</option>
					{#each directories as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
				</select>
				<label class="check"><input type="checkbox" bind:checked={w.options.createDirectories} /> Create directories named in the file that don't exist yet (up to {limits.dirChildMax} per level)</label>
			</section>

			<section class="box" aria-labelledby="tpl-h">
				<h3 id="tpl-h"><Icon name="file-spreadsheet" size="sm" /> Download Template</h3>
				<div class="row">
					<select bind:value={variant} aria-label="Template contents">
						<option value="blank">Blank template</option>
						<option value="example">With example data</option>
						<option value="directory">Based on a directory</option>
					</select>
					<select bind:value={format} aria-label="Template format">
						<option value="csv">CSV</option>
						<option value="json">JSON</option>
					</select>
				</div>
				{#if variant === 'directory'}
					<select bind:value={templateDir} aria-label="Directory for the template">
						<option value="">Choose a directory…</option>
						{#each directories as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
					</select>
				{/if}
				<button type="button" class="btn small primary" onclick={download} disabled={!w.ctx || (variant === 'directory' && !templateDir)}>
					<Icon name="download" size="sm" /> Download Template
				</button>
				<button type="button" class="link" onclick={() => (showGuide = !showGuide)} aria-expanded={showGuide}>{showGuide ? 'Hide' : 'Show'} what each column accepts</button>
			</section>
		{:else}
			<p class="empty">Choose a destination to see its fields and download a template.</p>
		{/if}
	</aside>
</div>

{#if dest && showGuide}
	<div class="guide-wrap">
		<table class="guide">
			<caption>Columns for {dest.label}</caption>
			<thead><tr><th scope="col">Column</th><th scope="col">Required</th><th scope="col">Format and accepted values</th><th scope="col">Notes</th></tr></thead>
			<tbody>
				{#each dest.fields as f (f.key)}
					<tr>
						<th scope="row">{f.label}</th>
						<td>{#if f.required}<span class="req">Required</span>{:else}<span class="opt">Optional</span>{/if}</td>
						<td>{fieldGuide(f) || 'Text'}</td>
						<td>{f.help}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="small">Files are read in your browser. Up to {Math.round(limits.maxFileBytes / 1048576)} MB and {limits.maxRecords.toLocaleString('en')} records per import; UTF-8 is recommended. New records are visible to GMs only unless a Visibility column says Players.</p>
	</div>
{/if}

<style>
	.dest {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20rem;
		gap: 1.25rem;
		align-items: start;
	}
	h2 {
		font-size: 1.1rem;
		margin-bottom: 0.25rem;
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.95rem;
		margin-bottom: 0.5rem;
	}
	.group {
		margin: 0.75rem 0 0.35rem;
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
	}
	.options {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: 0.4rem;
	}
	.option {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
	}
	.option:hover {
		border-color: var(--rule-strong);
	}
	.option.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.option input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.option:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.option :global(svg) {
		flex: none;
		margin-top: 0.1rem;
		color: var(--ink-2);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}
	.text strong {
		font-size: 0.9rem;
	}
	.text small {
		font-size: 0.78rem;
		color: var(--ink-3);
		line-height: 1.3;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		position: sticky;
		top: 0.5rem;
	}
	.box {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.75rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.row {
		display: flex;
		gap: 0.4rem;
	}
	.row select:first-child {
		flex: 1;
	}
	select {
		min-height: 2.25rem;
		width: 100%;
	}
	.small {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.check {
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	.link {
		border: 0;
		background: none;
		padding: 0;
		color: var(--accent);
		font: inherit;
		font-size: 0.8rem;
		text-align: left;
		cursor: pointer;
		text-decoration: underline;
	}
	.guide-wrap {
		margin-top: 1rem;
		overflow-x: auto;
	}
	.guide {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8125rem;
	}
	.guide caption {
		text-align: left;
		font-weight: 700;
		padding-bottom: 0.4rem;
	}
	.guide th,
	.guide td {
		text-align: left;
		padding: 0.35rem 0.5rem;
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
	}
	.guide thead th {
		color: var(--ink-3);
		font-size: 0.75rem;
	}
	.req {
		color: var(--imp-error);
		font-weight: 700;
	}
	.opt {
		color: var(--ink-3);
	}
	@media (max-width: 860px) {
		.dest {
			grid-template-columns: 1fr;
		}
		.side {
			position: static;
		}
	}
</style>
