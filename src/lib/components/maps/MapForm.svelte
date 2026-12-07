<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { iconSvg } from '#lib/map/icons';
	import type { MapFolderView } from '#lib/map/types';
	import { prepareMapImage, submitWithImage } from '#lib/map/upload';
	import type { MapGrid, MapKind } from '#lib/types';

	export interface MapFormValues {
		name: string;
		summary: string;
		kind: MapKind;
		folderId: string | null;
		gmOnly: boolean;
		scale: { across: number; unit: string } | null;
		bounds: { padding: number; minZoom: number; maxZoom: number };
		grid: MapGrid;
		imageUrl: string | null;
		width: number;
		height: number;
	}

	// The map details form, for a new map and for a map's settings. The image
	// is prepared in the browser (see #lib/map/upload) and sent with the form.
	let {
		values,
		folders,
		kinds,
		action,
		submitLabel,
		requireImage = false,
		error = null
	}: {
		values: MapFormValues;
		folders: MapFolderView[];
		kinds: { id: MapKind; label: string; hint: string }[];
		action: string;
		submitLabel: string;
		requireImage?: boolean;
		error?: string | null;
	} = $props();

	// svelte-ignore state_referenced_locally
	const v = $state(structuredClone(values));
	let preview = $state<string | null>(null);
	let dims = $state<{ width: number; height: number } | null>(null);
	let prepared = $state<{ image: Blob; thumb: Blob | null } | null>(null);
	let problem = $state<string | null>(null);
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement>();

	const folderLabel = (f: MapFolderView): string => {
		const parts = [f.name];
		for (let p = folders.find((x) => x.id === f.parentId); p; p = folders.find((x) => x.id === p!.parentId)) parts.unshift(p.name);
		return parts.join(' / ');
	};
	const sortedFolders = $derived([...folders].sort((a, b) => folderLabel(a).localeCompare(folderLabel(b))));

	async function choose(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		problem = null;
		prepared = null;
		if (preview) URL.revokeObjectURL(preview);
		preview = null;
		dims = null;
		if (!file) return;
		busy = true;
		const r = await prepareMapImage(file);
		busy = false;
		if ('error' in r) {
			problem = r.error;
			if (fileInput) fileInput.value = '';
			return;
		}
		prepared = r;
		preview = URL.createObjectURL(r.thumb ?? r.image);
		dims = r.width ? { width: r.width, height: r.height } : null;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (requireImage && !prepared) {
			problem = 'Choose a map image.';
			return;
		}
		busy = true;
		try {
			await submitWithImage(e.currentTarget as HTMLFormElement, prepared);
		} finally {
			busy = false;
		}
	}

	const shownDims = $derived(dims ?? (v.width ? { width: v.width, height: v.height } : null));
</script>

