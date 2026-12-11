<script lang="ts">
	import { createMap } from '#lib/hexmap/api';
	import { BUILTIN_TILES, DEFAULT_TILE, resolveCustom } from '#lib/hexmap/tiles';
	import type { CustomTile } from '#lib/types';
	import Icon from '../Icon.svelte';

	let { slug, tiles, onCreated }: { slug: string; tiles: CustomTile[]; onCreated: (id: string) => void } = $props();

	let dialog: HTMLDialogElement;
	let name = $state('');
	let cols = $state(30);
	let rows = $state(20);
	let defaultTile = $state(DEFAULT_TILE);
	let busy = $state(false);
	let error = $state('');

	export function open() {
		name = '';
		error = '';
		dialog.showModal();
	}

	const terrain = $derived([...BUILTIN_TILES.filter((t) => t.layer === 'terrain'), ...tiles.filter((t) => t.layer === 'terrain').map(resolveCustom)]);
	const valid = $derived(!!name.trim() && [cols, rows].every((n) => Number.isInteger(n) && n >= 3 && n <= 80));

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!valid) {
			error = 'Give the map a name and a size from 3 to 80 hexes each way.';
			return;
		}
		busy = true;
		error = '';
		try {
			const { id } = await createMap(slug, { name: name.trim(), cols, rows, defaultTile });
			dialog.close();
			onCreated(id);
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<dialog bind:this={dialog} class="map-dialog" aria-labelledby="new-map-title">
	<header>
		<h2 id="new-map-title">New map</h2>
		<button class="x" onclick={() => dialog.close()} aria-label="Close"><Icon name="close" /></button>
	</header>
	<form onsubmit={submit} class="new-map">
		{#if error}<p class="err" role="alert">{error}</p>{/if}
		<label class="f"><span>Name</span><input type="text" bind:value={name} maxlength="80" required placeholder="e.g. The Northern Reaches" /></label>
		<div class="two">
			<label class="f"><span>Columns</span><input type="number" min="3" max="80" bind:value={cols} /></label>
			<label class="f"><span>Rows</span><input type="number" min="3" max="80" bind:value={rows} /></label>
		</div>
		<label class="f">
			<span>Start every hex as</span>
			<select bind:value={defaultTile}>
				{#each terrain as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
			</select>
		</label>
		<div class="actions">
			<button type="button" class="btn ghost" onclick={() => dialog.close()}>Cancel</button>
			<button class="btn primary" disabled={busy || !valid}>{busy ? 'Creating…' : 'Create map'}</button>
		</div>
	</form>
</dialog>

<style>
	.new-map {
		display: grid;
		gap: 0.7rem;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.6rem;
	}
</style>
