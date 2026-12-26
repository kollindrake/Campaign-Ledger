<script lang="ts">
	import { uploadImage } from '#lib/components/builder/upload';
	import Icon from '#lib/components/Icon.svelte';
	import IdentityCard from '#lib/components/IdentityCard.svelte';
	import { uploadUrl } from '#lib/entry-figure';
	import type { SceneArt, ThemeSidebar } from '#lib/types';

	// Appearance → Branding → Sidebar cover image. Edits the theme in the editor,
	// so it goes live with Preview and Publish like the banner. The card shown
	// here is the sidebar's own, at its real size.
	let {
		value = $bindable(),
		name,
		updatedLabel,
		art,
		slug,
		uploads
	}: {
		value: ThemeSidebar;
		name: string;
		updatedLabel: string;
		/** the campaign's cover art: the default */
		art: SceneArt;
		slug: string;
		/** images already uploaded to the campaign */
		uploads: string[];
	} = $props();

	const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
	let busy = $state(false);
	let error = $state('');
	let status = $state('');
	let picking = $state(false);
	let failed = $state(false);

	function use(image: string | null, message: string) {
		value = { image, focusX: 50, focusY: 50 };
		picking = false;
		error = '';
		status = message;
	}
	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		busy = true;
		error = status = '';
		const r = await uploadImage(file, '?/upload', 'banner').catch(() => ({ error: 'The upload did not reach the server. Check the connection and try again.' }));
		busy = false;
		if ('error' in r) error = r.error;
		else use(r.file, 'Image uploaded. Set the focal point, then publish.');
	}

	const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));
	function onPointer(e: PointerEvent) {
		const pad = e.currentTarget as HTMLElement;
		if (e.type === 'pointerdown') pad.setPointerCapture(e.pointerId);
		else if (e.buttons !== 1) return;
		const r = pad.getBoundingClientRect();
		value.focusX = clamp(((e.clientX - r.left) / r.width) * 100);
		value.focusY = clamp(((e.clientY - r.top) / r.height) * 100);
	}
	function onKey(e: KeyboardEvent) {
		const d = e.shiftKey ? 10 : 2;
		if (e.key === 'ArrowLeft') value.focusX = clamp(value.focusX - d);
		else if (e.key === 'ArrowRight') value.focusX = clamp(value.focusX + d);
		else if (e.key === 'ArrowUp') value.focusY = clamp(value.focusY - d);
		else if (e.key === 'ArrowDown') value.focusY = clamp(value.focusY + d);
		else return;
		e.preventDefault();
	}
</script>

<fieldset class="sidebar-cover-editor">
	<legend>Sidebar cover image</legend>
	<p class="hint">Behind the campaign name at the top of the sidebar. Separate from the banner and the public site.</p>

	<div class="card" role="img" aria-label="Preview of the sidebar card">
		<IdentityCard {name} {updatedLabel} href="/c/{slug}" {art} cover={value} {slug} preview bind:failed />
	</div>
	<p class="hint">{value.image && !failed ? 'Custom image' : 'Default: the campaign’s cover art'}</p>
	{#if value.image && failed}<p class="bad" role="alert">This image could not be loaded, so the cover art shows instead. Choose another image or restore the default.</p>{/if}

	<div class="actions">
		<label class="btn small file" class:disabled={busy}
			><Icon name="upload" size="sm" /> {busy ? 'Uploading…' : value.image ? 'Replace image' : 'Upload image'}<input type="file" accept={ACCEPT} onchange={upload} disabled={busy} /></label
		>
		{#if uploads.length}
			<button type="button" class="btn small" aria-expanded={picking} aria-controls="sidebar-cover-picker" onclick={() => (picking = !picking)} disabled={busy}><Icon name="image" size="sm" /> Choose an uploaded image</button>
		{/if}
		{#if value.image}
			<button type="button" class="btn small ghost" onclick={() => use(null, 'Default artwork restored. Publish to use it.')} disabled={busy}>Restore default artwork</button>
		{/if}
	</div>
	{#if picking}
		<div id="sidebar-cover-picker" class="picker" role="group" aria-label="Images uploaded to this campaign">
			{#each uploads as file, i (file)}
				<button type="button" class="tile" aria-pressed={file === value.image} onclick={() => use(file, 'Image chosen. Set the focal point, then publish.')}>
					<img src={uploadUrl(slug, file, 160)} alt="Uploaded image {i + 1}" loading="lazy" decoding="async" />
				</button>
			{/each}
		</div>
		<p class="hint">Images that some members can’t see are not listed.</p>
	{/if}
	<p class="hint">PNG, JPEG, WebP or GIF, up to 5 MB. Large photos are resized in your browser before upload.</p>
	{#if error}<p class="bad" role="alert">{error}</p>{/if}
	<p class="hint" role="status" aria-live="polite">{status}</p>

	{#if value.image && !failed}
		<span class="label" id="sidebar-focus-l">Focal point</span>
		<div
			class="pad"
			role="slider"
			tabindex="0"
			aria-labelledby="sidebar-focus-l"
			aria-valuetext="{value.focusX}% across, {value.focusY}% down"
			aria-valuenow={value.focusX}
			onpointerdown={onPointer}
			onpointermove={onPointer}
			onkeydown={onKey}
		>
			<img src={uploadUrl(slug, value.image, 640)} alt="" draggable="false" />
			<span class="pin" style="left:{value.focusX}%;top:{value.focusY}%"></span>
		</div>
		<p class="hint">The whole image. Click or drag to choose the part that stays visible in the card. Arrow keys move it too.</p>
	{/if}
</fieldset>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		min-width: 0;
	}
	legend,
	.label {
		font-weight: 700;
		font-size: 0.9rem;
	}
	legend {
		padding: 0;
		margin-bottom: 0.25rem;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.hint:empty {
		display: none;
	}
	.bad {
		color: var(--hidden);
		font-size: 0.875rem;
		font-weight: 700;
	}
	/* as wide as the card in the sidebar: its column less the padding and border */
	.card {
		width: calc(var(--sidebar-w) - 1.8rem - var(--wall-w) * 2);
		max-width: 100%;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.file {
		position: relative;
		overflow: hidden;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.file:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.file.disabled {
		opacity: 0.6;
		pointer-events: none;
	}
	.picker {
		align-self: stretch;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
		gap: 0.4rem;
		max-height: 14rem;
		overflow: auto;
		padding: 0.5rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
	}
	.tile {
		aspect-ratio: 1;
		padding: 0;
		border: 2px solid transparent;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		overflow: hidden;
		cursor: pointer;
	}
	.tile[aria-pressed='true'] {
		border-color: var(--accent);
	}
	.tile img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* shrinks to the image, so the pin's percentages are the image's */
	.pad {
		position: relative;
		max-width: 100%;
		border-radius: var(--radius-sm);
		overflow: hidden;
		cursor: crosshair;
		touch-action: none;
	}
	.pad:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.pad img {
		display: block;
		max-width: 100%;
		max-height: 16rem;
		pointer-events: none;
	}
	.pin {
		position: absolute;
		width: 1.1rem;
		height: 1.1rem;
		margin: -0.55rem 0 0 -0.55rem;
		border-radius: 50%;
		border: 2px solid #fff;
		box-shadow: 0 0 0 2px rgb(0 0 0 / 0.6);
		pointer-events: none;
	}
</style>
