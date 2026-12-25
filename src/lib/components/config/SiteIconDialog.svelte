<script lang="ts">
	// Adjust an uploaded image before it becomes the site icon: fit or fill,
	// zoom, drag to reposition, transparent or solid background, with live
	// previews at the sizes browsers use. The geometry comes from
	// #lib/site-icon, which the server uses for the real ICO, so the previews
	// match the result.
	import Icon from '#lib/components/Icon.svelte';
	import { defaultIconLayout, iconRect, PREVIEW_SIZES, RECOMMENDED_SIDE, ZOOM_MAX, ZOOM_MIN, type IconLayout } from '#lib/site-icon';
	import { onMount } from 'svelte';

	type Prepared = { preview: string; width: number; height: number; sourceWidth: number; sourceHeight: number; format: string; animated: boolean; small: boolean };
	let {
		icon,
		title,
		busy = false,
		error = '',
		onCancel,
		onApply
	}: {
		icon: Prepared;
		/** shown next to the 16 px preview, like a browser tab */
		title: string;
		/** the icon is being generated */
		busy?: boolean;
		error?: string;
		onCancel: () => void;
		onApply: (layout: IconLayout) => void;
	} = $props();

	let layout = $state<IconLayout>(defaultIconLayout());
	let solid = $state('#ffffff');
	let dialog: HTMLDialogElement;
	let stage = $state<HTMLCanvasElement>();
	let tabIcon = $state<HTMLCanvasElement>();
	const previews: HTMLCanvasElement[] = $state([]);
	let mips: (HTMLImageElement | HTMLCanvasElement)[] = $state.raw([]);
	const STAGE = 192;
	const uid = $props.id();

	onMount(() => {
		dialog.showModal();
		const img = new Image();
		img.onload = () => {
			// halved copies, so small previews are averaged rather than sampled
			const list: (HTMLImageElement | HTMLCanvasElement)[] = [img];
			let w = img.naturalWidth;
			let h = img.naturalHeight;
			while (w > 32 && h > 32) {
				w = Math.max(1, Math.round(w / 2));
				h = Math.max(1, Math.round(h / 2));
				const c = document.createElement('canvas');
				c.width = w;
				c.height = h;
				const ctx = c.getContext('2d')!;
				ctx.imageSmoothingQuality = 'high';
				ctx.drawImage(list[list.length - 1], 0, 0, w, h);
				list.push(c);
			}
			mips = list;
		};
		img.src = icon.preview;
	});

	function draw(canvas: HTMLCanvasElement | undefined, px: number, checker = false) {
		if (!canvas || !mips.length) return;
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d')!;
		ctx.clearRect(0, 0, px, px);
		if (checker && !layout.background) {
			const cell = px / 12;
			for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
				ctx.fillStyle = (x + y) % 2 ? '#d9d9d9' : '#ffffff';
				ctx.fillRect(x * cell, y * cell, cell, cell);
			}
		}
		if (layout.background) {
			ctx.fillStyle = layout.background;
			ctx.fillRect(0, 0, px, px);
		}
		const r = iconRect(icon.width, icon.height, px, layout);
		// the smallest copy still at least as big as what is drawn
		let src = mips[0];
		for (const m of mips) if (m.width >= r.w && m.height >= r.h) src = m;
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(src, r.x, r.y, r.w, r.h);
	}

	$effect(() => {
		void JSON.stringify(layout);
		void mips;
		const dpr = Math.min(3, window.devicePixelRatio || 1);
		draw(stage, Math.round(STAGE * dpr), true);
		PREVIEW_SIZES.forEach((s, i) => draw(previews[i], s));
		draw(tabIcon, 16);
	});

	// ---------- moving and zooming ----------
	const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
	const setZoom = (z: number) => (layout.zoom = Math.round(clamp(z, ZOOM_MIN, ZOOM_MAX) * 100) / 100);
	let drag: { x: number; y: number; lx: number; ly: number } | null = null;
	function down(e: PointerEvent) {
		if (busy) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		drag = { x: e.clientX, y: e.clientY, lx: layout.x, ly: layout.y };
	}
	function move(e: PointerEvent) {
		if (!drag) return;
		const size = (e.currentTarget as HTMLElement).getBoundingClientRect().width;
		layout.x = Math.round(clamp(drag.lx + (e.clientX - drag.x) / size, -1, 1) * 1000) / 1000;
		layout.y = Math.round(clamp(drag.ly + (e.clientY - drag.y) / size, -1, 1) * 1000) / 1000;
	}
	function wheel(e: WheelEvent) {
		e.preventDefault();
		setZoom(layout.zoom * Math.exp(-e.deltaY * 0.0015));
	}
	function key(e: KeyboardEvent) {
		const step = e.shiftKey ? 0.05 : 0.01;
		const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
		if (moves[e.key]) {
			e.preventDefault();
			layout.x = clamp(layout.x + moves[e.key][0], -1, 1);
			layout.y = clamp(layout.y + moves[e.key][1], -1, 1);
		} else if (e.key === '+' || e.key === '=') setZoom(layout.zoom * 1.1);
		else if (e.key === '-') setZoom(layout.zoom / 1.1);
	}
	function setMode(mode: IconLayout['mode']) {
		layout = { ...layout, mode, zoom: 1, x: 0, y: 0 };
	}
	function setBackground(on: boolean) {
		layout.background = on ? solid : null;
	}
	function reset() {
		layout = defaultIconLayout();
	}
	const changed = $derived(JSON.stringify(layout) !== JSON.stringify(defaultIconLayout()));
