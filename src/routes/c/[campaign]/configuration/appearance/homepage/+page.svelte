<script lang="ts">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import FieldEditor from '#lib/components/builder/FieldEditor.svelte';
	import { BLOCKS, BLOCK_MAP, GROUPS, newBlock, visibleFields } from '#lib/home/registry';
	import { NESTED_TEMPLATES, PRESETS, ROW_TEMPLATES, cloneBlock, cloneRow, normalizeLayout, presetLayout, setNestedColumns, setRowColumns } from '#lib/home/layout';
	import { LAYOUT_LABELS } from '#lib/nav';
	import { timeAgo } from '#lib/time';
	import type { HomeBlock, HomeBlockType, HomepageLayout, HomePresetId, HomeRow } from '#lib/types';
	import { onMount, tick } from 'svelte';

	let { data } = $props();

	const slug = $derived(data.campaign.slug);
	const initial = () => structuredClone(data.editor.layout);
	let layout = $state<HomepageLayout>(initial());
	const initialHasDraft = () => data.editor.hasDraft;
	let hasDraft = $state(initialHasDraft());
	let lastSaved = $state(JSON.stringify(initial()));
	let status = $state('');
	let saving = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
	let busy = $state<string | null>(null);
	let selectedId = $state<string | null>(null);
	let openRow = $state<string | null>(null);
	let device = $state<'desktop' | 'tablet' | 'phone'>('desktop');
	const initialActivate = () => data.layoutId !== 'world';
	let activate = $state(initialActivate());

	const ctx = $derived({ slug, entries: data.entries, calendars: data.calendars, categories: data.categories, tags: data.tags });
	const json = $derived(JSON.stringify(layout));
	const dirty = $derived(json !== lastSaved);

	// ---------- lookups ----------
	// A column is either a row's column (r, c) or, inside a Columns block in
	// that column, one of its nested columns (box = that block's id, n).
	type ColRef = { r: number; c: number; box?: string; n?: number };
	const sameCol = (a: ColRef, b: ColRef) => a.r === b.r && a.c === b.c && a.box === b.box && a.n === b.n;
	function colAt(ref: ColRef): HomeBlock[] {
		const top = layout.rows[ref.r].columns[ref.c].blocks;
		if (!ref.box) return top;
		return top.find((x) => x.id === ref.box)?.columns?.[ref.n ?? 0]?.blocks ?? [];
	}
	function locate(id: string): { ref: ColRef; i: number } | null {
		for (let r = 0; r < layout.rows.length; r++)
			for (let c = 0; c < layout.rows[r].columns.length; c++) {
				const top = layout.rows[r].columns[c].blocks;
				for (let i = 0; i < top.length; i++) {
					if (top[i].id === id) return { ref: { r, c }, i };
					const nested = top[i].columns ?? [];
					for (let n = 0; n < nested.length; n++) {
						const j = nested[n].blocks.findIndex((b) => b.id === id);
						if (j >= 0) return { ref: { r, c, box: top[i].id, n }, i: j };
					}
				}
			}
		return null;
	}
	const selected = $derived.by(() => {
		if (!selectedId) return null;
		const p = locate(selectedId);
		return p ? colAt(p.ref)[p.i] : null;
	});
	const selectedNested = $derived(selectedId ? !!locate(selectedId)?.ref.box : false);
	const templateLabel = (w: number[]) => ROW_TEMPLATES.find((t) => t.widths.join('-') === w.join('-'))?.label ?? `Custom (${w.join(' : ')})`;

	// ---------- autosave draft and refresh the preview ----------
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const snapshot = json;
		if (snapshot === lastSaved) return;
		clearTimeout(timer);
		timer = setTimeout(() => saveDraft(snapshot), 650);
	});
	async function post(name: string, body: FormData) {
		const res = await fetch(`?/${name}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
		return deserialize(await res.text());
	}
	async function saveDraft(snapshot: string) {
		saving = 'saving';
		const fd = new FormData();
		fd.set('layout', snapshot);
		const r = await post('draft', fd);
		if (r.type !== 'success') {
			saving = 'error';
			return;
		}
		lastSaved = snapshot;
		hasDraft = true;
		saving = 'saved';
		refreshPreview();
	}

	// ---------- preview ----------
	let frame = $state<HTMLIFrameElement>();
	let frameBox = $state<HTMLDivElement>();
	let boxWidth = $state(900);
	const widths = { desktop: 1280, tablet: 820, phone: 390 };
	const frameW = $derived(widths[device]);
	const scale = $derived(Math.min(1, (boxWidth - 8) / frameW));
	const frameH = $derived(device === 'phone' ? 780 : 900);
	function refreshPreview() {
		frame?.contentWindow?.postMessage({ type: 'ledger-homepage-refresh' }, location.origin);
	}
	onMount(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.source !== frame?.contentWindow) return;
			if (e.data?.type === 'ledger-homepage-select' && typeof e.data.id === 'string') selectBlock(e.data.id, false);
		};
		window.addEventListener('message', onMessage);
		const ro = new ResizeObserver(([entry]) => (boxWidth = entry.contentRect.width));
		if (frameBox) ro.observe(frameBox);
		const warn = (e: BeforeUnloadEvent) => {
			if (dirty || saving === 'saving') e.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => {
			window.removeEventListener('message', onMessage);
			window.removeEventListener('beforeunload', warn);
			ro.disconnect();
		};
	});
	async function selectBlock(id: string, focusPreview = true) {
		selectedId = id;
		if (focusPreview) frame?.contentWindow?.postMessage({ type: 'ledger-homepage-focus', id }, location.origin);
		await tick();
		document.getElementById('block-settings')?.focus();
	}

	// ---------- page actions ----------
	async function publish() {
		busy = 'publish';
		const fd = new FormData();
		fd.set('layout', json);
		if (activate) fd.set('activate', 'on');
		const r = await post('publish', fd);
		busy = null;
		if (r.type !== 'success') {
			status = 'Publishing failed. Try again.';
			return;
		}
		lastSaved = json;
		hasDraft = false;
		await invalidateAll();
		status = activate || data.layoutId === 'world' ? 'Published. Every member now sees this homepage.' : 'Published. Switch the layout to World presentation in Dashboard settings to show it.';
		activate = false;
		refreshPreview();
	}
	async function discard() {
		if (!confirm('Discard your draft and go back to the published homepage?')) return;
		busy = 'discard';
		await post('discard', new FormData());
		await invalidateAll();
		busy = null;
		layout = structuredClone(data.editor.published);
		lastSaved = JSON.stringify(layout);
		hasDraft = false;
		selectedId = null;
		status = 'Draft discarded.';
		refreshPreview();
	}
	function applyPreset(id: HomePresetId) {
		const p = PRESETS.find((x) => x.id === id)!;
		if (!confirm(`Replace the whole layout with "${p.label}"? Your draft is replaced; the published homepage stays until you publish.`)) return;
		layout = { ...presetLayout(id), width: layout.width, spacing: layout.spacing };
		selectedId = null;
		status = `${p.label} loaded. Adjust it, then publish.`;
	}

	// ---------- rows ----------
	function addRow(widths: number[], at = layout.rows.length) {
		const row = normalizeLayout({ rows: [{ widths, columns: widths.map(() => ({ blocks: [] })) }] }).rows[0];
		layout.rows.splice(at, 0, row);
		openRow = row.id;
	}
	function moveRow(i: number, d: number) {
		const j = i + d;
		if (j < 0 || j >= layout.rows.length) return;
		[layout.rows[i], layout.rows[j]] = [layout.rows[j], layout.rows[i]];
	}
	function removeRow(i: number) {
		const n = layout.rows[i].columns.reduce((t, c) => t + c.blocks.length, 0);
		if (n && !confirm(`Remove this row and its ${n} block${n === 1 ? '' : 's'}?`)) return;
		layout.rows.splice(i, 1);
	}
	function setTemplate(i: number, id: string) {
		const t = ROW_TEMPLATES.find((x) => x.id === id);
		if (t) layout.rows[i] = setRowColumns(layout.rows[i], t.widths);
	}

	// ---------- blocks ----------
	let palette = $state<ColRef | null>(null);
	let paletteDialog = $state<HTMLDialogElement>();
	let paletteQuery = $state('');
	const paletteBlocks = $derived(
		BLOCKS.filter((b) => !(palette?.box && b.type === 'columns')).filter((b) => !paletteQuery || (b.label + ' ' + b.description).toLocaleLowerCase().includes(paletteQuery.toLocaleLowerCase()))
	);
	function openPalette(ref: ColRef) {
		palette = ref;
		paletteQuery = '';
		paletteDialog?.showModal();
	}
	function addBlock(type: HomeBlockType) {
		if (!palette) return;
		if (palette.box && type === 'columns') return;
		const b = newBlock(type);
		colAt(palette).push(b);
		paletteDialog?.close();
		palette = null;
		selectBlock(b.id);
	}
	function removeBlock(id: string) {
		const p = locate(id);
		if (!p) return;
		const b = colAt(p.ref)[p.i];
		const inner = (b.columns ?? []).reduce((t, c) => t + c.blocks.length, 0);
		if (inner && !confirm(`Remove these columns and the ${inner} block${inner === 1 ? '' : 's'} inside them?`)) return;
		colAt(p.ref).splice(p.i, 1);
		if (selectedId === id) selectedId = null;
	}
	function duplicateBlock(id: string) {
		const p = locate(id);
		if (!p) return;
		const copy = cloneBlock(colAt(p.ref)[p.i]);
		copy.title = `${copy.title} (copy)`;
		colAt(p.ref).splice(p.i + 1, 0, copy);
		selectBlock(copy.id);
	}
	function moveBlockTo(id: string, to: ColRef, index: number) {
		const p = locate(id);
		if (!p) return;
		const b = colAt(p.ref)[p.i];
		// Columns can't go inside columns (or inside themselves).
		if (to.box && (b.type === 'columns' || to.box === id)) return;
		colAt(p.ref).splice(p.i, 1);
		const target = colAt(to);
		const at = sameCol(p.ref, to) && p.i < index ? index - 1 : index;
		target.splice(Math.max(0, Math.min(at, target.length)), 0, b);
	}
	function nudge(id: string, d: number) {
		const p = locate(id);
		if (!p) return;
		const col = colAt(p.ref);
		const { r, c, box } = p.ref;
		if (p.i + d >= 0 && p.i + d < col.length) moveBlockTo(id, p.ref, p.i + (d > 0 ? 2 : -1));
		else if (box) {
			// Out of a nested column: just before or after the Columns block.
			const at = layout.rows[r].columns[c].blocks.findIndex((x) => x.id === box);
			moveBlockTo(id, { r, c }, d < 0 ? at : at + 1);
		} else if (d < 0 && r > 0) moveBlockTo(id, { r: r - 1, c: Math.min(c, layout.rows[r - 1].columns.length - 1) }, 999);
		else if (d > 0 && r < layout.rows.length - 1) moveBlockTo(id, { r: r + 1, c: Math.min(c, layout.rows[r + 1].columns.length - 1) }, 0);
	}
	function sideways(id: string, d: number) {
		const p = locate(id);
		if (!p) return;
		const { r, c, box, n } = p.ref;
		if (box) {
			const count = layout.rows[r].columns[c].blocks.find((x) => x.id === box)?.columns?.length ?? 0;
			const m = (n ?? 0) + d;
			if (m >= 0 && m < count) moveBlockTo(id, { r, c, box, n: m }, colAt({ r, c, box, n: m }).length);
			return;
		}
		const to = c + d;
		if (to >= 0 && to < layout.rows[r].columns.length) moveBlockTo(id, { r, c: to }, layout.rows[r].columns[to].blocks.length);
	}
	function setNestedTemplate(b: HomeBlock, id: string) {
		const t = NESTED_TEMPLATES.find((x) => x.id === id);
		if (t) setNestedColumns(b, t.widths);
	}

	// ---------- drag and drop ----------
	let drag = $state<{ type: 'block' | 'row'; id: string } | null>(null);
	let over = $state<string | null>(null);
	function dragStart(e: DragEvent, type: 'block' | 'row', id: string) {
		drag = { type, id };
		e.dataTransfer?.setData('text/plain', id);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
	}
	function dragEnd() {
		drag = null;
		over = null;
	}
	function allow(e: DragEvent, type: 'block' | 'row', key: string) {
		if (drag?.type !== type) return;
		e.preventDefault();
		over = key;
	}
	function dropBlock(e: DragEvent, to: ColRef, index: number) {
		e.preventDefault();
		if (drag?.type === 'block') moveBlockTo(drag.id, to, index);
		dragEnd();
	}
	function dropRow(e: DragEvent, index: number) {
		e.preventDefault();
		if (drag?.type === 'row') {
			const from = layout.rows.findIndex((x) => x.id === drag!.id);
			if (from >= 0) {
				const [row] = layout.rows.splice(from, 1);
				layout.rows.splice(from < index ? index - 1 : index, 0, row);
			}
		}
		dragEnd();
	}
	const rowLabel = (row: HomeRow, i: number) => `Row ${i + 1}`;
	const blockIcon = (b: HomeBlock) => BLOCK_MAP[b.type].icon;
</script>

<svelte:head><title>Homepage builder · {data.campaign.name}</title></svelte:head>

<div class="builder">
	<header class="top">
		<div>
			<p class="kicker">{data.campaign.name} · Appearance</p>
			<h1>Homepage builder</h1>
			<p class="sub">
				{#if data.editor.isDefault}Not published yet: members see this campaign’s {LAYOUT_LABELS[data.layoutId].toLocaleLowerCase()} layout.
				{:else}Published {timeAgo(data.editor.publishedAt!)} by {data.editor.publishedBy}.{/if}
				Changes save as your private draft; only you see them until you publish.
			</p>
		</div>
		<div class="bar" role="toolbar" aria-label="Homepage actions">
			<span class="state" aria-live="polite">
				{#if saving === 'saving'}Saving draft…{:else if saving === 'error'}<span class="bad">Draft not saved</span>{:else if dirty}Unsaved changes{:else if hasDraft}Draft saved{:else}Matches the published homepage{/if}
			</span>
			<details class="menu-wrap">
				<summary class="btn">Presets</summary>
				<div class="menu presets">
					{#each PRESETS as p (p.id)}
						<button class="preset" onclick={() => applyPreset(p.id)}>
							<strong>{p.label}</strong>
							<span>{p.description}</span>
						</button>
					{/each}
				</div>
			</details>
			<button class="btn ghost" onclick={() => applyPreset('encyclopedia')}>Restore default</button>
			<button class="btn ghost" onclick={discard} disabled={!!busy || (!hasDraft && !dirty)}>Discard</button>
			<button class="btn primary" onclick={publish} disabled={!!busy}>Publish</button>
		</div>
	</header>
	{#if data.layoutId !== 'world'}
		<label class="activate"><input type="checkbox" bind:checked={activate} /> When I publish, switch this campaign’s dashboard to the World presentation layout (now: {LAYOUT_LABELS[data.layoutId]})</label>
	{/if}
	<p class="status" role="status">{status}</p>

	<div class="grid">
		<div class="side">
			{#if selected}
				{@const def = BLOCK_MAP[selected.type]}
				<section class="panel-box settings" id="block-settings" tabindex="-1" aria-labelledby="bs-h">
					<button class="btn ghost back" onclick={() => (selectedId = null)}>← All rows</button>
					<h2 id="bs-h"><Icon name={def.icon} size="nav" /> {def.label}</h2>
					<p class="hint">{def.description}</p>
					<div class="common">
						<label class="label" for="bt">Title</label>
						<input id="bt" type="text" maxlength="120" bind:value={selected.title} />
						<label class="check"><input type="checkbox" bind:checked={selected.showTitle} /> Show the title</label>
						<div class="two">
							<label class="field">
								<span class="label">Who sees it</span>
								<select bind:value={selected.visibility}><option value="members">Everyone in the campaign</option><option value="gm">GM only</option></select>
							</label>
							<label class="field">
								<span class="label">Show on</span>
								<select bind:value={selected.showOn}><option value="all">All screens</option><option value="desktop">Desktop and tablet only</option><option value="mobile">Phones only</option></select>
							</label>
						</div>
						<label class="check"><input type="checkbox" bind:checked={selected.collapsible} /> Readers can collapse it</label>
						{#if selected.collapsible}<label class="check"><input type="checkbox" bind:checked={selected.startCollapsed} /> Start collapsed</label>{/if}
					</div>
					{#if selected.type === 'columns' && selected.columns}
						{@const box = selected}
						<h3>Columns</h3>
						<label class="field">
							<span class="label">Layout</span>
							<select value={NESTED_TEMPLATES.find((t) => t.widths.join('-') === (box.widths ?? []).join('-'))?.id ?? ''} onchange={(e) => setNestedTemplate(box, e.currentTarget.value)}>
								{#if !NESTED_TEMPLATES.some((t) => t.widths.join('-') === (box.widths ?? []).join('-'))}<option value="">Custom</option>{/if}
								{#each NESTED_TEMPLATES as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
							</select>
						</label>
						<fieldset class="widths">
							<legend class="label">Column widths (relative)</legend>
							{#each box.widths ?? [] as _, wi (wi)}
								<label>Col {wi + 1} <input type="number" min="1" max="6" bind:value={box.widths![wi]} /></label>
							{/each}
						</fieldset>
						<p class="hint">Add blocks to each column in the row list on the left. Columns can't be put inside columns. On narrow screens they stack.</p>
					{/if}
					{#if selectedNested}<p class="hint">This block sits inside a Columns block.</p>{/if}
					{#if def.fields.length}
						<h3>Options</h3>
						<div class="fields">
							{#key selected.id}
								{#each visibleFields(selected.type, selected.settings) as f (f.key)}
									<FieldEditor field={f} settings={selected.settings} {ctx} uid={selected.id} />
								{/each}
							{/key}
						</div>
					{/if}
					<div class="block-actions">
						<button class="btn" onclick={() => duplicateBlock(selected.id)}>Duplicate</button>
						<button class="btn ghost danger" onclick={() => removeBlock(selected.id)}><Icon name="trash-2" size="sm" /> Remove</button>
					</div>
				</section>
			{:else}
				<section class="panel-box" aria-labelledby="page-h">
					<h2 id="page-h">Page</h2>
					<div class="two">
						<label class="field">
							<span class="label">Width</span>
							<select bind:value={layout.width}><option value="container">Reading width</option><option value="wide">Wide</option><option value="full">Full width</option></select>
						</label>
						<label class="field">
							<span class="label">Spacing between rows</span>
							<select bind:value={layout.spacing}><option value="compact">Compact</option><option value="comfortable">Comfortable</option><option value="airy">Airy</option></select>
						</label>
					</div>
				</section>

				<ol class="rows" aria-label="Rows">
					{#each layout.rows as row, ri (row.id)}
						<li
							class="row-card"
							class:drop-before={over === `row:${ri}`}
							ondragover={(e) => allow(e, 'row', `row:${ri}`)}
							ondrop={(e) => dropRow(e, ri)}
						>
							<div class="row-head">
								<span class="handle" draggable="true" ondragstart={(e) => dragStart(e, 'row', row.id)} ondragend={dragEnd} title="Drag to reorder" aria-hidden="true">⠿</span>
								<strong>{rowLabel(row, ri)}</strong>
								<span class="muted">{templateLabel(row.widths)}{row.bleed ? ' · full width' : ''}{row.visibility === 'gm' ? ' · GM only' : row.public ? ' · public' : ''}</span>
								<span class="spacer"></span>
								<button class="icon" onclick={() => moveRow(ri, -1)} disabled={ri === 0} aria-label="Move {rowLabel(row, ri)} up">↑</button>
								<button class="icon" onclick={() => moveRow(ri, 1)} disabled={ri === layout.rows.length - 1} aria-label="Move {rowLabel(row, ri)} down">↓</button>
								<button class="icon" onclick={() => layout.rows.splice(ri + 1, 0, cloneRow(row))} aria-label="Duplicate {rowLabel(row, ri)}" title="Duplicate"><Icon name="file-text" size="sm" /></button>
								<button class="icon" onclick={() => (openRow = openRow === row.id ? null : row.id)} aria-expanded={openRow === row.id} aria-label="{rowLabel(row, ri)} settings" title="Row settings"><Icon name="settings" size="sm" /></button>
								<button class="icon" onclick={() => removeRow(ri)} aria-label="Remove {rowLabel(row, ri)}" title="Remove"><Icon name="trash-2" size="sm" /></button>
							</div>
							{#if openRow === row.id}
								<div class="row-settings">
									<label class="field">
										<span class="label">Columns</span>
										<select value={ROW_TEMPLATES.find((t) => t.widths.join('-') === row.widths.join('-'))?.id ?? ''} onchange={(e) => setTemplate(ri, e.currentTarget.value)}>
											{#if !ROW_TEMPLATES.some((t) => t.widths.join('-') === row.widths.join('-'))}<option value="">Custom</option>{/if}
											{#each ROW_TEMPLATES as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
										</select>
									</label>
									{#if row.columns.length > 1}
										<fieldset class="widths">
											<legend class="label">Column widths (relative)</legend>
											{#each row.widths as _, wi (wi)}
												<label>Col {wi + 1} <input type="number" min="1" max="6" bind:value={row.widths[wi]} /></label>
											{/each}
										</fieldset>
									{/if}
									<div class="two">
										<label class="field"><span class="label">Who sees it</span><select bind:value={row.visibility}><option value="members">Everyone</option><option value="gm">GM only</option></select></label>
										<label class="field"><span class="label">Space above</span><select bind:value={row.space}><option value="none">None</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
										<label class="field"><span class="label">Gap between columns</span><select bind:value={row.gap}><option value="none">None</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
										<label class="field"><span class="label">Vertical alignment</span><select bind:value={row.align}><option value="start">Top</option><option value="stretch">Equal height</option><option value="center">Centre</option></select></label>
									</div>
									<label class="check"><input type="checkbox" checked={!!row.public && row.visibility !== 'gm'} disabled={row.visibility === 'gm'} onchange={(e) => (row.public = e.currentTarget.checked)} /> Show on the public site too</label>
									<label class="check"><input type="checkbox" bind:checked={row.bleed} /> Edge to edge (outside the content width)</label>
								</div>
							{/if}
							<div class="cols" style="grid-template-columns:{row.widths.map((w) => `${w}fr`).join(' ')}">
								{#each row.columns as col, ci (col.id)}
									{@render blockColumn(col.blocks, { r: ri, c: ci }, `col:${row.id}:${ci}`, `Column ${ci + 1}`, row.columns.length)}
								{/each}
							</div>
						</li>
					{/each}
					<li class="drop-tail" class:drop-before={over === `row:${layout.rows.length}`} ondragover={(e) => allow(e, 'row', `row:${layout.rows.length}`)} ondrop={(e) => dropRow(e, layout.rows.length)}></li>
				</ol>

				<section class="panel-box add-row" aria-labelledby="ar-h">
					<h2 id="ar-h">Add a row</h2>
					<div class="templates">
						{#each ROW_TEMPLATES as t (t.id)}
							<button class="tpl" onclick={() => addRow(t.widths)} title={t.label} aria-label="Add row: {t.label}">
								<span class="tpl-cols" style="grid-template-columns:{t.widths.map((w) => `${w}fr`).join(' ')}">{#each t.widths as _, i (i)}<span></span>{/each}</span>
								<span class="tpl-label">{t.label}</span>
							</button>
						{/each}
					</div>
				</section>
			{/if}
		</div>

		<div class="preview">
			<div class="preview-head">
				<h2>Preview</h2>
				<div class="devices" role="group" aria-label="Preview size">
					{#each [['desktop', 'Desktop'], ['tablet', 'Tablet'], ['phone', 'Phone']] as [id, label] (id)}
						<button class="dev" aria-pressed={device === id} onclick={() => (device = id as typeof device)}>{label}</button>
					{/each}
				</div>
				<a class="btn ghost small" href="/c/{slug}?homepage=draft" target="_blank" rel="noopener">Open draft in a new tab <Icon name="external-link" size="sm" /></a>
			</div>
			<p class="hint">Hover a block in the preview and press Edit to open its settings.</p>
			<div class="frame-box" bind:this={frameBox} style="height:{frameH * scale}px">
				<iframe bind:this={frame} title="Homepage preview ({device})" src="/c/{slug}?homepage=draft" width={frameW} height={frameH} style="transform:scale({scale})"></iframe>
			</div>
		</div>
	</div>
</div>

<dialog bind:this={paletteDialog} class="palette" aria-labelledby="pal-h" onclose={() => (palette = null)}>
	<div class="pal-head">
		<h2 id="pal-h">Add a block</h2>
		<input type="search" placeholder="Search blocks" bind:value={paletteQuery} aria-label="Search blocks" />
		<button class="icon" onclick={() => paletteDialog?.close()} aria-label="Close"><Icon name="x" size="sm" /></button>
	</div>
	<div class="pal-body">
		{#each GROUPS as g (g.id)}
			{@const items = paletteBlocks.filter((b) => b.group === g.id)}
			{#if items.length}
				<h3>{g.label}</h3>
				<ul>
					{#each items as b (b.type)}
						<li>
							<button class="pal-item" onclick={() => addBlock(b.type)}>
								<Icon name={b.icon} size="nav" />
								<span><strong>{b.label}</strong><span class="d">{b.description}</span></span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		{/each}
	</div>
</dialog>

{#snippet blockColumn(blocks: HomeBlock[], ref: ColRef, key: string, label: string, siblings: number)}
	<div class="col" class:nested-col={!!ref.box} class:drop-end={over === key} ondragover={(e) => { e.stopPropagation(); allow(e, 'block', key); }} ondrop={(e) => { e.stopPropagation(); dropBlock(e, ref, blocks.length); }} role="list" aria-label={label}>
		{#each blocks as b, bi (b.id)}
			{@render chip(b, ref, bi, siblings)}
		{/each}
		<button class="add" onclick={() => openPalette(ref)}><Icon name="plus" size="sm" /> Add block</button>
	</div>
{/snippet}

{#snippet chip(b: HomeBlock, ref: ColRef, bi: number, siblings: number)}
	{@const col = ref.box ? ref.n ?? 0 : ref.c}
	<div
		class="chip-block"
		role="listitem"
		class:sel={selectedId === b.id}
		class:drop-before={over === `blk:${b.id}`}
		class:gm={b.visibility === 'gm'}
		class:box={b.type === 'columns'}
		draggable="true"
		ondragstart={(e) => { e.stopPropagation(); dragStart(e, 'block', b.id); }}
		ondragend={dragEnd}
		ondragover={(e) => { e.stopPropagation(); allow(e, 'block', `blk:${b.id}`); }}
		ondrop={(e) => { e.stopPropagation(); dropBlock(e, ref, bi); }}
	>
		<div class="chip-row">
			<button class="pick" onclick={() => selectBlock(b.id)} aria-label="Edit {b.title} ({BLOCK_MAP[b.type].label})">
				<Icon name={blockIcon(b)} size="sm" />
				<span class="t">{b.title || BLOCK_MAP[b.type].label}</span>
			</button>
			<span class="mini-actions">
				<button class="tiny" onclick={() => nudge(b.id, -1)} aria-label="Move {b.title} up">↑</button>
				<button class="tiny" onclick={() => nudge(b.id, 1)} aria-label="Move {b.title} down">↓</button>
				{#if siblings > 1}
					<button class="tiny" onclick={() => sideways(b.id, -1)} disabled={col === 0} aria-label="Move {b.title} to the previous column">←</button>
					<button class="tiny" onclick={() => sideways(b.id, 1)} disabled={col === siblings - 1} aria-label="Move {b.title} to the next column">→</button>
				{/if}
			</span>
		</div>
		{#if b.type === 'columns' && b.columns}
			<div class="cols inner" style="grid-template-columns:{(b.widths ?? [1, 1]).map((w) => `${w}fr`).join(' ')}">
				{#each b.columns as nc, ni (nc.id)}
					{@render blockColumn(nc.blocks, { r: ref.r, c: ref.c, box: b.id, n: ni }, `col:${b.id}:${ni}`, `${b.title || 'Columns'}, column ${ni + 1}`, b.columns.length)}
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

<style>
	.builder {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		max-width: 120rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: 0.75rem 1.5rem;
	}
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
		margin: 0.2rem 0;
	}
	h2 {
		font-size: 1.05rem;
	}
	h3 {
		font-size: 0.95rem;
		margin-top: 0.4rem;
	}
	.sub,
	.hint,
	.muted {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.state {
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin-right: 0.3rem;
	}
	.bad {
		color: var(--hidden);
		font-weight: 700;
	}
	.activate {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		padding: 0.55rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
		font-size: 0.9rem;
		width: fit-content;
	}
	.status:empty {
		display: none;
	}
	.status {
		font-weight: 700;
	}
	.menu-wrap {
		position: relative;
	}
	.menu-wrap summary {
		list-style: none;
	}
	.menu-wrap summary::-webkit-details-marker {
		display: none;
	}
	.menu {
		position: absolute;
		right: 0;
		top: calc(100% + 0.3rem);
		z-index: 30;
		width: 22rem;
		max-width: 90vw;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.4rem;
		background: var(--surface);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.preset {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
		text-align: left;
		padding: 0.5rem 0.6rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
	}
	.preset:hover {
		background: var(--surface-2);
	}
	.preset span {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(22rem, 30rem) minmax(0, 1fr);
		gap: 1.25rem;
		align-items: start;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
	}
	.panel-box {
		padding: 0.85rem 1rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.settings h2 {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.settings:focus {
		outline: none;
	}
	.back {
		align-self: flex-start;
		min-height: 2rem;
		padding: 0.2rem 0.5rem;
		font-size: 0.875rem;
	}
	.common,
	.fields {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}
	.two {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.label {
		font-weight: 700;
		font-size: 0.875rem;
	}
	input[type='text'],
	input[type='number'],
	select {
		width: 100%;
		padding: 0.4rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		font-size: 0.9rem;
	}
	.check {
		display: flex;
		gap: 0.45rem;
		align-items: center;
		font-size: 0.9rem;
	}
	.block-actions {
		display: flex;
		gap: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--rule);
	}
	.danger {
		color: var(--hidden);
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.row-card {
		padding: 0.6rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.drop-before {
		box-shadow: 0 -3px 0 0 var(--focus);
	}
	.drop-tail {
		height: 0.8rem;
	}
	.row-head {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.875rem;
	}
	.spacer {
		flex: 1;
	}
	.handle {
		cursor: grab;
		color: var(--ink-3);
		font-size: 1.1rem;
		padding: 0 0.15rem;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border: 1px solid var(--rule);
		border-radius: 4px;
		background: var(--surface);
		cursor: pointer;
		flex: none;
	}
	.icon:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.row-settings {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.6rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.widths {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.widths label {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.8125rem;
	}
	.widths input {
		width: 3.5rem;
	}
	.cols {
		display: grid;
		gap: 0.4rem;
	}
	.col {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.35rem;
		min-width: 0;
		border: 1px dashed var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
	}
	.drop-end {
		outline: 2px solid var(--focus);
	}
	.chip-block {
		display: flex;
		flex-direction: column;
		border-radius: 6px;
		background: var(--surface);
		border: 1px solid var(--rule);
		cursor: grab;
		min-width: 0;
	}
	.chip-row {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		min-width: 0;
	}
	.chip-block.box {
		background: var(--paper);
		border-style: dashed;
	}
	.cols.inner {
		padding: 0 0.4rem 0.4rem;
		gap: 0.4rem;
	}
	.nested-col {
		background: var(--surface);
	}
	.chip-block.sel {
		border-color: var(--accent);
		box-shadow: 0 0 0 2px var(--accent-soft);
	}
	.chip-block.gm {
		border-left: 3px solid var(--hidden);
	}
	.pick {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.35rem 0.4rem;
		border: 0;
		background: none;
		text-align: left;
		cursor: pointer;
		font-size: 0.8125rem;
		font-weight: 700;
	}
	.pick .t {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mini-actions {
		display: none;
		gap: 1px;
		padding-right: 0.2rem;
	}
	.chip-block:hover .mini-actions,
	.chip-block:focus-within .mini-actions,
	.chip-block.sel .mini-actions {
		display: flex;
	}
	.tiny {
		width: 1.3rem;
		height: 1.3rem;
		border: 0;
		border-radius: 3px;
		background: var(--surface-2);
		font-size: 0.7rem;
		cursor: pointer;
		padding: 0;
	}
	.add {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		padding: 0.3rem;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--ink-3);
		font-size: 0.75rem;
		font-weight: 700;
		cursor: pointer;
	}
	.add:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.templates {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.4rem;
	}
	.tpl {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.4rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
	}
	.tpl:hover {
		border-color: var(--accent);
	}
	.tpl-cols {
		display: grid;
		gap: 3px;
		height: 1.6rem;
	}
	.tpl-cols span {
		background: var(--accent-soft);
		border: 1px solid var(--accent-rule);
		border-radius: 2px;
	}
	.tpl-label {
		font-size: 0.6875rem;
		color: var(--ink-3);
		line-height: 1.2;
	}
	.preview {
		position: sticky;
		top: 0.5rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.preview-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.devices {
		display: flex;
		padding: 2px;
		border-radius: 999px;
		background: var(--surface-2);
	}
	.dev {
		border: 0;
		border-radius: 999px;
		padding: 0.25rem 0.75rem;
		background: transparent;
		font-weight: 700;
		font-size: 0.8125rem;
		cursor: pointer;
	}
	.dev[aria-pressed='true'] {
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.small {
		min-height: 2rem;
		font-size: 0.8125rem;
	}
	.frame-box {
		position: relative;
		overflow: hidden;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius);
		background: var(--surface-2);
		display: flex;
		justify-content: center;
	}
	.frame-box iframe {
		border: 0;
		transform-origin: top center;
		background: #fff;
		flex: none;
	}
	.palette {
		width: min(44rem, 94vw);
		max-height: 86vh;
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	.palette::backdrop {
		background: rgb(20 16 10 / 0.5);
	}
	.pal-head {
		position: sticky;
		top: 0;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.8rem 1rem;
		background: var(--surface);
		border-bottom: 1px solid var(--rule);
	}
	.pal-head input {
		flex: 1;
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
	}
	.pal-body {
		padding: 0.25rem 1rem 1rem;
	}
	.pal-body ul {
		list-style: none;
		margin: 0.3rem 0 0.6rem;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.35rem;
	}
	.pal-item {
		width: 100%;
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		text-align: left;
		padding: 0.55rem 0.6rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
	}
	.pal-item:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.pal-item > span {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}
	.d {
		font-size: 0.78rem;
		color: var(--ink-3);
	}
	@media (max-width: 1100px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.preview {
			position: static;
		}
	}
	@media (max-width: 560px) {
		.templates,
		.pal-body ul,
		.two {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.pal-body ul {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
