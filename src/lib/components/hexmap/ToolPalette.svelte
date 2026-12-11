<script lang="ts">
	import { onMount } from 'svelte';
	import type { MapEditor, Tool } from '#lib/hexmap/editor.svelte';
	import Icon from '../Icon.svelte';

	let { ed, onFit }: { ed: MapEditor; onFit: () => void } = $props();

	let collapsed = $state(false);

	onMount(() => {
		if (window.matchMedia('(max-width: 860px)').matches) collapsed = true;
	});

	const tools: { tool: Tool; icon: string; label: string; key: string }[] = [
		{ tool: 'brush', icon: 'brush', label: 'Brush', key: 'B' },
		{ tool: 'line', icon: 'line', label: 'Line / path', key: 'L' },
		{ tool: 'eraser', icon: 'eraser', label: 'Eraser', key: 'E' },
		{ tool: 'eyedropper', icon: 'eyedropper', label: 'Eyedropper', key: 'I' },
		{ tool: 'area', icon: 'marquee', label: 'Area fill (hold Alt to clear)', key: 'M' },
		{ tool: 'fill', icon: 'bucket', label: 'Flood fill', key: 'G' },
		{ tool: 'pin', icon: 'pin', label: 'Place pin', key: 'P' }
	];

	const activeTool = $derived(
		ed.tool === 'pan' ? { icon: 'hand', label: 'Pan' } : (tools.find((t) => t.tool === ed.tool) ?? { icon: 'brush', label: 'Brush' })
	);
</script>

