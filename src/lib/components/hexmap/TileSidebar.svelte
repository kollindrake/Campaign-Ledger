<script lang="ts">
	import type { MapEditor, SidebarTab } from '#lib/hexmap/editor.svelte';
	import { BORDER_COLORS, BUILTIN_GROUPS, BUILTIN_TILES, resolveCustom, type ResolvedTile } from '#lib/hexmap/tiles';
	import Icon from '../Icon.svelte';
	import HexSwatch from './HexSwatch.svelte';

	let {
		ed,
		onEditTiles,
		onEditGroups,
		onDelete,
		onClose
	}: { ed: MapEditor; onEditTiles: () => void; onEditGroups: () => void; onDelete: () => void; onClose?: () => void } = $props();

	const tabs: { id: SidebarTab; icon: string; label: string }[] = [
		{ id: 'terrain', icon: 'hexagon', label: 'Geography tiles' },
		{ id: 'icon', icon: 'castle', label: 'Location icons' },
		{ id: 'border', icon: 'border', label: 'Borders' },
		{ id: 'props', icon: 'sliders', label: 'Map properties' }
	];

	let collapsed = $state<Record<string, boolean>>({});

	const sections = $derived.by(() => {
		const layer = ed.tab === 'icon' ? 'icon' : 'terrain';
		const custom = ed.tiles.filter((t) => t.layer === layer).map(resolveCustom);
		const out: { id: string; name: string; tiles: ResolvedTile[]; custom: boolean }[] = [];
		for (const g of BUILTIN_GROUPS.filter((g) => g.layer === layer)) {
			out.push({ id: g.id, name: g.name, tiles: BUILTIN_TILES.filter((t) => t.groupId === g.id), custom: false });
		}
		for (const g of ed.groups.filter((g) => g.layer === layer)) {
			out.push({ id: g.id, name: g.name, tiles: custom.filter((t) => t.groupId === g.id), custom: true });
		}
		const loose = custom.filter((t) => !t.groupId || !ed.groups.some((g) => g.id === t.groupId));
		if (loose.length) out.push({ id: 'ungrouped', name: 'Custom tiles', tiles: loose, custom: true });
		return out;
	});

	const selected = $derived(ed.tab === 'icon' ? ed.iconTile : ed.terrainTile);
	function choose(id: string) {
		if (ed.tab === 'icon') ed.iconTile = id;
		else ed.terrainTile = id;
		if (ed.tool === 'eyedropper' || ed.tool === 'pan' || ed.tool === 'pin') ed.tool = 'brush';
	}

	// map properties -------------------------------------------------------
	let nameDraft = $state('');
	let colsDraft = $state(0);
	let rowsDraft = $state(0);
	$effect.pre(() => {
		// start from, and follow undo/redo of, the map's own values
		nameDraft = ed.name;
	});
	$effect.pre(() => {
		colsDraft = ed.cols;
		rowsDraft = ed.rows;
	});
	const terrainTiles = $derived([...BUILTIN_TILES.filter((t) => t.layer === 'terrain'), ...ed.tiles.filter((t) => t.layer === 'terrain').map(resolveCustom)]);
	const sizeValid = $derived(Number.isInteger(colsDraft) && Number.isInteger(rowsDraft) && colsDraft >= 3 && rowsDraft >= 3 && colsDraft <= 80 && rowsDraft <= 80);
	const shrinking = $derived(sizeValid && (colsDraft < ed.cols || rowsDraft < ed.rows));
	const stats = $derived.by(() => {
		void ed.rev;
		return { painted: Object.keys(ed.map.cells).length, icons: Object.keys(ed.map.icons).length, borders: ed.map.borders.length, pins: ed.map.pins.length };
	});
</script>

