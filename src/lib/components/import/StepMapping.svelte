<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { adaptMapping, autoMap, defaultJoiner, mappedFields, matchScore, presetFit, readMapping } from '#lib/import/mapping';
	import type { Wizard } from './wizard.svelte';

	// Step 3: which column fills which field. Columns were matched by name,
	// alias and case on arrival; each can be changed, ignored or split. Fields
	// filled by several columns are combined with a joiner; any field can get
	// a default for empty cells. Mappings can be saved and reused.
	type Preset = { id: string; name: string; destinationKey: string; mapping: unknown; updatedAt: string };
	let { w, presets = $bindable() }: { w: Wizard; presets: Preset[] } = $props();

	const columns = $derived(w.parsed?.columns ?? []);
	const fields = $derived(w.fields);
	const groups = $derived([
		{ label: 'Fields', items: fields.filter((f) => f.group === 'core') },
		{ label: 'Kind fields', items: fields.filter((f) => f.group === 'kind') },
		{ label: 'Template fields', items: fields.filter((f) => f.group === 'template') }
	]);
	const used = $derived(mappedFields(w.mapping));
	const sources = $derived.by(() => {
		const out = new Map<string, string[]>();
		for (const [c, r] of Object.entries(w.mapping.columns)) {
			const add = (f: string | null) => f && out.set(f, [...(out.get(f) ?? []), c]);
			if (r.split) r.split.fields.forEach(add);
			else add(r.field);
		}
		return out;
	});

	function samples(col: string): string[] {
		const i = columns.indexOf(col);
		const out: string[] = [];
		for (const row of w.parsed?.rows ?? []) {
			const v = (row[i] ?? '').trim();
			if (v && !out.includes(v)) out.push(v.length > 60 ? `${v.slice(0, 60)}…` : v);
			if (out.length === 3) break;
		}
		return out;
	}
	const filled = (col: string) => {
		const i = columns.indexOf(col);
		const rows = w.parsed?.rows ?? [];
		return rows.length ? Math.round((rows.filter((r) => (r[i] ?? '').trim()).length / rows.length) * 100) : 0;
	};

	function setField(col: string, value: string) {
		if (value === '__split') w.mapping.columns[col] = { field: null, split: { separator: ',', fields: [null, null] } };
		else w.mapping.columns[col] = { field: value || null };
	}

	const matched = (col: string) => {
		const f = fields.find((x) => x.key === w.mapping.columns[col]?.field);
		return f ? matchScore(col, f) >= 3 : false;
	};

	// ---- presets ----
	let presetName = $state('');
	let presetMsg = $state('');
	const fitting = $derived(presets.map((p) => ({ ...p, fit: presetFit(readMapping(p.mapping) ?? { columns: {}, joiners: {}, defaults: {} }, columns) })).sort((a, b) => b.fit - a.fit));

	function usePreset(id: string) {
		const p = presets.find((x) => x.id === id);
		const m = p && readMapping(p.mapping);
		if (m) {
			w.mapping = adaptMapping(m, columns, fields);
			presetMsg = `Applied “${p!.name}”.`;
		}
	}

	async function savePreset() {
		presetMsg = '';
		const res = await fetch(`/c/${w.slug}/configuration/data/import/api`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ op: 'preset.save', name: presetName, destination: w.destKey, mapping: $state.snapshot(w.mapping) })
		});
		const body = await res.json();
		if (!res.ok) presetMsg = body.error ?? 'Could not save.';
		else {
			presets = body.presets;
			presetMsg = `Saved “${presetName.trim()}”.`;
			presetName = '';
		}
	}

	async function deletePreset(id: string) {
		const res = await fetch(`/c/${w.slug}/configuration/data/import/api`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'preset.delete', id }) });
		if (res.ok) presets = (await res.json()).presets;
	}
</script>