<div class="palette" class:collapsed role="toolbar" aria-label="Map tools" aria-orientation="vertical">
	{#if collapsed}
		<button
			type="button"
			class="tool on"
			aria-expanded="false"
			title="Expand map tools ({activeTool.label})"
			aria-label="Expand map tools (current: {activeTool.label})"
			onclick={() => (collapsed = false)}
		>
			<Icon name={activeTool.icon} size={18} />
		</button>
	{:else}
		<button
			type="button"
			class="collapse-btn"
			aria-expanded="true"
			title="Collapse map tools"
			aria-label="Collapse map tools"
			onclick={() => (collapsed = true)}
		>
			<span class="collapse-chev"><Icon name="chevron" size={14} /></span>
			<span>Tools</span>
		</button>
		<button type="button" class="tool" class:on={ed.tool === 'pan'} aria-pressed={ed.tool === 'pan'} title="Pan (H)" aria-label="Pan" onclick={() => (ed.tool = 'pan')}>
			<Icon name="hand" size={18} />
		</button>
		<button type="button" class="tool" title="Recenter and fit (F)" aria-label="Recenter and fit" onclick={onFit}>
			<Icon name="target" size={18} />
		</button>
		{#if ed.canEdit}
			{#each tools as t (t.tool)}
				<button type="button" class="tool" class:on={ed.tool === t.tool} aria-pressed={ed.tool === t.tool} title="{t.label} ({t.key})" aria-label={t.label} onclick={() => (ed.tool = t.tool)}>
					<Icon name={t.icon} size={18} />
				</button>
			{/each}
			<button
				type="button"
				class="tool size"
				title="Brush size (click to change)"
				aria-label="Brush size {ed.brushSize + 1}"
				onclick={() => (ed.brushSize = (ed.brushSize + 1) % 4)}
			>
				<span>{ed.brushSize * 2 + 1}</span>
			</button>
			<button type="button" class="tool" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!ed.undoCount} onclick={() => ed.undo()}>
				<Icon name="undo" size={18} />
			</button>
			<button type="button" class="tool" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!ed.redoCount} onclick={() => ed.redo()}>
				<Icon name="redo" size={18} />
			</button>
		{/if}
	{/if}
</div>

<div class="minibar" role="toolbar" aria-label="Map display">
	<button
		class="tool"
		class:off={!ed.showPins}
		aria-pressed={ed.showPins}
		title={ed.showPins ? 'Hide pins' : 'Show pins'}
		aria-label="Show pins"
		onclick={() => (ed.showPins = !ed.showPins)}
	>
		<Icon name={ed.showPins ? 'pin' : 'pin-off'} size={18} />
	</button>
	{#if ed.canEdit}
		<button
			class="tool"
			aria-pressed={ed.pinsLocked}
			title={ed.pinsLocked ? 'Pins locked — click to allow dragging' : 'Pins can be dragged — click to lock'}
			aria-label="Lock pins"
			onclick={() => (ed.pinsLocked = !ed.pinsLocked)}
		>
			<Icon name={ed.pinsLocked ? 'lock' : 'unlock'} size={18} />
		</button>
	{/if}
	<button class="tool" class:off={!ed.showGrid} aria-pressed={ed.showGrid} title="Hex outlines" aria-label="Hex outlines" onclick={() => (ed.showGrid = !ed.showGrid)}>
		<Icon name="grid" size={18} />
	</button>
	<button class="tool" class:on={ed.showCoords} aria-pressed={ed.showCoords} title="Hex coordinates" aria-label="Hex coordinates" onclick={() => (ed.showCoords = !ed.showCoords)}>
		<Icon name="hash" size={18} />
	</button>
</div>

<style>
	.palette {
		position: absolute;
		z-index: 4;
		left: 0.75rem;
		top: 50%;
		transform: translateY(-50%);
		display: grid;
		grid-template-columns: repeat(2, 2.25rem);
		gap: 0.2rem;
		padding: 0.3rem;
		border-radius: 8px;
		background: #fff;
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.35);
	}
	.palette.collapsed {
		grid-template-columns: auto;
		padding: 0.25rem;
	}
	.collapse-btn {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.2rem;
		height: 1.55rem;
		padding: 0 0.25rem;
		border: 0;
		border-bottom: 1px solid #e7e2da;
		border-radius: 5px 5px 0 0;
		background: transparent;
		color: #5b554c;
		font: 700 0.7rem/1 var(--font-ui);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		cursor: pointer;
	}
	.collapse-btn:hover {
		background: #ece8f7;
		color: #1d1a16;
	}
	.collapse-btn:focus-visible {
		outline: 2px solid #2c1f63;
		outline-offset: 1px;
	}
	.collapse-chev {
		display: inline-grid;
		transform: rotate(180deg);
	}
	.minibar {
		position: absolute;
		z-index: 4;
		left: 0.75rem;
		bottom: 0.75rem;
		display: flex;
		gap: 0.2rem;
		padding: 0.25rem;
		border-radius: 8px;
		background: #fff;
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.35);
	}
	.tool {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: #1d1a16;
		cursor: pointer;
	}
	.tool:hover:not(:disabled) {
		background: #ece8f7;
	}
	.tool.on,
	.tool[aria-pressed='true']:not(.off) {
		background: #d9d0f5;
		color: #2c1f63;
	}
	.minibar .tool[aria-pressed='true']:not(.on) {
		background: transparent;
		color: #1d1a16;
	}
	.tool.off {
		color: #8b857c;
	}
	.tool:disabled {
		color: #c2bdb4;
		cursor: default;
	}
	.tool:focus-visible {
		outline: 2px solid #2c1f63;
		outline-offset: 1px;
	}
	.size span {
		display: grid;
		place-items: center;
		width: 1.35rem;
		height: 1.35rem;
		border: 2px solid currentColor;
		border-radius: 50%;
		font: 700 0.72rem/1 var(--font-ui);
	}
	@media (max-width: 860px) {
		.palette {
			top: 0.75rem;
			transform: none;
			grid-template-columns: repeat(2, 2.45rem);
		}
		.palette.collapsed {
			grid-template-columns: auto;
		}
		.tool {
			width: 2.45rem;
			height: 2.45rem;
		}
		.collapse-btn {
			height: 1.85rem;
		}
	}
</style>
