<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Icon from '../Icon.svelte';
	import EntryBanner from './EntryBanner.svelte';
	import { BANNER_HEIGHTS, defaultBanner } from '#lib/entry-banner';
	import { uploadUrl } from '#lib/entry-figure';
	import { getThemeContext } from '#lib/theme-context';
	import type { EntryBanner as Banner, SceneArt } from '#lib/types';

	// The Banner section of the entry editor: the wide image across the top of
	// the entry's page. Nothing is stored until Save banner.
	let {
		slug,
		name,
		banner,
		art,
		cover,
		uploads,
		error = null,
		saved = false
	}: { slug: string; name: string; banner: Banner; art: SceneArt | null; cover: SceneArt; uploads: string[]; error?: string | null; saved?: boolean } = $props();

	const theme = getThemeContext();
	const MAX_MB = 15;
	// svelte-ignore state_referenced_locally
	let b = $state<Banner>({ ...banner });
	let fileInput = $state<HTMLInputElement>();
	let chosen = $state<{ file: File; url: string } | null>(null);
	let picking = $state(false);
	let pending = $state(false);
	let clientError = $state('');
	let errorHidden = $state(false);
	let status = $state('');
	$effect(() => {
		void error;
		errorHidden = false;
	});

	// After a save the stored values come back: start again from them.
	let seen: unknown = null;
	$effect(() => {
		if (seen === banner) return;
		seen = banner;
		b = { ...banner };
	});

	const own = $derived(!!chosen || !!b.image);
	const changed = $derived(!!chosen || JSON.stringify(b) !== JSON.stringify(banner));
	const whole = $derived(chosen?.url ?? (b.image ? uploadUrl(slug, b.image, 640) : null));

	function dropFile() {
		if (chosen) URL.revokeObjectURL(chosen.url);
		chosen = null;
		if (fileInput) fileInput.value = '';
	}
	onDestroy(dropFile);
	/** Show another image (null: the shared artwork), keeping whether the banner and name show. */
	function use(image: string | null, height = defaultBanner(image).height) {
		b = { ...b, image, height, focusX: 50, focusY: 50 };
		picking = false;
		clientError = status = '';
		errorHidden = true;
	}
	function onFile(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > MAX_MB * 1024 * 1024) {
			clientError = file.size > MAX_MB * 1024 * 1024 ? `Pictures can be up to ${MAX_MB} MB.` : 'Use a PNG, JPEG, WebP or GIF image.';
			input.value = '';
			return;
		}
		dropFile();
		use(null, own ? b.height : 'medium');
		chosen = { file, url: URL.createObjectURL(file) };
	}
	function undo() {
		dropFile();
		b = { ...banner };
		clientError = '';
	}

	const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));
	function onPointer(e: PointerEvent) {
		const pad = e.currentTarget as HTMLElement;
		if (e.type === 'pointerdown') pad.setPointerCapture(e.pointerId);
		else if (e.buttons !== 1) return;
		const r = pad.getBoundingClientRect();
		b.focusX = clamp(((e.clientX - r.left) / r.width) * 100);
		b.focusY = clamp(((e.clientY - r.top) / r.height) * 100);
	}
	function onKey(e: KeyboardEvent) {
		const d = e.shiftKey ? 10 : 2;
		if (e.key === 'ArrowLeft') b.focusX = clamp(b.focusX - d);
		else if (e.key === 'ArrowRight') b.focusX = clamp(b.focusX + d);
		else if (e.key === 'ArrowUp') b.focusY = clamp(b.focusY - d);
		else if (e.key === 'ArrowDown') b.focusY = clamp(b.focusY + d);
		else return;
		e.preventDefault();
	}
</script>

