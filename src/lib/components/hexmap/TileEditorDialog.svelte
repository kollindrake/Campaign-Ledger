<script lang="ts">
	import { saveTiles, deleteTiles, type TileDraft } from '#lib/hexmap/api';
	import type { MapEditor } from '#lib/hexmap/editor.svelte';
	import { cropToDataUrl, loadImageFile, regionIsEmpty } from '#lib/hexmap/images';
	import { resolveCustom, type ResolvedTile } from '#lib/hexmap/tiles';
	import type { CustomTile, TileLayer } from '#lib/types';
	import Icon from '../Icon.svelte';
	import HexSwatch from './HexSwatch.svelte';

	let { ed }: { ed: MapEditor } = $props();

	let dialog: HTMLDialogElement;
	let layer = $state<TileLayer>('terrain');
	let view = $state<'list' | 'single' | 'sheet'>('list');
	let busy = $state(false);
	let message = $state('');
	let error = $state('');

	export function open() {
		layer = ed.tab === 'icon' ? 'icon' : 'terrain';
		view = 'list';
		message = '';
		error = '';
		dialog.showModal();
	}

	const layerName = $derived(layer === 'icon' ? 'location icon' : 'geography tile');
	const mine = $derived(ed.tiles.filter((t) => t.layer === layer));
	const groups = $derived(ed.groups.filter((g) => g.layer === layer));
	const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? 'Ungrouped';

	// ---------- single tile ----------

	let editing = $state<CustomTile | null>(null);
	let name = $state('');
	let color = $state('#8cc152');
	let image = $state<string | undefined>(undefined);
	let mode = $state<'texture' | 'icon'>('texture');
	let groupId = $state<string>('');

	function startSingle(t?: CustomTile) {
		editing = t ?? null;
		name = t?.name ?? '';
		color = t?.color ?? (layer === 'icon' ? '#2a241d' : '#8cc152');
		image = t?.image;
		mode = t?.mode ?? (layer === 'icon' ? 'icon' : 'texture');
		groupId = t?.groupId ?? '';
		error = '';
		message = '';
		view = 'single';
	}

	const singlePreview = $derived<ResolvedTile>(
		resolveCustom({ id: 'preview', campaignId: '', layer, name: name || 'Preview', color, image, mode, groupId: null })
	);

	async function onSingleFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		error = '';
		try {
			const img = await loadImageFile(file);
			image = cropToDataUrl(img, 0, 0, img.naturalWidth, img.naturalHeight);
			if (!name) name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
		} catch (err) {
			error = (err as Error).message;
		}
	}

	async function saveSingle(e: SubmitEvent) {
		e.preventDefault();
		if (!name.trim()) {
			error = 'Give the tile a name.';
			return;
		}
		if (layer === 'icon' && !image) {
			error = 'Location icons need an image.';
			return;
		}
		busy = true;
		error = '';
		try {
			const [saved] = await saveTiles(ed.slug, [{ id: editing?.id, name: name.trim(), layer, color, image: image ?? '', mode, groupId: groupId || null }]);
			ed.setTiles(editing ? ed.tiles.map((t) => (t.id === saved.id ? saved : t)) : [...ed.tiles, saved]);
			if (layer === 'icon') ed.iconTile = saved.id;
			else ed.terrainTile = saved.id;
			message = editing ? `Updated “${saved.name}”.` : `Added “${saved.name}” and selected it.`;
			view = 'list';
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}

	async function remove(t: CustomTile) {
		if (!confirm(`Delete “${t.name}”? It will be removed from every map in this campaign.`)) return;
		busy = true;
		error = '';
		try {
			await deleteTiles(ed.slug, [t.id]);
			ed.setTiles(ed.tiles.filter((x) => x.id !== t.id));
			message = `Deleted “${t.name}”.`;
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}

	// ---------- tilesheet ----------

	let sheet = $state<HTMLImageElement | null>(null);
	let sheetName = $state('');
	let rows = $state(4);
	let cols = $state(4);
	let cellW = $state(64);
	let cellH = $state(64);
	let padding = $state(0);
	let spacing = $state(0);
	let start = $state(0);
	let count = $state(16);
	let sheetMode = $state<'texture' | 'icon'>('texture');
	let prefix = $state('');
	let sheetGroup = $state('');
	let skipEmpty = $state(true);
	let progress = $state(0);
	let previewCanvas = $state<HTMLCanvasElement>();

	function startSheet() {
		error = '';
		message = '';
		sheetMode = layer === 'icon' ? 'icon' : 'texture';
		view = 'sheet';
	}

	async function onSheetFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		error = '';
		try {
			const img = await loadImageFile(file);
			sheet = img;
			sheetName = file.name;
			prefix = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 40);
			cellW = Math.max(1, Math.floor(img.naturalWidth / cols));
			cellH = Math.max(1, Math.floor(img.naturalHeight / rows));
			count = rows * cols;
		} catch (err) {
			error = (err as Error).message;
		}
	}

	function autoCells() {
		if (!sheet) return;
		cellW = Math.max(1, Math.floor((sheet.naturalWidth - padding * 2 - spacing * (cols - 1)) / cols));
		cellH = Math.max(1, Math.floor((sheet.naturalHeight - padding * 2 - spacing * (rows - 1)) / rows));
		count = Math.max(0, rows * cols - start);
	}

	const total = $derived(Math.max(0, rows * cols));
	const sheetValid = $derived(
		!!sheet &&
			[rows, cols, cellW, cellH].every((n) => Number.isInteger(n) && n >= 1) &&
			[padding, spacing, start].every((n) => Number.isInteger(n) && n >= 0) &&
			Number.isInteger(count) &&
			count >= 1 &&
			start < total
	);
	const picked = $derived(sheetValid ? Math.min(count, total - start) : 0);

	function cellRect(i: number) {
		const c = i % cols;
		const r = Math.floor(i / cols);
		return { x: padding + c * (cellW + spacing), y: padding + r * (cellH + spacing), w: cellW, h: cellH };
	}

	$effect(() => {
		const cv = previewCanvas;
		void [rows, cols, cellW, cellH, padding, spacing, start, count];
		if (!cv || !sheet) return;
		const maxW = 460;
		const k = Math.min(1, maxW / sheet.naturalWidth, 300 / sheet.naturalHeight) || 1;
		cv.width = Math.round(sheet.naturalWidth * k);
		cv.height = Math.round(sheet.naturalHeight * k);
		const ctx = cv.getContext('2d')!;
		ctx.clearRect(0, 0, cv.width, cv.height);
		ctx.drawImage(sheet, 0, 0, cv.width, cv.height);
		ctx.lineWidth = 1.5;
		for (let i = 0; i < total; i++) {
			const r = cellRect(i);
			const on = sheetValid && i >= start && i < start + picked;
			ctx.fillStyle = on ? 'rgba(31,138,46,0.18)' : 'rgba(0,0,0,0.35)';
			ctx.strokeStyle = on ? '#1f8a2e' : 'rgba(255,255,255,0.6)';
			ctx.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
			ctx.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
		}
	});

	async function importSheet(e: SubmitEvent) {
		e.preventDefault();
		if (!sheet || !sheetValid) return;
		busy = true;
		error = '';
		progress = 0;
		try {
			const drafts: TileDraft[] = [];
			for (let i = start; i < start + picked; i++) {
				const r = cellRect(i);
				if (r.x + r.w > sheet.naturalWidth || r.y + r.h > sheet.naturalHeight) continue;
				if (skipEmpty && regionIsEmpty(sheet, r.x, r.y, r.w, r.h)) continue;
				drafts.push({
					name: `${prefix.trim() || 'Tile'} ${i + 1}`.slice(0, 60),
					layer,
					color: layer === 'icon' ? '#2a241d' : '#9a9a9a',
					image: cropToDataUrl(sheet, r.x, r.y, r.w, r.h),
					mode: sheetMode,
					groupId: sheetGroup || null
				});
			}
			if (!drafts.length) throw new Error('No cells to import. Check the grid settings: every selected cell falls outside the image or is empty.');
			const saved = await saveTiles(ed.slug, drafts, (n) => (progress = n));
			ed.setTiles([...ed.tiles, ...saved]);
			message = `Imported ${saved.length} ${saved.length === 1 ? 'tile' : 'tiles'} from ${sheetName}.`;
			view = 'list';
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<dialog bind:this={dialog} class="map-dialog wide" aria-labelledby="tile-ed-title">
	<header>
		<h2 id="tile-ed-title">Edit {layer === 'icon' ? 'location icons' : 'geography tiles'}</h2>
		<button class="x" onclick={() => dialog.close()} aria-label="Close"><Icon name="close" /></button>
	</header>

	<div class="seg" role="tablist" aria-label="Tile editor">
		<button role="tab" aria-selected={view === 'list'} onclick={() => (view = 'list')}>Your tiles ({mine.length})</button>
		<button role="tab" aria-selected={view === 'single'} onclick={() => startSingle()}>{editing && view === 'single' ? 'Edit tile' : 'New tile'}</button>
		<button role="tab" aria-selected={view === 'sheet'} onclick={startSheet}>Import tilesheet</button>
	</div>

	{#if message}<p class="ok" role="status">{message}</p>{/if}
	{#if error}<p class="err" role="alert">{error}</p>{/if}

	{#if view === 'list'}
		{#if mine.length}
			<ul class="tile-list">
				{#each mine as t (t.id)}
					<li>
						<HexSwatch tile={resolveCustom(t)} size={42} />
						<div class="meta">
							<strong>{t.name}</strong>
							<span>{t.mode === 'icon' ? 'Icon' : 'Texture'} · {groupName(t.groupId)}</span>
						</div>
						<button class="mini-btn" onclick={() => startSingle(t)} disabled={busy}><Icon name="edit" size={15} /> Edit</button>
						<button class="mini-btn danger" onclick={() => remove(t)} disabled={busy} aria-label="Delete {t.name}"><Icon name="trash" size={15} /></button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">No custom {layerName}s yet. Add one at a time, or slice a whole tilesheet at once.</p>
		{/if}
		<div class="actions">
			<button class="btn" onclick={() => startSingle()}><Icon name="plus" size={16} /> New tile</button>
			<button class="btn" onclick={startSheet}><Icon name="grid" size={16} /> Import tilesheet</button>
		</div>
	{:else if view === 'single'}
		<form class="single" onsubmit={saveSingle}>
			<div class="preview"><HexSwatch tile={singlePreview} size={110} /></div>
			<div class="fields">
				<label class="f"><span>Name</span><input type="text" bind:value={name} maxlength="60" required /></label>
				{#if layer === 'terrain'}
					<label class="f row"><span>Colour</span><input type="color" bind:value={color} /></label>
				{/if}
				<label class="f">
					<span>Image {layer === 'terrain' ? '(optional)' : ''}</span>
					<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" onchange={onSingleFile} />
				</label>
				{#if image}
					<button type="button" class="mini-btn" onclick={() => (image = undefined)}>Remove image</button>
				{/if}
				<fieldset class="f">
					<legend>Draw the image as</legend>
					<label class="radio"><input type="radio" bind:group={mode} value="texture" /> Texture — fills the whole hex</label>
					<label class="radio"><input type="radio" bind:group={mode} value="icon" /> Icon — centred{layer === 'terrain' ? ' on the colour' : ''}</label>
				</fieldset>
				<label class="f">
					<span>Group</span>
					<select bind:value={groupId}>
						<option value="">Ungrouped</option>
						{#each groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
					</select>
				</label>
			</div>
			<div class="actions">
				<button type="button" class="btn ghost" onclick={() => (view = 'list')}>Cancel</button>
				<button class="btn primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add tile'}</button>
			</div>
		</form>
	{:else}
		<form class="sheet" onsubmit={importSheet}>
			<label class="f">
				<span>Tilesheet image</span>
				<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" onchange={onSheetFile} />
			</label>
			{#if sheet}
				<p class="hint">{sheetName}: {sheet.naturalWidth} × {sheet.naturalHeight} px. Green cells will be imported.</p>
				<canvas bind:this={previewCanvas} class="sheet-preview" aria-label="Tilesheet preview with grid"></canvas>
			{/if}
			<div class="grid-fields">
				<label class="f"><span>Rows</span><input type="number" min="1" max="64" bind:value={rows} /></label>
				<label class="f"><span>Columns</span><input type="number" min="1" max="64" bind:value={cols} /></label>
				<label class="f"><span>Cell width</span><input type="number" min="1" bind:value={cellW} /></label>
				<label class="f"><span>Cell height</span><input type="number" min="1" bind:value={cellH} /></label>
				<label class="f"><span>Padding</span><input type="number" min="0" bind:value={padding} /></label>
				<label class="f"><span>Spacing</span><input type="number" min="0" bind:value={spacing} /></label>
				<label class="f"><span>Start at cell</span><input type="number" min="0" bind:value={start} /></label>
				<label class="f"><span>How many</span><input type="number" min="1" bind:value={count} /></label>
			</div>
			<button type="button" class="mini-btn" onclick={autoCells} disabled={!sheet}>Fit cells to image</button>
			<div class="grid-fields two">
				<label class="f"><span>Name prefix</span><input type="text" bind:value={prefix} maxlength="40" /></label>
				<label class="f">
					<span>Group</span>
					<select bind:value={sheetGroup}>
						<option value="">Ungrouped</option>
						{#each groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
					</select>
				</label>
			</div>
			<fieldset class="f">
				<legend>Draw each cell as</legend>
				<label class="radio"><input type="radio" bind:group={sheetMode} value="texture" /> Texture — fills the whole hex</label>
				<label class="radio"><input type="radio" bind:group={sheetMode} value="icon" /> Icon — centred</label>
			</fieldset>
			<label class="radio"><input type="checkbox" bind:checked={skipEmpty} /> Skip empty (transparent) cells</label>
			{#if sheet && !sheetValid}
				<p class="err" role="alert">Check the grid: sizes must be whole numbers, and the start cell must be inside the {total}-cell grid.</p>
			{/if}
			<div class="actions">
				<button type="button" class="btn ghost" onclick={() => (view = 'list')}>Cancel</button>
				<button class="btn primary" disabled={busy || !sheetValid}>
					{busy ? `Importing… ${progress}/${picked}` : `Import ${picked} ${picked === 1 ? 'tile' : 'tiles'}`}
				</button>
			</div>
		</form>
	{/if}
</dialog>

<style>
	.wide {
		width: min(36rem, 94vw);
	}
	.seg {
		display: flex;
		gap: 0.25rem;
		margin-bottom: 0.75rem;
		border-bottom: 1px solid var(--rule);
	}
	.seg button {
		padding: 0.45rem 0.7rem;
		border: 0;
		border-bottom: 3px solid transparent;
		background: none;
		color: var(--ink-2);
		font: 700 0.88rem var(--font-ui);
		cursor: pointer;
	}
	.seg button[aria-selected='true'] {
		color: var(--accent);
		border-bottom-color: var(--accent);
	}
	.tile-list {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 22rem;
		overflow-y: auto;
	}
	.tile-list li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.35rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.meta {
		flex: 1;
		display: grid;
		min-width: 0;
	}
	.meta span {
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	.single {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1rem;
	}
	.single .actions {
		grid-column: 1 / -1;
	}
	.preview {
		display: grid;
		place-items: start center;
		padding-top: 0.5rem;
	}
	.fields {
		display: grid;
		gap: 0.6rem;
		align-content: start;
	}
	.sheet {
		display: grid;
		gap: 0.6rem;
	}
	.sheet-preview {
		max-width: 100%;
		border: 1px solid var(--rule-strong);
		background: repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 16px 16px;
		justify-self: start;
	}
	.grid-fields {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.5rem;
	}
	.grid-fields.two {
		grid-template-columns: 1fr 1fr;
	}
	@media (max-width: 560px) {
		.grid-fields {
			grid-template-columns: 1fr 1fr;
		}
		.single {
			grid-template-columns: 1fr;
		}
	}
</style>
