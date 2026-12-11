<script lang="ts" module>
	export interface EntryInfo {
		id: string;
		name: string;
		kind: string;
		kindLabel: string;
		summary: string;
		visibility: 'members' | 'gm';
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import type { MapEditor } from '#lib/hexmap/editor.svelte';
	import { cellAt, center, corner, edgeAt, inBounds, line, mapSize, type Cell } from '#lib/hexmap/geometry';
	import { drawMap, pinPixels, type View } from '#lib/hexmap/render';
	import { pinAnchorsBottom, pinMarkup } from '#lib/hexmap/tiles';
	import type { MapPin } from '#lib/types';
	import Icon from '../Icon.svelte';

	let {
		ed,
		entries,
		slug,
		focusPin = null,
		onEditPin,
		onOpenPinChange
	}: {
		ed: MapEditor;
		entries: EntryInfo[];
		slug: string;
		focusPin?: string | null;
		/** open the pin editor: an existing pin id, or null plus a world point for a new pin */
		onEditPin: (id: string | null, at?: { x: number; y: number }) => void;
		onOpenPinChange?: (id: string | null) => void;
	} = $props();

	let wrap: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let width = $state(0);
	let height = $state(0);
	let view = $state<View>({ x: 0, y: 0, scale: 24 });
	let hover = $state<{ x: number; y: number } | null>(null);
	let preview = $state<{ kind: 'line'; a: Cell; b: Cell } | { kind: 'area'; x0: number; y0: number; x1: number; y1: number } | null>(null);
	let openPin = $state<string | null>(null);

	function setOpenPin(id: string | null) {
		if (openPin === id) return;
		openPin = id;
		onOpenPinChange?.(id);
	}

	const entryById = $derived(new Map(entries.map((e) => [e.id, e])));
	const pins = $derived.by(() => {
		void ed.rev;
		return ed.map.pins.map((p) => ({ ...p }));
	});
	const editing = $derived(ed.canEdit && ed.tool !== 'pan');

	$effect(() => {
		if (openPin && (!ed.showPins || !pins.some((p) => p.id === openPin))) {
			setOpenPin(null);
		}
	});

	// ---------- images ----------

	const images = new Map<string, HTMLImageElement | null>();
	function image(src: string) {
		const have = images.get(src);
		if (have !== undefined) return have && have.complete && have.naturalWidth ? have : null;
		const img = new Image();
		images.set(src, img);
		img.onload = requestDraw;
		img.onerror = () => images.set(src, null);
		img.src = src;
		return null;
	}

	// ---------- drawing ----------

	let frame = 0;
	function requestDraw() {
		if (!frame && typeof window !== 'undefined') frame = requestAnimationFrame(draw);
	}

	function draw() {
		frame = 0;
		if (!canvas || !width || !height) return;
		const dpr = window.devicePixelRatio || 1;
		const pw = Math.round(width * dpr);
		const ph = Math.round(height * dpr);
		if (canvas.width !== pw || canvas.height !== ph) {
			canvas.width = pw;
			canvas.height = ph;
		}
		const ctx = canvas.getContext('2d')!;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		drawMap(ctx, { map: ed.map, index: ed.index, view, width, height, grid: ed.showGrid, coords: ed.showCoords, image });
		drawOverlay(ctx);
	}

	const sx = (wx: number) => view.x + wx * view.scale;
	const sy = (wy: number) => view.y + wy * view.scale;

	function outline(ctx: CanvasRenderingContext2D, c: number, r: number) {
		const m = center(c, r);
		const s = view.scale;
		ctx.moveTo(sx(m.x) + s, sy(m.y));
		for (let i = 1; i < 6; i++) {
			const p = corner(sx(m.x), sy(m.y), i, s);
			ctx.lineTo(p.x, p.y);
		}
		ctx.closePath();
	}

	function drawOverlay(ctx: CanvasRenderingContext2D) {
		if (!editing) return;
		ctx.save();
		ctx.lineWidth = 2;
		ctx.strokeStyle = '#ffffff';
		ctx.shadowColor = 'rgba(0,0,0,0.6)';
		ctx.shadowBlur = 3;
		if (preview?.kind === 'line') {
			ctx.beginPath();
			for (const p of line(preview.a, preview.b)) if (inBounds(p.c, p.r, ed.map.cols, ed.map.rows)) outline(ctx, p.c, p.r);
			ctx.stroke();
		} else if (preview?.kind === 'area') {
			ctx.setLineDash([6, 4]);
			ctx.fillStyle = 'rgba(255,255,255,0.12)';
			const x = sx(Math.min(preview.x0, preview.x1));
			const y = sy(Math.min(preview.y0, preview.y1));
			const w = Math.abs(preview.x1 - preview.x0) * view.scale;
			const h = Math.abs(preview.y1 - preview.y0) * view.scale;
			ctx.fillRect(x, y, w, h);
			ctx.strokeRect(x, y, w, h);
		} else if (hover) {
			if (ed.paintLayer === 'border' && (ed.tool === 'brush' || ed.tool === 'eraser' || ed.tool === 'line')) {
				const hit = edgeAt(hover.x, hover.y);
				if (hit.dist >= 0.35 && inBounds(hit.c, hit.r, ed.map.cols, ed.map.rows)) {
					const m = center(hit.c, hit.r);
					const a = corner(sx(m.x), sy(m.y), hit.e, view.scale);
					const z = corner(sx(m.x), sy(m.y), hit.e + 1, view.scale);
					ctx.lineCap = 'round';
					ctx.lineWidth = Math.max(3, view.scale * 0.16);
					ctx.strokeStyle = ed.tool === 'eraser' ? '#ffffff' : ed.borderColor;
					ctx.beginPath();
					ctx.moveTo(a.x, a.y);
					ctx.lineTo(z.x, z.y);
					ctx.stroke();
				}
			} else if (ed.tool !== 'pin') {
				const cell = cellAt(hover.x, hover.y);
				const r = ed.tool === 'brush' || ed.tool === 'eraser' || ed.tool === 'line' ? ed.brushSize : 0;
				ctx.beginPath();
				for (let dc = -r; dc <= r; dc++) {
					// cheap disk preview: outline cells within distance
					for (let dr = -r - 1; dr <= r + 1; dr++) {
						const p = { c: cell.c + dc, r: cell.r + dr };
						if (!inBounds(p.c, p.r, ed.map.cols, ed.map.rows)) continue;
						const m = center(p.c, p.r);
						const o = center(cell.c, cell.r);
						if (Math.hypot(m.x - o.x, m.y - o.y) <= r * 1.75 + 0.1) outline(ctx, p.c, p.r);
					}
				}
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	$effect(() => {
		void [ed.rev, ed.index, ed.showGrid, ed.showCoords, ed.tool, ed.paintLayer, ed.brushSize, ed.borderColor];
		void [view.x, view.y, view.scale, width, height, hover, preview];
		requestDraw();
	});

	// ---------- view ----------

	const MIN_SCALE = 3;
	const MAX_SCALE = 140;
	const PIN_FOCUS_MIN_SCALE = 32;

	function fitScale() {
		const size = mapSize(ed.map.cols, ed.map.rows);
		const padL = 84;
		const pad = 24;
		return Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.min((width - padL - pad) / size.w, (height - pad * 2) / size.h)));
	}

	export function fit() {
		if (!width || !height) return;
		const size = mapSize(ed.map.cols, ed.map.rows);
		const padL = width < 600 ? 56 : 84;
		const pad = 24;
		const scale = fitScale();
		view = { scale, x: padL + (width - padL - pad - size.w * scale) / 2, y: (height - size.h * scale) / 2 };
	}

	export function focusOnPin(id: string) {
		if (!width || !height) return false;
		const pin = ed.map.pins.find((p) => p.id === id);
		if (!pin) return false;
		ed.showPins = true;
		const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.max(fitScale(), PIN_FOCUS_MIN_SCALE)));
		view = {
			scale,
			x: width / 2 - pin.x * scale,
			y: height / 2 - pin.y * scale
		};
		openPin = pin.id;
		return true;
	}

	let appliedFocus: string | null = null;
	$effect(() => {
		const target = focusPin ?? null;
		if (!width || !height) return;
		if (target && target !== appliedFocus) {
			appliedFocus = target;
			focusOnPin(target);
		} else if (!target) {
			appliedFocus = null;
		}
	});

	function zoomAt(px: number, py: number, factor: number) {
		const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, view.scale * factor));
		const k = scale / view.scale;
		view = { scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
	}

	export function zoomBy(factor: number) {
		zoomAt(width / 2, height / 2, factor);
	}

	function local(e: { clientX: number; clientY: number }) {
		const rect = canvas.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}
	function world(e: { clientX: number; clientY: number }) {
		const p = local(e);
		return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
	}

	onMount(() => {
		const ro = new ResizeObserver(([entry]) => {
			const first = !width;
			width = entry.contentRect.width;
			height = entry.contentRect.height;
			if (first) {
				if (focusPin && focusOnPin(focusPin)) appliedFocus = focusPin;
				else fit();
			}
		});
		ro.observe(wrap);
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const p = local(e);
			if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
			else view = { ...view, x: view.x - e.deltaX };
		};
		canvas.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			ro.disconnect();
			canvas.removeEventListener('wheel', onWheel);
			cancelAnimationFrame(frame);
			cancelLongPress();
		};
	});

	// ---------- pointer input ----------

	type Drag =
		| { mode: 'pan'; px: number; py: number; vx: number; vy: number }
		| { mode: 'paint'; erase: boolean; last: Cell }
		| { mode: 'border'; erase: boolean }
		| { mode: 'line'; a: Cell }
		| { mode: 'area'; x0: number; y0: number };
	let drag: Drag | null = null;
	const pointers = new Map<number, { x: number; y: number }>();
	let pinch: { dist: number; mx: number; my: number; view: View } | null = null;

	const LONG_PRESS_MS = 500;
	const LONG_PRESS_MOVE_PX = 10;
	let longPress: {
		timer: ReturnType<typeof setTimeout>;
		pointerId: number;
		startX: number;
		startY: number;
		world: { x: number; y: number };
		painted: boolean;
		wasClean: boolean;
	} | null = null;
	let lastLongPressAt = 0;

	function cancelLongPress() {
		if (!longPress) return;
		clearTimeout(longPress.timer);
		longPress = null;
	}

	function inMapWorld(w: { x: number; y: number }) {
		const size = mapSize(ed.map.cols, ed.map.rows);
		return w.x >= 0 && w.y >= 0 && w.x <= size.w && w.y <= size.h;
	}

	function startLongPress(e: PointerEvent, w: { x: number; y: number }, painted: boolean, wasClean: boolean) {
		if (!ed.canEdit || e.pointerType === 'mouse' || pointers.size !== 1 || !inMapWorld(w)) return;
		cancelLongPress();
		longPress = {
			pointerId: e.pointerId,
			startX: e.clientX,
			startY: e.clientY,
			world: w,
			painted,
			wasClean,
			timer: setTimeout(() => {
				const lp = longPress;
				longPress = null;
				if (!lp) return;
				if (lp.painted) ed.revertCheckpoint(lp.wasClean);
				drag = null;
				preview = null;
				lastLongPressAt = Date.now();
				onEditPin(null, lp.world);
			}, LONG_PRESS_MS)
		};
	}

	function startPan(e: PointerEvent) {
		const p = local(e);
		drag = { mode: 'pan', px: p.x, py: p.y, vx: view.x, vy: view.y };
	}

	function onPointerDown(e: PointerEvent) {
		setOpenPin(null);
		cancelLongPress();
		canvas.setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, local(e));
		if (pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: { ...view } };
			drag = null;
			preview = null;
			return;
		}
		if (e.button === 2) return;
		const w = world(e);
		if (e.button === 1 || !ed.canEdit || ed.tool === 'pan' || e.shiftKey) {
			e.preventDefault();
			startPan(e);
			startLongPress(e, w, false, false);
			return;
		}
		const cell = cellAt(w.x, w.y);
		const border = ed.paintLayer === 'border';
		const wasClean = ed.status === 'saved';
		let painted = false;
		switch (ed.tool) {
			case 'brush':
			case 'eraser': {
				const erase = ed.tool === 'eraser';
				ed.checkpoint();
				painted = true;
				if (border) {
					drag = { mode: 'border', erase };
					ed.borderAt(w.x, w.y, erase);
				} else {
					drag = { mode: 'paint', erase, last: cell };
					ed.dab(cell, erase);
				}
				break;
			}
			case 'line':
				if (border) {
					ed.checkpoint();
					painted = true;
					drag = { mode: 'border', erase: false };
					ed.borderAt(w.x, w.y, false);
				} else {
					drag = { mode: 'line', a: cell };
					preview = { kind: 'line', a: cell, b: cell };
				}
				break;
			case 'area':
				if (border) break;
				drag = { mode: 'area', x0: w.x, y0: w.y };
				preview = { kind: 'area', x0: w.x, y0: w.y, x1: w.x, y1: w.y };
				break;
			case 'fill':
				if (border) break;
				ed.checkpoint();
				painted = true;
				ed.floodFill(cell);
				break;
			case 'eyedropper':
				ed.pick(cell);
				break;
			case 'pin': {
				if (inMapWorld(w)) onEditPin(null, w);
				return;
			}
		}
		startLongPress(e, w, painted, wasClean);
	}

	function onPointerMove(e: PointerEvent) {
		if (longPress && e.pointerId === longPress.pointerId) {
			if (Math.hypot(e.clientX - longPress.startX, e.clientY - longPress.startY) > LONG_PRESS_MOVE_PX) {
				cancelLongPress();
			}
		}
		const p = local(e);
		if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
		if (pinch && pointers.size === 2) {
			const [a, b] = [...pointers.values()];
			const dist = Math.hypot(a.x - b.x, a.y - b.y);
			const mx = (a.x + b.x) / 2;
			const my = (a.y + b.y) / 2;
			const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, (pinch.view.scale * dist) / Math.max(1, pinch.dist)));
			const k = scale / pinch.view.scale;
			view = { scale, x: mx - (pinch.mx - pinch.view.x) * k, y: my - (pinch.my - pinch.view.y) * k };
			return;
		}
		const w = { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale };
		hover = e.pointerType === 'mouse' ? w : null;
		if (!drag) return;
		switch (drag.mode) {
			case 'pan':
				view = { ...view, x: drag.vx + p.x - drag.px, y: drag.vy + p.y - drag.py };
				break;
			case 'paint': {
				const cell = cellAt(w.x, w.y);
				if (cell.c === drag.last.c && cell.r === drag.last.r) break;
				ed.paintLine(drag.last, cell, drag.erase);
				drag.last = cell;
				break;
			}
			case 'border':
				ed.borderAt(w.x, w.y, drag.erase);
				break;
			case 'line':
				preview = { kind: 'line', a: drag.a, b: cellAt(w.x, w.y) };
				break;
			case 'area':
				preview = { kind: 'area', x0: drag.x0, y0: drag.y0, x1: w.x, y1: w.y };
				break;
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (longPress && e.pointerId === longPress.pointerId) cancelLongPress();
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinch = null;
		if (!drag) return;
		const w = world(e);
		if (drag.mode === 'line') {
			ed.checkpoint();
			ed.paintLine(drag.a, cellAt(w.x, w.y), ed.tool === 'eraser');
		} else if (drag.mode === 'area') {
			ed.checkpoint();
			ed.paintArea(drag.x0, drag.y0, w.x, w.y, e.altKey);
		}
		drag = null;
		preview = null;
	}

	function onContextMenu(e: MouseEvent) {
		if (!ed.canEdit) return;
		e.preventDefault();
		if (Date.now() - lastLongPressAt < 800) return;
		const w = world(e);
		if (inMapWorld(w)) onEditPin(null, w);
	}

	// ---------- pins ----------

	let pinDrag: { id: string; pointerId: number; px: number; py: number; moved: boolean } | null = null;
	let suppressClick = false;

	function pinDown(e: PointerEvent, pin: MapPin) {
		e.stopPropagation();
		if (!ed.canEdit || ed.pinsLocked || e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		pinDrag = { id: pin.id, pointerId: e.pointerId, px: e.clientX, py: e.clientY, moved: false };
	}
	function pinMove(e: PointerEvent) {
		if (!pinDrag || e.pointerId !== pinDrag.pointerId) return;
		const threshold = e.pointerType === 'touch' ? 8 : 4;
		if (!pinDrag.moved && Math.hypot(e.clientX - pinDrag.px, e.clientY - pinDrag.py) < threshold) return;
		if (!pinDrag.moved) {
			ed.checkpoint();
			pinDrag.moved = true;
			setOpenPin(null);
		}
		const w = world(e);
		ed.movePin(pinDrag.id, w.x, w.y);
	}
	function pinUp(e: PointerEvent) {
		if (!pinDrag || e.pointerId !== pinDrag.pointerId) return;
		if (pinDrag.moved) suppressClick = true;
		pinDrag = null;
	}
	function pinClick(pin: MapPin) {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		setOpenPin(openPin === pin.id ? null : pin.id);
	}

	const pinStyle = (p: MapPin) => {
		const px = pinPixels(p, view.scale);
		const left = sx(p.x) - px / 2;
		const top = pinAnchorsBottom(p.shape) ? sy(p.y) - px : sy(p.y) - px / 2;
		return `left:${left}px;top:${top}px;width:${px}px;height:${px}px`;
	};
	const popStyle = (p: MapPin) => {
		const px = pinPixels(p, view.scale);
		const below = pinAnchorsBottom(p.shape) ? 6 : px / 2 + 6;
		const x = Math.max(8, Math.min(width - 288, sx(p.x) - 140));
		const y = sy(p.y) + below;
		return y + 200 > height ? `left:${x}px;bottom:${height - (sy(p.y) - px) + 6}px` : `left:${x}px;top:${y}px`;
	};
	const current = $derived(pins.find((p) => p.id === openPin) ?? null);
</script>

<div class="canvas-wrap" bind:this={wrap}>
	<canvas
		bind:this={canvas}
		class:pan={!editing}
		class:pick={ed.tool === 'eyedropper'}
		aria-label="{ed.name} hex map{ed.canEdit ? '. Use the tool palette to paint; right-click or long-press to add a pin.' : ''}"
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={onPointerUp}
		onpointercancel={onPointerUp}
		onpointerleave={() => (hover = null)}
		oncontextmenu={onContextMenu}
	></canvas>

	{#if ed.showPins}
		<div class="pins">
			{#each pins as pin (pin.id)}
				{@const entry = pin.entryId ? entryById.get(pin.entryId) : undefined}
				<button
					type="button"
					class="pin"
					class:draggable={ed.canEdit && !ed.pinsLocked}
					style={pinStyle(pin)}
					aria-label={pin.label || entry?.name || 'Map pin'}
					aria-expanded={openPin === pin.id}
					onpointerdown={(e) => pinDown(e, pin)}
					onpointermove={pinMove}
					onpointerup={pinUp}
					onpointercancel={pinUp}
					onclick={() => pinClick(pin)}
				>
					<svg viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">{@html pinMarkup(pin.shape, pin.color)}</svg>
					{#if pin.label && view.scale >= 12}
						<span class="pin-label" class:centered={!pinAnchorsBottom(pin.shape)}>{pin.label}</span>
					{/if}
				</button>
			{/each}
		</div>
		{#if current}
			{@const entry = current.entryId ? entryById.get(current.entryId) : undefined}
			<div class="popover" style={popStyle(current)} role="dialog" aria-label={current.label || 'Pin'}>
				<div class="pop-head">
					<strong>{current.label || entry?.name || 'Untitled pin'}</strong>
					<button class="pop-x" onclick={() => setOpenPin(null)} aria-label="Close"><Icon name="close" size={16} /></button>
				</div>
				{#if entry}
					<p class="pop-kind">
						{entry.kindLabel}{#if entry.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
					</p>
					<p class="pop-summary">{entry.summary}</p>
					<a class="btn" href="/c/{slug}/e/{entry.id}">Open {entry.kindLabel.toLowerCase()} <Icon name="chevron" size={16} /></a>
				{:else}
					<p class="pop-summary muted">Not linked to an entry.</p>
				{/if}
				{#if ed.canEdit}
					<div class="pop-actions">
						<button
							class="btn ghost"
							onclick={() => {
								const id = current!.id;
								setOpenPin(null);
								onEditPin(id);
							}}><Icon name="edit" size={16} /> Edit</button
						>
						<button
							class="btn ghost danger"
							onclick={() => {
								ed.removePin(current!.id);
								setOpenPin(null);
							}}><Icon name="trash" size={16} /> Delete</button
						>
					</div>
				{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.canvas-wrap {
		position: absolute;
		inset: 0;
		overflow: hidden;
		background: #10141c;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
		-webkit-user-select: none;
		user-select: none;
		-webkit-touch-callout: none;
		cursor: crosshair;
	}
	canvas.pan {
		cursor: grab;
	}
	canvas.pan:active {
		cursor: grabbing;
	}
	canvas.pick {
		cursor: copy;
	}
	.pins {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.pin {
		position: absolute;
		padding: 0;
		border: 0;
		background: none;
		pointer-events: auto;
		cursor: pointer;
		-webkit-user-select: none;
		user-select: none;
		-webkit-touch-callout: none;
		filter: drop-shadow(0 2px 2px rgb(0 0 0 / 0.45));
	}
	.pin.draggable {
		cursor: move;
		touch-action: none;
	}
	.pin:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 2px;
		border-radius: 4px;
	}
	.pin-label {
		position: absolute;
		left: 50%;
		top: 100%;
		transform: translateX(-50%);
		white-space: nowrap;
		font: 700 0.75rem/1.1 var(--font-ui);
		color: #fff;
		text-shadow:
			0 0 3px #000,
			0 0 2px #000;
		pointer-events: none;
	}
	.popover {
		position: absolute;
		z-index: 6;
		width: 280px;
		max-width: calc(100% - 16px);
		padding: 0.75rem 0.85rem 0.85rem;
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		border: 1px solid var(--rule-strong);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.35);
		font-size: 0.9rem;
	}
	.pop-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
		font-family: var(--font-display);
		font-size: 1.05rem;
	}
	.pop-x {
		border: 0;
		background: none;
		padding: 0.15rem;
		cursor: pointer;
		color: var(--ink-3);
	}
	.pop-kind {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		margin: 0.15rem 0 0.35rem;
		color: var(--ink-3);
		font-size: 0.8rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.pop-summary {
		margin: 0 0 0.6rem;
		color: var(--ink-2);
	}
	.muted {
		color: var(--ink-3);
		font-style: italic;
	}
	.pop-actions {
		display: flex;
		gap: 0.25rem;
		margin-top: 0.5rem;
		border-top: 1px solid var(--rule);
		padding-top: 0.45rem;
	}
	.pop-actions .btn {
		min-height: 2.1rem;
		font-size: 0.85rem;
	}
	.danger {
		color: var(--hidden);
	}
</style>