<section id="entry-banner" class="banner-editor panel" aria-labelledby="bnr-h">
	<header>
		<h2 id="bnr-h"><Icon name="image" size="md" /> Banner</h2>
		<p class="hint">The wide image across the top of this entry’s page. Without one of its own, the entry shows {art ? 'its generated landscape' : 'the campaign’s banner artwork'}.</p>
	</header>

	<form
		method="POST"
		action="?/banner"
		enctype="multipart/form-data"
		use:enhance={({ formData }) => {
			pending = true;
			status = '';
			if (chosen) formData.set('file', chosen.file);
			else formData.delete('file');
			return async ({ result, update }) => {
				await update({ reset: false, invalidateAll: false });
				if (result.type === 'success') {
					await invalidateAll();
					dropFile();
					status = 'Banner saved.';
				}
				pending = false;
			};
		}}
	>
		<input bind:this={fileInput} type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={onFile} aria-label="Banner image for {name}" />
		<input type="hidden" name="image" value={b.image ?? ''} />
		<input type="hidden" name="focusX" value={b.focusX} />
		<input type="hidden" name="focusY" value={b.focusY} />

		<div class="stage" role="group" aria-label="Preview">
			{#if b.show}
				<EntryBanner banner={b} {name} {slug} {art} campaignBanner={theme.banner} {cover} previewSrc={chosen?.url ?? null} preview />
			{:else}
				<p class="hint"><Icon name="eye-off" size="sm" /> This entry’s page has no banner.</p>
			{/if}
		</div>

		<div class="row">
			<button type="button" class="btn" onclick={() => fileInput?.click()} disabled={pending}><Icon name="upload" size="sm" /> {own ? 'Upload a different banner' : 'Upload a banner'}</button>
			{#if uploads.length}
				<button type="button" class="btn" aria-expanded={picking} aria-controls="bnr-picker" onclick={() => (picking = !picking)} disabled={pending}><Icon name="image" size="sm" /> Choose an uploaded banner</button>
			{/if}
			{#if own}
				<button
					type="button"
					class="btn ghost"
					onclick={() => {
						dropFile();
						use(null);
					}}
					disabled={pending}>Use the shared artwork</button
				>
			{/if}
		</div>
		<p class="hint small">PNG, JPEG, WebP or GIF, up to {MAX_MB} MB. Wide images, about 1600 pixels or more across, look best.</p>

		{#if picking}
			<div id="bnr-picker" class="picker" role="group" aria-label="Images uploaded to this campaign">
				{#each uploads as u, i (u)}
					<button
						type="button"
						class="tile"
						aria-pressed={!chosen && u === b.image}
						onclick={() => {
							dropFile();
							use(u, own ? b.height : 'medium');
						}}><img src={uploadUrl(slug, u, 160)} alt="Uploaded image {i + 1}" loading="lazy" decoding="async" /></button
					>
				{/each}
			</div>
		{/if}

		{#if whole && b.show}
			<div>
				<span class="label" id="bnr-focus-l">Keep in view</span>
				<p class="hint small">Click or drag to the part of the image that must stay visible. Arrow keys move it too.</p>
			</div>
			<div
				class="pad"
				role="slider"
				tabindex="0"
				aria-labelledby="bnr-focus-l"
				aria-valuetext="{b.focusX}% across, {b.focusY}% down"
				aria-valuenow={b.focusX}
				onpointerdown={onPointer}
				onpointermove={onPointer}
				onkeydown={onKey}
			>
				<img src={whole} alt="" draggable="false" />
				<span class="pin" style="left:{b.focusX}%;top:{b.focusY}%"></span>
			</div>
		{/if}

		<div class="row">
			<label class="height">Height <select name="height" bind:value={b.height}>{#each BANNER_HEIGHTS as h (h.id)}<option value={h.id}>{h.label}</option>{/each}</select></label>
			<label class="check"><input type="checkbox" name="showName" bind:checked={b.showName} /> Show the name on the banner</label>
			<label class="check"><input type="checkbox" name="show" bind:checked={b.show} /> Show a banner on this entry</label>
		</div>

		{#if clientError || (error && !errorHidden)}<p class="form-error" role="alert">{clientError || error}</p>{/if}
		<div class="row">
			{#if own || changed}<button class="btn primary" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save banner'}</button>{/if}
			{#if changed}<button type="button" class="btn ghost" onclick={undo} disabled={pending}>Undo changes</button>{/if}
			<span class="hint" role="status">{status || (saved && !changed ? 'Banner saved.' : '')}</span>
		</div>
	</form>
</section>

<style>
	.banner-editor {
		max-width: 64rem;
		margin-top: 2rem;
		padding: 1rem 1.1rem 1.1rem;
		box-shadow: none;
		scroll-margin-top: 1rem;
	}
	.banner-editor,
	form {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 1.2rem;
	}
	.hint {
		color: var(--ink-2);
		max-width: var(--measure);
	}
	.small {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.stage > .hint {
		padding: 1rem;
		border: var(--border-w, 1px) dashed var(--rule-strong);
		border-radius: var(--radius-sm);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1.25rem;
	}
	.row:has(> .btn) {
		column-gap: 0.5rem;
	}
	.label,
	.height {
		font-weight: 700;
		font-size: 0.9rem;
	}
	.height,
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2.5rem;
	}
	select {
		padding: 0.45rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		font: inherit;
		font-weight: 400;
	}
	.picker {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: 0.4rem;
		max-height: 16rem;
		overflow: auto;
		padding: 0.5rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
	}
	.tile {
		aspect-ratio: 2;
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
	.tile:focus-visible,
	.pad:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	/* shrinks to the image, so the pin's percentages are the image's */
	.pad {
		position: relative;
		align-self: flex-start;
		max-width: 100%;
		border-radius: var(--radius-sm);
		overflow: hidden;
		cursor: crosshair;
		touch-action: none;
	}
	.pad img {
		display: block;
		max-width: 100%;
		max-height: 14rem;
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
	.form-error {
		color: var(--hidden);
		font-weight: 700;
	}
</style>
