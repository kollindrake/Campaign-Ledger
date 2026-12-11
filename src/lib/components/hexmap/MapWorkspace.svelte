<script lang="ts">
	import { beforeNavigate, goto, replaceState } from '$app/navigation';
	import { onMount } from 'svelte';
	import { deleteMap } from '#lib/hexmap/api';
	import { MapEditor, type Tool } from '#lib/hexmap/editor.svelte';
	import { exportPng } from '#lib/hexmap/render';
	import type { CustomTile, HexMap, TileGroup } from '#lib/types';
	import Icon from '../Icon.svelte';
	import MapCanvas, { type EntryInfo } from './MapCanvas.svelte';
	import NewMapDialog from './NewMapDialog.svelte';
	import PinDialog from './PinDialog.svelte';
	import TileEditorDialog from './TileEditorDialog.svelte';
	import TileGroupsDialog from './TileGroupsDialog.svelte';
	import TileSidebar from './TileSidebar.svelte';
	import ToolPalette from './ToolPalette.svelte';
	import './map-ui.css';

	let {
		slug,
		map,
		maps,
		tiles,
		groups,
		entries,
		canEdit,
		focusPin = null,
		pinEntry = null,
		onPinChange
	}: {
		slug: string;
		map: HexMap;
		maps: { id: string; name: string }[];
		tiles: CustomTile[];
		groups: TileGroup[];
		entries: EntryInfo[];
		canEdit: boolean;
		focusPin?: string | null;
		pinEntry?: string | null;
		onPinChange?: (id: string | null) => void;
	} = $props();

	// The workspace is keyed on the map id by the page, so these props are fixed for its lifetime.
	const ed = new MapEditor(
		(() => map)(),
		(() => tiles)(),
		(() => groups)(),
		(() => canEdit)(),
		(() => slug)()
	);

	let canvas = $state<MapCanvas>()!;
	let newMap = $state<NewMapDialog>()!;
	let pinDialog = $state<PinDialog>()!;
	let tileEditor = $state<TileEditorDialog>()!;
	let groupEditor = $state<TileGroupsDialog>()!;
	let exporting = $state(false);
	let drawerOpen = $state(false);
	let pendingPinEntry = $state<string | null>(null);
	const pendingEntry = $derived(pendingPinEntry ? (entries.find((e) => e.id === pendingPinEntry) ?? null) : null);
	let deleted = false;
	let reloading = false;

	const drawerTabMeta = $derived(
		{
			terrain: { icon: 'hexagon', label: 'Tiles' },
			icon: { icon: 'castle', label: 'Icons' },
			border: { icon: 'border', label: 'Borders' },
			props: { icon: 'sliders', label: 'Map' }
		}[ed.tab]
	);

	let appliedPinEntry: string | null = null;
	$effect(() => {
		const target = canEdit ? (pinEntry ?? null) : null;
		if (target && target !== appliedPinEntry) {
			appliedPinEntry = target;
			pendingPinEntry = target;
			ed.tool = 'pin';
			ed.showPins = true;
		} else if (!target) {
			appliedPinEntry = null;
		}
	});

	function clearPendingPin(resetTool = false) {
		pendingPinEntry = null;
		if (resetTool && ed.canEdit && ed.tool === 'pin') ed.tool = 'brush';
		if (typeof window !== 'undefined') {
			const url = new URL(window.location.href);
			if (url.searchParams.has('pinEntry')) {
				url.searchParams.delete('pinEntry');
				replaceState(`${url.pathname}${url.search}${url.hash}`, {});
			}
		}
	}

	// ---------- saving ----------

	$effect(() => {
		void ed.rev;
		if (!ed.canEdit || ed.status !== 'dirty' || deleted) return;
		const t = setTimeout(() => ed.save(), 1500);
		return () => clearTimeout(t);
	});

	beforeNavigate(() => {
		if (ed.unsaved && !deleted && !reloading) void ed.save();
	});

	onMount(() => {
		const warn = (e: BeforeUnloadEvent) => {
			if (ed.unsaved && !deleted && !reloading) e.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	});

	const statusLabel = $derived(
		{
			saved: 'All changes saved',
			dirty: 'Unsaved changes',
			saving: 'Saving…',
			error: 'Not saved',
			conflict: ed.saveError || 'This map changed elsewhere — reload'
		}[ed.status]
	);

	function doReload() {
		reloading = true;
		location.reload();
	}

	// ---------- actions ----------

	async function switchMap(id: string) {
		if (id === ed.map.id) return;
		if (ed.unsaved) await ed.save();
		const params = new URLSearchParams({ map: id });
		if (pendingPinEntry) params.set('pinEntry', pendingPinEntry);
		goto(`?${params}`);
	}

	async function doExport() {
		exporting = true;
		try {
			const blob = await exportPng(ed.map, ed.index, { grid: ed.showGrid, coords: ed.showCoords, pins: ed.showPins });
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = `${ed.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'map'}.png`;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 5000);
		} catch (e) {
			alert(e instanceof Error ? e.message : 'Export failed.');
		} finally {
			exporting = false;
		}
	}

	async function doDelete() {
		if (!confirm(`Delete “${ed.name}”? Everything painted on it and all its pins will be lost.`)) return;
		try {
			deleted = true;
			await deleteMap(slug, ed.map.id);
			goto(`/c/${slug}/maps`, { invalidateAll: true });
		} catch (e) {
			deleted = false;
			alert(e instanceof Error ? e.message : 'Could not delete the map.');
		}
	}

	// ---------- keyboard ----------

	const keys: Record<string, Tool> = { h: 'pan', b: 'brush', l: 'line', e: 'eraser', i: 'eyedropper', m: 'area', g: 'fill', p: 'pin' };

	function onKeydown(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
		const k = e.key.toLowerCase();
		const mod = e.ctrlKey || e.metaKey;
		if (mod && k === 's') {
			e.preventDefault();
			void ed.save();
		} else if (mod && k === 'z' && ed.canEdit) {
			e.preventDefault();
			if (e.shiftKey) ed.redo();
			else ed.undo();
		} else if (mod && k === 'y' && ed.canEdit) {
			e.preventDefault();
			ed.redo();
		} else if (!mod && !e.altKey) {
			if (k === 'f') canvas.fit();
			else if (k === '+' || k === '=') canvas.zoomBy(1.25);
			else if (k === '-') canvas.zoomBy(0.8);
			else if (ed.canEdit && keys[k]) ed.tool = keys[k];
			else if (ed.canEdit && k === ']') ed.brushSize = Math.min(3, ed.brushSize + 1);
			else if (ed.canEdit && k === '[') ed.brushSize = Math.max(0, ed.brushSize - 1);
			else if (k === 'escape') {
				if (drawerOpen) drawerOpen = false;
				else if (pendingPinEntry) clearPendingPin(true);
				else ed.tool = ed.canEdit ? 'brush' : 'pan';
			}
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="workspace map-ui" class:readonly={!canEdit}>
	<header class="map-top">
		<div class="left">
			<label class="switch">
				<span class="sr">Map</span>
				<select value={ed.map.id} onchange={(e) => switchMap(e.currentTarget.value)} aria-label="Switch map">
					{#each maps as m (m.id)}<option value={m.id}>{m.id === ed.map.id ? ed.name : m.name}</option>{/each}
				</select>
			</label>
			{#if canEdit}
				<button class="top-btn" onclick={() => newMap.open()}><Icon name="plus" size={17} /> New map</button>
			{/if}
		</div>
		<h1 class="title">{ed.name}</h1>
		<div class="right">
			{#if canEdit}
				<span
					class="status status-{ed.status}"
					role={ed.status === 'conflict' || ed.status === 'error' ? 'alert' : 'status'}
					title={ed.saveError || undefined}
				>
					{#if ed.status === 'saved'}<Icon name="check" size={15} />{/if}
					{statusLabel}{#if ed.status === 'error' && ed.saveError}: {ed.saveError}{/if}
				</span>
				{#if ed.status === 'conflict'}
					<button class="top-btn top-btn-alert" onclick={doReload}>Reload</button>
				{:else}
					<button class="top-btn" onclick={() => ed.save()} disabled={ed.status === 'saved' || ed.status === 'saving'}>Save</button>
				{/if}
				<button class="top-btn" onclick={doExport} disabled={exporting}>
					<Icon name="download" size={17} />
					{exporting ? 'Exporting…' : 'PNG'}
				</button>
			{:else}
				<span class="status">View only</span>
			{/if}
		</div>
	</header>

	<div class="body">
		<div class="stage">
			<MapCanvas
				bind:this={canvas}
				{ed}
				{entries}
				{slug}
				{focusPin}
				onEditPin={(id, at) => pinDialog.open(id, at, id ? undefined : pendingPinEntry)}
				onOpenPinChange={onPinChange}
			/>
			{#if pendingEntry}
				<div class="pin-banner" role="status">
					<Icon name="pin" size={16} />
					<span>Click the map to place a pin for <strong>{pendingEntry.name}</strong></span>
					<button type="button" class="pin-banner-cancel" onclick={() => clearPendingPin(true)}>Cancel</button>
				</div>
			{/if}
			<ToolPalette {ed} onFit={() => canvas.fit()} />
			{#if canEdit}
				<button
					type="button"
					class="drawer-toggle"
					aria-expanded={drawerOpen}
					aria-controls="tile-sidebar-drawer"
					aria-label={drawerOpen ? 'Close tile palette' : 'Open tile palette'}
					onclick={() => (drawerOpen = !drawerOpen)}
				>
					<Icon name={drawerTabMeta.icon} size={18} />
					<span>{drawerTabMeta.label}</span>
				</button>
			{/if}
		</div>
		{#if canEdit}
			<div class="drawer-backdrop" class:open={drawerOpen} aria-hidden="true" onclick={() => (drawerOpen = false)}></div>
			<div id="tile-sidebar-drawer" class="sidebar-drawer" class:open={drawerOpen}>
				<TileSidebar
					{ed}
					onEditTiles={() => tileEditor.open()}
					onEditGroups={() => groupEditor.open()}
					onDelete={doDelete}
					onClose={() => (drawerOpen = false)}
				/>
			</div>
		{/if}
	</div>
</div>

{#if canEdit}
	<NewMapDialog bind:this={newMap} {slug} tiles={ed.tiles} onCreated={(id) => goto(`?map=${id}`, { invalidateAll: true })} />
	<PinDialog
		bind:this={pinDialog}
		{ed}
		{entries}
		onSaved={({ isNew }) => {
			if (isNew && pendingPinEntry) clearPendingPin();
		}}
	/>
	<TileEditorDialog bind:this={tileEditor} {ed} />
	<TileGroupsDialog bind:this={groupEditor} {ed} />
{/if}

<style>
	.workspace {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		height: 100%;
		min-height: 0;
	}
	.map-top {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 0.75rem;
		padding: 0.4rem 0.75rem;
		background: color-mix(in srgb, var(--accent) 82%, #0b1630);
		color: #fff;
	}
	.left,
	.right {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.right {
		justify-content: flex-end;
	}
	.title {
		margin: 0;
		font: 600 1.2rem/1.2 var(--font-display);
		text-align: center;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 40vw;
	}
	.switch select {
		max-width: 14rem;
		padding: 0.3rem 0.45rem;
		border: 1px solid rgb(255 255 255 / 0.35);
		background: rgb(255 255 255 / 0.12);
		color: #fff;
		font: 700 0.85rem var(--font-ui);
	}
	.switch option {
		color: var(--ink);
		background: var(--surface);
	}
	.top-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0.6rem;
		border: 1px solid rgb(255 255 255 / 0.4);
		border-radius: 5px;
		background: rgb(255 255 255 / 0.12);
		color: #fff;
		font: 700 0.85rem var(--font-ui);
		cursor: pointer;
		white-space: nowrap;
	}
	.top-btn:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.24);
	}
	.top-btn:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.top-btn-alert {
		border-color: #ffd2c7;
		background: rgb(255 210 199 / 0.22);
	}
	.top-btn-alert:hover:not(:disabled) {
		background: rgb(255 210 199 / 0.34);
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.82rem;
		opacity: 0.92;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 22rem;
	}
	.status-error,
	.status-conflict {
		color: #ffd2c7;
		font-weight: 700;
		opacity: 1;
	}
	.status-conflict {
		max-width: 28rem;
	}
	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 15.5rem;
		min-height: 0;
	}
	.readonly .body {
		grid-template-columns: minmax(0, 1fr);
	}
	.stage {
		position: relative;
		min-width: 0;
		min-height: 0;
	}
	.drawer-toggle,
	.drawer-backdrop {
		display: none;
	}
	.sidebar-drawer {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.pin-banner {
		position: absolute;
		z-index: 5;
		top: 0.75rem;
		left: 50%;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		max-width: calc(100% - 1.5rem);
		padding: 0.45rem 0.65rem 0.45rem 0.8rem;
		border-radius: 999px;
		background: var(--surface);
		color: var(--ink);
		border: 1px solid var(--rule-strong);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
		font-size: 0.875rem;
	}
	.pin-banner :global(svg) {
		flex: none;
		color: var(--accent);
	}
	.pin-banner span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pin-banner-cancel {
		flex: none;
		padding: 0.2rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: 999px;
		background: transparent;
		color: var(--ink-2);
		font: 700 0.8rem var(--font-ui);
		cursor: pointer;
	}
	.pin-banner-cancel:hover {
		background: var(--paper);
		color: var(--ink);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (max-width: 860px) {
		.map-top {
			grid-template-columns: 1fr auto;
		}
		.title {
			grid-row: 1;
			grid-column: 1 / -1;
			max-width: none;
		}
		.body {
			position: relative;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr);
			overflow: hidden;
		}
		.status:not(.status-conflict) {
			display: none;
		}
		.drawer-toggle {
			display: inline-flex;
			align-items: center;
			gap: 0.4rem;
			position: absolute;
			z-index: 5;
			right: 0.75rem;
			bottom: 0.75rem;
			height: 2.75rem;
			padding: 0 0.9rem;
			border: 0;
			border-radius: 999px;
			background: #fff;
			color: #1d1a16;
			font: 700 0.88rem/1 var(--font-ui);
			box-shadow: 0 4px 16px rgb(0 0 0 / 0.35);
			cursor: pointer;
		}
		.drawer-toggle:hover {
			background: #ece8f7;
		}
		.drawer-toggle:focus-visible {
			outline: 2px solid #2c1f63;
			outline-offset: 2px;
		}
		.drawer-backdrop {
			display: block;
			position: absolute;
			inset: 0;
			z-index: 8;
			background: rgb(10 12 18 / 0.45);
			opacity: 0;
			pointer-events: none;
			transition: opacity 200ms ease;
		}
		.drawer-backdrop.open {
			opacity: 1;
			pointer-events: auto;
		}
		.sidebar-drawer {
			position: absolute;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 9;
			height: min(64%, 28rem);
			border-radius: 14px 14px 0 0;
			box-shadow: 0 -8px 28px rgb(0 0 0 / 0.35);
			transform: translateY(100%);
			visibility: hidden;
			pointer-events: none;
			transition:
				transform 200ms ease,
				visibility 0s linear 200ms;
		}
		.sidebar-drawer.open {
			transform: translateY(0);
			visibility: visible;
			pointer-events: auto;
			transition:
				transform 200ms ease,
				visibility 0s;
		}
		.pin-banner {
			left: 6.5rem;
			right: 0.75rem;
			transform: none;
			max-width: none;
		}
	}
</style>
