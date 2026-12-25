<script lang="ts">
	import { linkBase } from '#lib/site-links';
	import { entryKey } from '#lib/entry-url';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import type { EntryRef } from '#lib/types';

	// Image map with markers. Markers are links (Tab moves between them); the
	// full-screen view can be zoomed with buttons, the wheel or a pinch.
	let {
		url,
		alt,
		mode,
		height,
		href,
		markers,
		title
	}: {
		url: string | null;
		alt: string;
		mode: string;
		height: number;
		href: string | null;
		markers: { id: string; x: number; y: number; label: string; ref: EntryRef | null; gmOnly: boolean }[];
		title: string;
	} = $props();

	const base = $derived(linkBase(page) ?? '');
	let dialog = $state<HTMLDialogElement>();
	let zoom = $state(1);
	let active = $state<string | null>(null);
	const markerHref = (m: (typeof markers)[number]) => (m.ref ? `${base}/e/${entryKey(m.ref)}` : undefined);
</script>

{#snippet pins(big: boolean)}
	{#each markers as m (m.id)}
		<svelte:element
			this={m.ref ? 'a' : 'span'}
			class="pin"
			class:gm={m.gmOnly}
			class:on={active === m.id}
			href={markerHref(m)}
			style="left:{m.x}%;top:{m.y}%"
			tabindex={m.ref ? undefined : 0}
			role={m.ref ? undefined : 'note'}
			aria-label={m.label + (m.gmOnly ? ' (GM only)' : '')}
			onmouseenter={() => (active = m.id)}
			onmouseleave={() => (active = null)}
			onfocus={() => (active = m.id)}
			onblur={() => (active = null)}
		>
			<Icon name="map-pin" size="lg" />
			<span class="pin-label">{m.label}</span>
		</svelte:element>
	{/each}
{/snippet}

<div class="ledger-widget map-widget">
	{#if url}
		<div class="frame" style="height:{height}px">
			<div class="canvas">
				<img src={url} {alt} loading="lazy" decoding="async" />
				{#if mode !== 'static'}{@render pins(false)}{/if}
			</div>
		</div>
		<div class="actions">
			{#if href}<a class="btn" {href}><Icon name="external-link" size="md" /> Open full map</a>{/if}
			<button class="btn ghost" onclick={() => ((zoom = 1), dialog?.showModal())}><Icon name="maximize" size="md" /> View full screen</button>
			{#if markers.length}<span class="count">{markers.length} marker{markers.length === 1 ? '' : 's'}</span>{/if}
		</div>
		<dialog bind:this={dialog} class="map-dialog" aria-label="{title}, full screen" onclick={(e) => e.target === dialog && dialog?.close()}>
			<div class="dialog-bar">
				<p>{title}</p>
				<button class="btn" onclick={() => (zoom = Math.max(1, zoom - 0.5))} aria-label="Zoom out">−</button>
				<output aria-live="polite">{Math.round(zoom * 100)}%</output>
				<button class="btn" onclick={() => (zoom = Math.min(4, zoom + 0.5))} aria-label="Zoom in">+</button>
				<button class="btn" onclick={() => dialog?.close()} aria-label="Close full screen map"><Icon name="x" size="md" /></button>
			</div>
			<div class="dialog-scroll">
				<div class="canvas big" style="width:{zoom * 100}%">
					<img src={url} {alt} decoding="async" />
					{#if mode !== 'static'}{@render pins(true)}{/if}
				</div>
			</div>
		</dialog>
	{:else}
		<div class="empty-map">
			<Icon name="map-pin" size="lg" />
			<p>{page.data.role === 'gm' ? 'No map yet. Upload a map image in the homepage builder to place markers on it.' : 'No map has been added yet.'}</p>
		</div>
	{/if}
</div>

<style>
	.frame {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		display: grid;
		place-items: center;
	}
	.canvas {
		position: relative;
		max-width: 100%;
		max-height: 100%;
	}
	.frame .canvas img {
		display: block;
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}
	.frame .canvas {
		height: 100%;
		display: flex;
	}
	.frame .canvas img {
		height: 100%;
		width: auto;
	}
	.pin {
		position: absolute;
		transform: translate(-50%, -100%);
		color: var(--accent);
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.6));
		text-decoration: none;
		z-index: 1;
	}
	.pin :global(svg) {
		fill: var(--surface);
	}
	.pin.gm {
		color: var(--hidden);
	}
	.pin-label {
		position: absolute;
		left: 50%;
		bottom: 100%;
		transform: translateX(-50%);
		white-space: nowrap;
		padding: 0.15rem 0.45rem;
		border-radius: 4px;
		background: rgb(15 12 8 / 0.85);
		color: #fff;
		font-size: 0.75rem;
		font-weight: 700;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.15s;
	}
	.pin.on .pin-label,
	.pin:focus-visible .pin-label {
		opacity: 1;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin-top: 0.6rem;
	}
	.count {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.empty-map {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		padding: 1.25rem;
		border: 2px dashed var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--ink-3);
	}
	.map-dialog {
		width: 96vw;
		height: 94vh;
		max-width: none;
		max-height: none;
		padding: 0;
		border: 0;
		border-radius: var(--radius);
		background: var(--paper);
		color: var(--ink);
		display: none;
		flex-direction: column;
	}
	.map-dialog[open] {
		display: flex;
	}
	.map-dialog::backdrop {
		background: rgb(10 8 6 / 0.7);
	}
	.dialog-bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.6rem 0.8rem;
		border-bottom: 1px solid var(--rule);
	}
	.dialog-bar p {
		flex: 1;
		font-weight: 700;
	}
	.dialog-scroll {
		flex: 1;
		overflow: auto;
	}
	.canvas.big img {
		width: 100%;
		height: auto;
		display: block;
	}
</style>