<form class="ledger-form map-form" method="POST" {action} enctype="multipart/form-data" onsubmit={submit}>
	{#if error || problem}<p class="form-error" role="alert">{problem ?? error}</p>{/if}

	<div class="field">
		<label for="map-name">Name</label>
		<input id="map-name" name="name" bind:value={v.name} required maxlength="120" />
	</div>

	<fieldset>
		<legend>Map type</legend>
		<div class="kinds">
			{#each kinds as k (k.id)}
				<label class="kind" class:on={v.kind === k.id}>
					<input type="radio" name="kind" value={k.id} bind:group={v.kind} />
					<span class="kind-icon">{@html iconSvg(k.id === 'world' ? 'compass' : k.id === 'region' ? 'mountain' : k.id === 'settlement' ? 'castle' : k.id === 'interior' ? 'house' : k.id === 'dungeon' ? 'cave' : 'hex', 22)}</span>
					<span><strong>{k.label}</strong><span class="hint">{k.hint}</span></span>
				</label>
			{/each}
		</div>
	</fieldset>

	<div class="field image-field">
		<label for="map-image">Map image {#if !requireImage}<span class="hint">(leave empty to keep the current image)</span>{/if}</label>
		<div class="image-row">
			<div class="image-preview">
				{#if preview || v.imageUrl}<img src={preview ?? v.imageUrl} alt="Map preview" />{:else}<span>{@html iconSvg('map', 36, 1.4)}</span>{/if}
			</div>
			<div class="image-meta">
				<input id="map-image" bind:this={fileInput} type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" onchange={choose} />
				<p class="hint">PNG, JPEG, WebP or GIF, up to 24 MB. Bigger images are scaled down before upload. Markers keep their places when you replace the image.</p>
				{#if shownDims}<p class="hint">{shownDims.width.toLocaleString()} × {shownDims.height.toLocaleString()} pixels</p>{/if}
			</div>
		</div>
	</div>

	<div class="field">
		<label for="map-summary">Summary <span class="hint">(optional)</span></label>
		<textarea id="map-summary" name="summary" bind:value={v.summary} maxlength="600" rows="2"></textarea>
	</div>

	<div class="row">
		<div class="field">
			<label for="map-folder">Category</label>
			<select id="map-folder" name="folderId" bind:value={v.folderId}>
				<option value={null}>None (top level)</option>
				{#each sortedFolders as f (f.id)}<option value={f.id}>{folderLabel(f)}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="map-vis">Who can see it</label>
			<select id="map-vis" name="visibility" value={v.gmOnly ? 'gm' : 'members'} onchange={(e) => (v.gmOnly = e.currentTarget.value === 'gm')}>
				<option value="members">Everyone in the campaign</option>
				<option value="gm">Game Masters only</option>
			</select>
		</div>
	</div>

	<fieldset>
		<legend>Scale and distances</legend>
		<p class="hint">How far it is across the whole image, left to right. Used by the measuring tool and the coordinates. Leave empty if the map has no scale.</p>
		<div class="row">
			<div class="field">
				<label for="map-across">Distance across</label>
				<input id="map-across" name="scaleAcross" type="number" min="0" step="any" value={v.scale?.across ?? ''} />
			</div>
			<div class="field">
				<label for="map-unit">Unit</label>
				<input id="map-unit" name="scaleUnit" list="map-units" maxlength="24" value={v.scale?.unit ?? 'miles'} />
				<datalist id="map-units"><option value="miles"></option><option value="km"></option><option value="leagues"></option><option value="feet"></option><option value="m"></option><option value="squares"></option><option value="days"></option></datalist>
			</div>
		</div>
	</fieldset>

	<fieldset>
		<legend>Grid overlay</legend>
		<div class="row">
			<div class="field">
				<label for="grid-type">Grid</label>
				<select id="grid-type" name="gridType" bind:value={v.grid.type} onchange={() => (v.grid.visible = v.grid.type !== 'none')}>
					<option value="none">None</option>
					<option value="square">Squares</option>
					<option value="hex">Hexes</option>
				</select>
			</div>
			<div class="field">
				<label for="grid-size">Cell size <span class="hint">(% of map width)</span></label>
				<input id="grid-size" name="gridSize" type="number" min="0.5" max="50" step="0.1" value={Math.round(v.grid.size * 1000) / 10} />
			</div>
			{#if v.grid.type === 'hex'}
				<div class="field">
					<label for="grid-orient">Hex orientation</label>
					<select id="grid-orient" name="gridOrientation" bind:value={v.grid.orientation}>
						<option value="flat">Flat top</option>
						<option value="pointy">Pointy top</option>
					</select>
				</div>
			{:else}
				<input type="hidden" name="gridOrientation" value={v.grid.orientation} />
			{/if}
			<div class="field">
				<label for="grid-color">Line colour</label>
				<input id="grid-color" name="gridColor" type="color" bind:value={v.grid.color} />
			</div>
			<div class="field">
				<label for="grid-opacity">Opacity <span class="hint">(%)</span></label>
				<input id="grid-opacity" name="gridOpacity" type="number" min="5" max="100" step="5" value={Math.round(v.grid.opacity * 100)} />
			</div>
		</div>
		<label class="check"><input type="checkbox" name="gridVisible" bind:checked={v.grid.visible} /> Show the grid when the map opens</label>
	</fieldset>

	<details class="advanced">
		<summary>Boundaries and zoom</summary>
		<div class="row">
			<div class="field">
				<label for="b-pad">Pan past the edges <span class="hint">(% of map size)</span></label>
				<input id="b-pad" name="padding" type="number" min="0" max="100" step="5" value={Math.round(v.bounds.padding * 100)} />
			</div>
			<div class="field">
				<label for="b-min">Zoom out <span class="hint">(steps past fit)</span></label>
				<input id="b-min" name="minZoom" type="number" min="-4" max="0" step="1" value={v.bounds.minZoom} />
			</div>
			<div class="field">
				<label for="b-max">Zoom in <span class="hint">(steps past fit)</span></label>
				<input id="b-max" name="maxZoom" type="number" min="0" max="6" step="1" value={v.bounds.maxZoom} />
			</div>
		</div>
	</details>

	<div class="actions">
		<button class="btn primary" disabled={busy}>{#if busy}Saving…{:else}<Icon name="check" size="md" /> {submitLabel}{/if}</button>
	</div>
</form>

<style>
	.map-form {
		max-width: 52rem;
	}
	.kinds {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 0.5rem;
	}
	.kind {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		padding: 0.55rem 0.7rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		cursor: pointer;
		font-weight: 400 !important;
	}
	.kind.on {
		border-color: var(--accent);
		background: var(--accent-soft, var(--surface-2));
	}
	.kind input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.kind:has(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.kind-icon {
		color: var(--accent);
		padding-top: 0.1rem;
	}
	.kind strong {
		display: block;
	}
	.kind .hint {
		display: block;
	}
	.image-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.9rem;
		align-items: flex-start;
	}
	.image-preview {
		width: 11rem;
		aspect-ratio: 16 / 10;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		display: grid;
		place-items: center;
		overflow: hidden;
		color: var(--ink-3);
		flex: none;
	}
	.image-preview img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.image-meta {
		flex: 1 1 16rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.image-meta p {
		margin: 0;
	}
	.advanced summary {
		cursor: pointer;
		font-weight: 700;
		margin-bottom: 0.6rem;
	}
</style>