<div class="mapping">
	<div class="toolbar">
		<button type="button" class="btn small" onclick={() => (w.mapping = autoMap(columns, fields))} data-tip="Match columns to fields by name again"><Icon name="wand-sparkles" size="sm" /> Match automatically</button>
		{#if presets.length}
			<label class="inline">Saved mapping
				<select onchange={(e) => (usePreset(e.currentTarget.value), (e.currentTarget.value = ''))}>
					<option value="">Apply…</option>
					{#each fitting as p (p.id)}<option value={p.id}>{p.name}{p.fit ? ` (${Math.round(p.fit * 100)}% of columns match)` : ''}</option>{/each}
				</select>
			</label>
		{/if}
		<form class="inline save" onsubmit={(e) => (e.preventDefault(), savePreset())}>
			<input bind:value={presetName} placeholder="Name this mapping" aria-label="Mapping name" maxlength="80" />
			<button class="btn small" disabled={!presetName.trim()}><Icon name="save" size="sm" /> Save mapping</button>
		</form>
		{#if presetMsg}<span class="msg" role="status">{presetMsg}</span>{/if}
	</div>

	<div class="grid">
		<table class="cols">
			<thead>
				<tr><th scope="col">Imported column</th><th scope="col">Sample values</th><th scope="col">Campaign Ledger field</th></tr>
			</thead>
			<tbody>
				{#each columns as col (col)}
					{@const rule = w.mapping.columns[col] ?? { field: null }}
					<tr class:ignored={!rule.field && !rule.split}>
						<th scope="row">
							<span class="cname">{col}</span>
							<span class="fill">{filled(col)}% filled</span>
						</th>
						<td class="samples">
							{#each samples(col) as s (s)}<span class="sample">{s}</span>{:else}<span class="none">empty</span>{/each}
						</td>
						<td>
							<div class="target">
								<select value={rule.split ? '__split' : (rule.field ?? '')} onchange={(e) => setField(col, e.currentTarget.value)} aria-label="Field for {col}">
									<option value="">Ignore this column</option>
									{#each groups.filter((g) => g.items.length) as g (g.label)}
										<optgroup label={g.label}>
											{#each g.items as f (f.key)}<option value={f.key}>{f.label}{f.required ? ' *' : ''}</option>{/each}
										</optgroup>
									{/each}
									<option value="__split">Split into several fields…</option>
								</select>
								{#if matched(col)}<span class="auto" data-tip="Matched by name"><Icon name="check" size="sm" /></span>{/if}
							</div>
							{#if rule.split}
								<div class="split">
									<label>Split on <input class="sep" bind:value={rule.split.separator} maxlength="5" aria-label="Separator" /></label>
									{#each rule.split.fields as _part, i (i)}
										<select bind:value={rule.split.fields[i]} aria-label="Part {i + 1} of {col}">
											<option value={null}>Part {i + 1}: drop</option>
											{#each fields as f (f.key)}<option value={f.key}>Part {i + 1}: {f.label}</option>{/each}
										</select>
									{/each}
									{#if rule.split.fields.length < 6}<button type="button" class="btn small ghost" onclick={() => rule.split!.fields.push(null)}><Icon name="plus" size="sm" /> Part</button>{/if}
								</div>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<aside class="fields" aria-labelledby="fields-h">
			<h2 id="fields-h">Fields</h2>
			<p class="small"><span class="req">*</span> required. A default fills cells that are empty.</p>
			<ul>
				{#each fields as f (f.key)}
					{@const src = sources.get(f.key) ?? []}
					<li class:missing={f.required && !used.has(f.key)}>
						<div class="fhead">
							<span class="fname">{f.label}{#if f.required}<span class="req" aria-label="required">*</span>{/if}</span>
							<span class="from">{src.length ? src.join(' + ') : '—'}</span>
						</div>
						{#if src.length > 1}
							<label class="small joiner">Join with
								<select bind:value={w.mapping.joiners[f.key]}>
									<option value={undefined}>{JSON.stringify(defaultJoiner(f)).slice(1, -1).replace('\\n\\n', 'blank line')}</option>
									<option value={' '}>space</option>
									<option value={', '}>comma</option>
									<option value={'\n'}>line break</option>
									<option value={'\n\n'}>blank line</option>
									<option value={' / '}>slash</option>
								</select>
							</label>
						{/if}
						{#if f.accepted?.length}
							<select class="def" aria-label="Default for {f.label}" bind:value={w.mapping.defaults[f.key]}>
								<option value={undefined}>No default</option>
								{#each f.accepted as a (a)}<option value={a}>Default: {a}</option>{/each}
							</select>
						{:else if f.type !== 'id' && f.type !== 'markdown'}
							<input class="def" placeholder="Default value" aria-label="Default for {f.label}" bind:value={w.mapping.defaults[f.key]} />
						{/if}
					</li>
				{/each}
			</ul>
		</aside>
	</div>
</div>

<style>
	.mapping {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
	}
	.inline {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8125rem;
	}
	.inline select,
	.inline input {
		min-height: 2.1rem;
	}
	.save {
		margin-left: auto;
	}
	.msg {
		font-size: 0.8125rem;
		color: var(--ink-2);
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 19rem;
		gap: 1rem;
		align-items: start;
	}
	.cols {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;
	}
	.cols thead th {
		position: sticky;
		top: 0;
		background: var(--paper);
		text-align: left;
		font-size: 0.75rem;
		color: var(--ink-3);
		padding: 0.35rem 0.5rem;
		border-bottom: 1px solid var(--rule-strong);
	}
	.cols td,
	.cols tbody th {
		padding: 0.4rem 0.5rem;
		border-bottom: 1px solid var(--rule);
		vertical-align: top;
		text-align: left;
	}
	.cols tbody th {
		width: 22%;
	}
	tr.ignored .cname,
	tr.ignored .samples {
		color: var(--ink-3);
	}
	.cname {
		display: block;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.fill {
		font-size: 0.72rem;
		font-weight: 400;
		color: var(--ink-3);
	}
	.samples {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		max-width: 26rem;
	}
	.sample {
		padding: 0.05rem 0.4rem;
		border-radius: 4px;
		background: var(--surface-2);
		font-size: 0.78rem;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.none {
		font-size: 0.78rem;
		color: var(--ink-3);
		font-style: italic;
	}
	.target {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.target select {
		min-height: 2.1rem;
		width: 100%;
		max-width: 18rem;
	}
	.auto {
		color: var(--imp-valid);
		display: inline-flex;
	}
	.split {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		align-items: center;
		margin-top: 0.35rem;
		font-size: 0.8rem;
	}
	.sep {
		width: 3rem;
		text-align: center;
	}
	.fields {
		position: sticky;
		top: 0.5rem;
		max-height: calc(100vh - 8rem);
		overflow: auto;
		padding: 0.75rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
	}
	h2 {
		font-size: 1rem;
	}
	.small {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	.fields ul {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
	}
	.fields li {
		padding: 0.35rem 0;
		border-top: 1px solid var(--rule);
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.fields li.missing .fname {
		color: var(--imp-error);
	}
	.fhead {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.8125rem;
	}
	.fname {
		font-weight: 700;
	}
	.from {
		color: var(--ink-3);
		text-align: right;
		overflow-wrap: anywhere;
	}
	.req {
		color: var(--imp-error);
		margin-left: 0.1rem;
	}
	.def {
		min-height: 1.9rem;
		font-size: 0.8rem;
	}
	.joiner {
		display: flex;
		gap: 0.35rem;
		align-items: center;
	}
	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}
		.fields {
			position: static;
			max-height: none;
		}
		.samples {
			max-width: none;
		}
	}
</style>