<aside class="tile-sidebar" aria-label="Map palette">
	<div class="tabs" role="tablist" aria-label="Palette">
		{#each tabs as t (t.id)}
			<button
				type="button"
				role="tab"
				id="tab-{t.id}"
				aria-selected={ed.tab === t.id}
				aria-controls="panel"
				title={t.label}
				aria-label={t.label}
				onclick={() => ed.setTab(t.id)}
			>
				<Icon name={t.icon} size={19} />
			</button>
		{/each}
		{#if onClose}
			<button type="button" class="drawer-close" onclick={onClose} aria-label="Close tile palette" title="Close">
				<Icon name="close" size={18} />
			</button>
		{/if}
	</div>

	<div class="panel" id="panel" role="tabpanel" aria-labelledby="tab-{ed.tab}">
		{#if ed.tab === 'terrain' || ed.tab === 'icon'}
			<h2 class="panel-title">{ed.tab === 'icon' ? 'Location icons' : 'Geography tiles'}</h2>
			<div class="edit-row">
				<button class="mini-btn" onclick={onEditGroups}>Edit Tile Groups</button>
				<button class="mini-btn" onclick={onEditTiles}>Edit Tiles</button>
			</div>
			{#each sections as sec (sec.id)}
				{#if sec.tiles.length || sec.custom}
					<section class="group">
						<h3>
							<button class="group-head" aria-expanded={!collapsed[sec.id]} onclick={() => (collapsed[sec.id] = !collapsed[sec.id])}>
								<span class="chev" class:open={!collapsed[sec.id]}><Icon name="chevron" size={14} /></span>
								{sec.name}
								<span class="count">{sec.tiles.length}</span>
							</button>
						</h3>
						{#if !collapsed[sec.id]}
							{#if sec.tiles.length}
								<div class="swatches">
									{#each sec.tiles as t (t.id)}
										<button class="swatch" class:selected={selected === t.id} aria-pressed={selected === t.id} title={t.name} aria-label={t.name} onclick={() => choose(t.id)}>
											<HexSwatch tile={t} size={58} />
										</button>
									{/each}
								</div>
							{:else}
								<p class="hint">No tiles in this group yet. Use Edit Tiles to add some.</p>
							{/if}
						{/if}
					</section>
				{/if}
			{/each}
			{#if ed.tab === 'icon'}
				<p class="hint">Icons sit on top of terrain. Use the Eraser to remove an icon and keep the terrain.</p>
			{/if}
		{:else if ed.tab === 'border'}
			<h2 class="panel-title">Borders</h2>
			<p class="hint">Use the Brush near the edge of a hex to draw a border along it. The Eraser removes borders.</p>
			<div class="colors" role="radiogroup" aria-label="Border colour">
				{#each BORDER_COLORS as b (b.color)}
					<button
						role="radio"
						aria-checked={ed.borderColor === b.color}
						class="color"
						class:selected={ed.borderColor === b.color}
						style="--c:{b.color}"
						title={b.name}
						aria-label={b.name}
						onclick={() => {
							ed.borderColor = b.color;
							if (ed.tool !== 'eraser') ed.tool = 'brush';
						}}
					></button>
				{/each}
			</div>
			<label class="field inline">
				<span>Custom colour</span>
				<input type="color" bind:value={ed.borderColor} />
			</label>
			<p class="hint">{stats.borders} border {stats.borders === 1 ? 'segment' : 'segments'} on this map.</p>
		{:else}
			<h2 class="panel-title">Map properties</h2>
			<form
				class="props"
				onsubmit={(e) => {
					e.preventDefault();
					const n = nameDraft.trim();
					if (n) ed.rename(n.slice(0, 80));
				}}
			>
				<label class="field">
					<span>Name</span>
					<input type="text" bind:value={nameDraft} maxlength="80" required onblur={() => nameDraft.trim() && nameDraft.trim() !== ed.name && ed.rename(nameDraft.trim())} />
				</label>
			</form>
			<fieldset class="field">
				<legend>Size in hexes</legend>
				<div class="size-row">
					<label><span>Columns</span><input type="number" min="3" max="80" bind:value={colsDraft} /></label>
					<label><span>Rows</span><input type="number" min="3" max="80" bind:value={rowsDraft} /></label>
				</div>
				{#if !sizeValid}
					<p class="error" role="alert">Use whole numbers from 3 to 80.</p>
				{:else if shrinking}
					<p class="hint warn">Shrinking removes anything painted outside the new edge. You can undo it.</p>
				{/if}
				<button class="mini-btn" disabled={!sizeValid || (colsDraft === ed.cols && rowsDraft === ed.rows)} onclick={() => ed.resize(colsDraft, rowsDraft)}>Apply size</button>
			</fieldset>
			<label class="field">
				<span>Default tile</span>
				<select value={ed.defaultTile} onchange={(e) => ed.setDefaultTile(e.currentTarget.value)}>
					{#each terrainTiles as t (t.id)}
						<option value={t.id}>{t.name}</option>
					{/each}
				</select>
				<small>Unpainted hexes show this tile.</small>
			</label>
			<dl class="stats">
				<div><dt>Painted hexes</dt><dd>{stats.painted}</dd></div>
				<div><dt>Location icons</dt><dd>{stats.icons}</dd></div>
				<div><dt>Border segments</dt><dd>{stats.borders}</dd></div>
				<div><dt>Pins</dt><dd>{stats.pins}</dd></div>
			</dl>
			<button class="mini-btn danger" onclick={onDelete}><Icon name="trash" size={15} /> Delete this map</button>
		{/if}
	</div>
</aside>

<style>
	.tile-sidebar {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		background: var(--surface);
		border-left: 1px solid var(--rule);
	}
	.tabs {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0.35rem 0.45rem;
		border-bottom: 1px solid var(--rule);
		background: var(--surface-2);
	}
	.tabs .drawer-close {
		display: none;
		margin-left: auto;
	}
	.tabs button {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.2rem;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--ink-2);
		cursor: pointer;
	}
	.tabs button:hover {
		background: var(--surface-3);
	}
	.tabs button[aria-selected='true'] {
		background: var(--surface);
		color: var(--accent);
		box-shadow: var(--ring);
	}
	.panel {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0.6rem 0.7rem 1.5rem;
	}
	.panel-title {
		margin: 0 0 0.5rem;
		font: 600 1rem/1.2 var(--font-display);
	}
	.edit-row {
		display: flex;
		gap: 0.35rem;
		margin-bottom: 0.6rem;
	}
	.mini-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: 5px;
		background: var(--control);
		color: var(--ink);
		font: 700 0.8rem/1.2 var(--font-ui);
		cursor: pointer;
	}
	.mini-btn:hover:not(:disabled) {
		background: var(--control-hover);
	}
	.mini-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.mini-btn.danger {
		color: var(--hidden);
		margin-top: 1rem;
	}
	.group h3 {
		margin: 0.4rem 0 0.25rem;
	}
	.group-head {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		width: 100%;
		padding: 0.25rem 0.1rem;
		border: 0;
		background: none;
		color: var(--ink-2);
		font: 700 0.78rem/1 var(--font-ui);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		cursor: pointer;
	}
	.chev {
		display: inline-grid;
		transition: transform 120ms ease;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.count {
		margin-left: auto;
		color: var(--ink-3);
		font-weight: 400;
	}
	.swatches {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.25rem;
	}
	.swatch {
		display: grid;
		place-items: center;
		aspect-ratio: 1 / 0.92;
		padding: 0;
		border: 3px solid transparent;
		border-radius: 4px;
		background: var(--paper);
		cursor: pointer;
	}
	.swatch:hover {
		background: var(--surface-2);
	}
	.swatch.selected {
		border-color: #1f8a2e;
		background: color-mix(in srgb, #1f8a2e 10%, var(--paper));
	}
	.swatch :global(svg) {
		width: 88%;
		height: auto;
	}
	.hint {
		margin: 0.35rem 0;
		color: var(--ink-3);
		font-size: 0.82rem;
	}
	.hint.warn {
		color: var(--hidden);
	}
	.error {
		margin: 0.3rem 0;
		color: var(--hidden);
		font-size: 0.82rem;
		font-weight: 700;
	}
	.colors {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.4rem;
		margin: 0.6rem 0;
	}
	.color {
		aspect-ratio: 1;
		border: 2px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--c);
		cursor: pointer;
	}
	.color.selected {
		border: 3px solid #1f8a2e;
		box-shadow: 0 0 0 2px var(--surface) inset;
	}
	.field {
		display: grid;
		gap: 0.25rem;
		margin: 0 0 0.75rem;
		padding: 0;
		border: 0;
		font-size: 0.85rem;
	}
	.field > span,
	.field legend,
	.size-row span {
		font-weight: 700;
		color: var(--ink-2);
	}
	.field.inline {
		grid-template-columns: 1fr auto;
		align-items: center;
	}
	.field small {
		color: var(--ink-3);
	}
	.field input[type='text'],
	.field select,
	.size-row input {
		width: 100%;
		padding: 0.35rem 0.45rem;
		border: 1px solid var(--rule-strong);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
	}
	.size-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
		margin-bottom: 0.4rem;
	}
	.size-row label {
		display: grid;
		gap: 0.2rem;
	}
	.stats {
		display: grid;
		gap: 0.2rem;
		margin: 0.5rem 0 0;
		font-size: 0.85rem;
	}
	.stats div {
		display: flex;
		justify-content: space-between;
		border-bottom: 1px dotted var(--rule);
		padding: 0.15rem 0;
	}
	.stats dt {
		color: var(--ink-3);
	}
	.stats dd {
		margin: 0;
		font-weight: 700;
	}
	@media (max-width: 860px) {
		.tile-sidebar {
			height: 100%;
			border-left: 0;
			border-top: 1px solid var(--rule-strong);
			border-radius: 14px 14px 0 0;
			overflow: hidden;
		}
		.tabs .drawer-close {
			display: grid;
		}
		.panel {
			padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
		}
		.swatches {
			grid-template-columns: repeat(auto-fill, minmax(4.2rem, 1fr));
		}
	}
</style>