</script>

<dialog bind:this={dialog} class="icon-dialog panel" aria-labelledby="{uid}-t" oncancel={(e) => (busy ? e.preventDefault() : onCancel())}>
	<header>
		<h2 id="{uid}-t">Adjust site icon</h2>
		<button class="x" type="button" aria-label="Cancel" onclick={onCancel} disabled={busy}><Icon name="x" size="nav" /></button>
	</header>

	<div class="body">
		<div class="work">
			<div class="stage-wrap">
				<div
					class="stage"
					style:width="{STAGE}px"
					style:height="{STAGE}px"
					tabindex="0"
					role="slider"
					aria-label="Icon position. Drag or use the arrow keys to move the image; plus and minus zoom."
					aria-valuenow={Math.round(layout.x * 100)}
					aria-valuetext="{Math.round(layout.x * 100)}% across, {Math.round(layout.y * 100)}% down, zoom {Math.round(layout.zoom * 100)}%"
					data-tip="Drag to reposition · scroll to zoom"
					onpointerdown={down}
					onpointermove={move}
					onpointerup={() => (drag = null)}
					onpointercancel={() => (drag = null)}
					onwheel={wheel}
					onkeydown={key}
				>
					<canvas bind:this={stage} aria-hidden="true"></canvas>
				</div>
				<p class="meta">{icon.format} · {icon.sourceWidth} × {icon.sourceHeight}</p>
			</div>

			<div class="controls">
				<div class="seg" role="radiogroup" aria-label="Sizing">
					<button type="button" role="radio" aria-checked={layout.mode === 'fit'} class:on={layout.mode === 'fit'} onclick={() => setMode('fit')} data-tip="Show the whole image">
						<Icon name="shrink" size="sm" /> Fit
					</button>
					<button type="button" role="radio" aria-checked={layout.mode === 'fill'} class:on={layout.mode === 'fill'} onclick={() => setMode('fill')} data-tip="Fill the square, cropping the edges">
						<Icon name="expand" size="sm" /> Fill
					</button>
				</div>

				<div class="zoom">
					<button type="button" class="btn ghost tiny" aria-label="Zoom out" onclick={() => setZoom(layout.zoom / 1.15)} disabled={layout.zoom <= ZOOM_MIN}><Icon name="minus" size="sm" /></button>
					<input
						type="range"
						aria-label="Zoom"
						min={Math.log(ZOOM_MIN)}
						max={Math.log(ZOOM_MAX)}
						step="0.01"
						value={Math.log(layout.zoom)}
						oninput={(e) => setZoom(Math.exp(Number(e.currentTarget.value)))}
					/>
					<button type="button" class="btn ghost tiny" aria-label="Zoom in" onclick={() => setZoom(layout.zoom * 1.15)} disabled={layout.zoom >= ZOOM_MAX}><Icon name="plus" size="sm" /></button>
					<span class="pct">{Math.round(layout.zoom * 100)}%</span>
				</div>

				<fieldset class="bg">
					<legend class="label">Background</legend>
					<label><input type="radio" name="{uid}-bg" checked={!layout.background} onchange={() => setBackground(false)} /> Transparent</label>
					<label>
						<input type="radio" name="{uid}-bg" checked={!!layout.background} onchange={() => setBackground(true)} /> Solid colour
						<input
							type="color"
							aria-label="Background colour"
							bind:value={solid}
							oninput={() => (layout.background = solid)}
							onclick={() => (layout.background = solid)}
						/>
					</label>
				</fieldset>

				<button type="button" class="btn ghost tiny reset" onclick={reset} disabled={!changed || busy}><Icon name="rotate-ccw" size="sm" /> Reset adjustments</button>
			</div>
		</div>

		<div class="previews" aria-label="Previews at browser sizes">
			{#each PREVIEW_SIZES as s, i (s)}
				<figure>
					<div class="cell" style:min-height="{Math.max(...PREVIEW_SIZES)}px">
						<canvas bind:this={previews[i]} style:width="{s}px" style:height="{s}px" aria-hidden="true"></canvas>
					</div>
					<figcaption>{s} px</figcaption>
				</figure>
			{/each}
		</div>
		<div class="tab-mock" aria-hidden="true">
			<canvas class="tab-icon" bind:this={tabIcon}></canvas>
			<span>{title}</span>
		</div>

		{#if icon.small}
			<p class="warn"><Icon name="triangle-alert" size="sm" /> This image is {icon.sourceWidth} × {icon.sourceHeight}. Icons look sharpest from {RECOMMENDED_SIDE} × {RECOMMENDED_SIDE} up; it may look soft at larger sizes.</p>
		{/if}
		{#if icon.animated}
			<p class="note"><Icon name="info" size="sm" /> Animated image: the first frame is used.</p>
		{/if}
	</div>

	<footer>
		<p class="state" role="status" aria-live="polite">
			{#if busy}<span class="spin"><Icon name="refresh-cw" size="sm" /></span> Generating icon...{:else if error}<span class="err"><Icon name="triangle-alert" size="sm" /> Conversion failed: {error}</span>{/if}
		</p>
		<button type="button" class="btn ghost" onclick={onCancel} disabled={busy}>Cancel</button>
		<button type="button" class="btn primary" onclick={() => onApply($state.snapshot(layout))} disabled={busy || !mips.length}><Icon name="check" size="sm" /> Apply icon</button>
	</footer>
</dialog>

<style>
	.icon-dialog {
		width: min(36rem, calc(100vw - 1.5rem));
		max-height: calc(100vh - 1.5rem);
		padding: 0;
		color: var(--ink);
		overflow: auto;
	}
	.icon-dialog::backdrop {
		background: rgb(10 8 6 / 0.45);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.9rem 1.1rem 0.3rem;
	}
	h2 {
		font-size: 1.25rem;
	}
	.x {
		display: grid;
		place-items: center;
		width: 2.4rem;
		height: 2.4rem;
		border: 0;
		background: transparent;
		color: inherit;
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.x:hover {
		background: var(--surface-2);
	}
	.body {
		padding: 0.3rem 1.1rem 0.6rem;
		display: grid;
		gap: 0.9rem;
	}
	.work {
		display: flex;
		gap: 1.1rem;
		flex-wrap: wrap;
	}
	.stage-wrap {
		display: grid;
		gap: 0.3rem;
		justify-items: center;
	}
	.stage canvas {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: inherit;
	}
	.stage {
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		cursor: grab;
		touch-action: none;
	}
	.stage:active {
		cursor: grabbing;
	}
	.stage:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.meta,
	figcaption,
	.pct {
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.controls {
		flex: 1;
		min-width: 14rem;
		display: grid;
		gap: 0.75rem;
		align-content: start;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		overflow: hidden;
		justify-self: start;
	}
	.seg button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.9rem;
		border: 0;
		background: var(--surface);
		color: var(--ink);
		font-weight: 700;
		cursor: pointer;
	}
	.seg button + button {
		border-left: 1px solid var(--rule-strong);
	}
	.seg button.on {
		background: var(--button-bg, var(--accent-fill));
		color: var(--on-button, var(--on-accent, #fff));
	}
	.zoom {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.zoom input {
		flex: 1;
		min-width: 6rem;
	}
	.pct {
		min-width: 3em;
		text-align: right;
	}
	.bg {
		border: 0;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 0.3rem;
	}
	.bg label {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.bg input[type='color'] {
		width: 2.2rem;
		height: 1.6rem;
		padding: 0;
		border: 1px solid var(--rule-strong);
		border-radius: 4px;
		background: none;
	}
	.reset {
		justify-self: start;
	}
	.previews {
		display: flex;
		gap: 1rem;
		align-items: flex-end;
		flex-wrap: wrap;
		padding: 0.7rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	figure {
		margin: 0;
		display: grid;
		justify-items: center;
		gap: 0.25rem;
	}
	.cell {
		display: flex;
		align-items: flex-end;
	}
	.tab-mock {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		justify-self: start;
		max-width: 16rem;
		padding: 0.45rem 0.9rem;
		border: 1px solid var(--rule);
		border-bottom: 0;
		border-radius: 8px 8px 0 0;
		background: var(--surface);
		font: 0.8rem system-ui, sans-serif;
		box-shadow: 0 1px 0 var(--rule);
	}
	.tab-mock span {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.tab-icon {
		width: 16px;
		height: 16px;
		flex: none;
	}
	.warn,
	.note,
	.err {
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		font-size: 0.875rem;
	}
	.warn {
		color: var(--hidden);
	}
	.note {
		color: var(--ink-3);
	}
	.err {
		color: var(--tone-rival);
	}
	footer {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.7rem 1.1rem 1rem;
		border-top: 1px solid var(--rule);
	}
	.state {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.spin {
		display: inline-flex;
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
</style>
