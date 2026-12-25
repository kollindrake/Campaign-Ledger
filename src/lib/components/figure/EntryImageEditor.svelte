<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Icon from '../Icon.svelte';
	import EntryFigure from './EntryFigure.svelte';
	import { ALT_MAX, CAPTION_MAX, CREDIT_MAX, FIGURE_ASPECTS, FIGURE_FOCUS, FIGURE_LAYOUTS, FIGURE_SIZES, uploadUrl } from '#lib/entry-figure';
	import type { EntryFigure as Figure } from '#lib/types';

	// The Entry image section of the entry editor: upload a picture or pick one
	// already uploaded to the campaign, describe it (alt text, caption, artist,
	// source) and choose how the entry page shows it. A preview updates as
	// settings change; nothing is stored until Save image.
	let {
		slug,
		name,
		summary,
		picture,
		figure,
		uploads,
		error = null,
		saved = null
	}: { slug: string; name: string; summary: string; picture: string | null; figure: Figure; uploads: string[]; error?: string | null; saved?: string | null } = $props();

	const MAX_MB = 15;
	// svelte-ignore state_referenced_locally
	let f = $state<Figure>({ ...figure });
	let fileInput = $state<HTMLInputElement>();
	let chosenFile = $state<File | null>(null);
	let previewUrl = $state<string | null>(null);
	let existing = $state('');
	let picking = $state(false);
	let pending = $state(false);
	let clientError = $state('');
	// a server error stays until the next choice or save
	let errorHidden = $state(false);
	$effect(() => {
		void error;
		errorHidden = false;
	});
	let status = $state('');

	// After a save the stored values come back: start again from them.
	let seen: unknown = null;
	$effect(() => {
		if (seen === figure) return;
		seen = figure;
		f = { ...figure };
	});

	const shown = $derived(previewUrl ?? (existing ? uploadUrl(slug, existing, 640) : null));
	const current = $derived(existing || picture);
	const changed = $derived(!!chosenFile || !!existing || JSON.stringify(f) !== JSON.stringify(figure));

	function clearChoice() {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = null;
		chosenFile = null;
		existing = '';
		if (fileInput) fileInput.value = '';
	}
	onDestroy(clearChoice);

	function onFile(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		clientError = status = '';
		errorHidden = true;
		if (!file) return;
		if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
			clientError = 'Use a PNG, JPEG, WebP or GIF image.';
			input.value = '';
			return;
		}
		if (file.size > MAX_MB * 1024 * 1024) {
			clientError = `Pictures can be up to ${MAX_MB} MB.`;
			input.value = '';
			return;
		}
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		existing = '';
		chosenFile = file;
		previewUrl = URL.createObjectURL(file);
	}
	function pickExisting(file: string) {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		previewUrl = null;
		chosenFile = null;
		if (fileInput) fileInput.value = '';
		existing = file === picture ? '' : file;
		picking = false;
		errorHidden = true;
		status = '';
	}
	const layoutHint = $derived(FIGURE_LAYOUTS.find((l) => l.id === f.layout)?.hint ?? '');
</script>

<section id="entry-image" class="image-editor panel" aria-labelledby="img-h">
	<header>
		<h2 id="img-h"><Icon name="image" size="md" /> Entry image</h2>
		<p class="hint">Optional. A featured picture for this entry, also used on cards, in search and beside links. The original is kept; smaller copies load where the picture is small.</p>
	</header>

	<form
		method="POST"
		action="?/image"
		enctype="multipart/form-data"
		use:enhance={({ formData, submitter }) => {
			pending = true;
			status = '';
			const clearing = submitter?.getAttribute('name') === 'clear';
			if (chosenFile && !clearing) formData.set('file', chosenFile);
			else formData.delete('file');
			return async ({ result, update }) => {
				await update({ reset: false, invalidateAll: false });
				await invalidateAll();
				pending = false;
				if (result.type === 'success') {
					clearChoice();
					status = clearing ? 'Image removed.' : 'Image saved.';
				}
			};
		}}
	>
		<input bind:this={fileInput} type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={onFile} aria-label="Image file for {name}" />
		<input type="hidden" name="existing" value={existing} />

		<div class="grid">
			<div class="source">
				<div class="actions">
					<button type="button" class="btn" onclick={() => fileInput?.click()} disabled={pending}><Icon name="upload" size="sm" /> {current || chosenFile ? 'Upload a different image' : 'Upload an image'}</button>
					{#if uploads.length}
						<button type="button" class="btn" aria-expanded={picking} aria-controls="img-picker" onclick={() => (picking = !picking)} disabled={pending}><Icon name="image" size="sm" /> Choose an uploaded image</button>
					{/if}
					{#if chosenFile || existing}
						<button type="button" class="btn ghost" onclick={clearChoice}>Keep the current image</button>
					{/if}
				</div>
				<p class="hint small">PNG, JPEG, WebP or GIF, up to {MAX_MB} MB. Transparent backgrounds are kept.</p>
				{#if chosenFile}<p class="chosen">New image: <strong>{chosenFile.name}</strong> (not saved yet)</p>{/if}
				{#if existing}<p class="chosen">Uploaded image chosen (not saved yet)</p>{/if}

				{#if picking}
					<div id="img-picker" class="picker" role="group" aria-label="Images uploaded to this campaign">
						{#each uploads as u (u)}
							<button type="button" class="tile" class:on={u === current} aria-pressed={u === current} onclick={() => pickExisting(u)}>
								<img src={uploadUrl(slug, u, 96)} alt="" loading="lazy" decoding="async" />
								<span class="sr-only">Use image {u}</span>
							</button>
						{/each}
					</div>
				{/if}

				{#if current || chosenFile}
					<fieldset>
						<legend>Description</legend>
						<label for="img-alt">Text for screen readers <span class="opt">(describe what the picture shows)</span></label>
						<input id="img-alt" name="alt" bind:value={f.alt} maxlength={ALT_MAX} placeholder="A weathered elf in a green cloak, holding a lantern" autocomplete="off" />
						<label for="img-cap">Caption <span class="opt">(optional)</span></label>
						<input id="img-cap" name="caption" bind:value={f.caption} maxlength={CAPTION_MAX} autocomplete="off" />
						<div class="two">
							<div>
								<label for="img-credit">Artist <span class="opt">(optional)</span></label>
								<input id="img-credit" name="credit" bind:value={f.credit} maxlength={CREDIT_MAX} autocomplete="off" />
							</div>
							<div>
								<label for="img-src">Source link <span class="opt">(optional)</span></label>
								<input id="img-src" name="sourceUrl" type="url" bind:value={f.sourceUrl} placeholder="https://" autocomplete="off" />
							</div>
						</div>
						<div class="checks">
							<label class="check"><input type="checkbox" name="showCaption" bind:checked={f.showCaption} /> Show the caption</label>
							<label class="check"><input type="checkbox" name="showCredit" bind:checked={f.showCredit} /> Show the artist and source</label>
						</div>
					</fieldset>

					<fieldset>
						<legend>Placement</legend>
						<div class="layouts" role="radiogroup" aria-label="Placement">
							{#each FIGURE_LAYOUTS as l (l.id)}
								<label class="layout" class:on={f.layout === l.id}>
									<input type="radio" name="layout" value={l.id} bind:group={f.layout} />
									<span class="glyph g-{l.id}" aria-hidden="true"><i></i><b></b><b></b></span>
									<span>{l.label}</span>
								</label>
							{/each}
						</div>
						<p class="hint small">{layoutHint}</p>
					</fieldset>

					<fieldset>
						<legend>Display</legend>
						<div class="opts">
							<label>Size <select name="size" bind:value={f.size}>{#each FIGURE_SIZES as o (o.id)}<option value={o.id}>{o.label}</option>{/each}</select></label>
							<label>Shape <select name="aspect" bind:value={f.aspect}>{#each FIGURE_ASPECTS as o (o.id)}<option value={o.id}>{o.label}</option>{/each}</select></label>
							<label
								>Fit <select name="fit" bind:value={f.fit} disabled={f.aspect === 'original'}><option value="cover">Cover (fill, crop edges)</option><option value="contain">Contain (whole image)</option></select></label
							>
							<label>Keep in view <select name="focus" bind:value={f.focus}>{#each FIGURE_FOCUS as o (o.id)}<option value={o.id}>{o.label}</option>{/each}</select></label>
							<label>Corners <select name="radius" bind:value={f.radius}><option value="theme">Theme</option><option value="none">Square</option><option value="round">Extra round</option></select></label>
						</div>
						{#if f.aspect === 'original'}<input type="hidden" name="fit" value={f.fit} />{/if}
						<label class="check"><input type="checkbox" name="border" bind:checked={f.border} /> Border and shadow</label>
					</fieldset>
				{/if}
			</div>

			<div class="preview" aria-label="Preview">
				<p class="kicker">Preview</p>
				{#if current || chosenFile}
					<div class="mock layout-{f.layout} size-{f.size}">
						{#if f.layout === 'hidden'}
							<p class="hidden-note"><Icon name="eye-off" size="sm" /> Not shown on the entry page. Cards, search and links still use it.</p>
						{:else}
							<div class="mock-fig">
								<EntryFigure {slug} file={current ?? ''} figure={f} {name} previewSrc={shown} inert />
							</div>
							{#if f.layout === 'left' || f.layout === 'right'}
								<div class="mock-info">
									<strong>{name}</strong>
									{#if summary}<p>{summary}</p>{/if}
									<span class="line"></span><span class="line short"></span><span class="line"></span>
								</div>
							{/if}
						{/if}
					</div>
				{:else}
					<p class="empty">No image yet. The entry uses its generated art, or none.</p>
				{/if}
			</div>
		</div>

		{#if clientError || (error && !errorHidden)}<p class="form-error" role="alert">{clientError || error}</p>{/if}
		<div class="foot">
			{#if current || chosenFile}
				<button class="btn primary" disabled={pending || !changed}>{pending ? 'Saving…' : 'Save image'}</button>
			{/if}
			{#if picture}
				<button class="btn ghost" name="clear" value="1" disabled={pending}><Icon name="trash-2" size="sm" /> Remove image</button>
			{/if}
			<span class="status" role="status">{status || (saved === 'saved' ? 'Image saved.' : saved === 'removed' ? 'Image removed.' : '')}</span>
		</div>
	</form>
</section>

<style>
	.image-editor {
		max-width: 64rem;
		margin-top: 2rem;
		padding: 1rem 1.1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		box-shadow: none;
		scroll-margin-top: 1rem;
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
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 22rem);
		gap: 1.5rem;
		align-items: start;
	}
	.source {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.chosen {
		font-size: 0.9rem;
	}
	.picker {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
		gap: 0.4rem;
		max-height: 16rem;
		overflow: auto;
		padding: 0.5rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		background:
			repeating-conic-gradient(color-mix(in srgb, var(--ink) 6%, transparent) 0 25%, transparent 0 50%) 0 0 / 14px 14px;
	}
	.tile {
		aspect-ratio: 1;
		padding: 0;
		border: 2px solid transparent;
		border-radius: var(--radius-sm);
		background: none;
		overflow: hidden;
		cursor: pointer;
	}
	.tile img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.tile.on {
		border-color: var(--accent);
	}
	.tile:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	fieldset {
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.7rem 0.85rem 0.85rem;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		min-width: 0;
	}
	legend {
		font-weight: 700;
		padding: 0 0.3rem;
	}
	label {
		font-weight: 600;
		font-size: 0.9rem;
	}
	.opt {
		font-weight: 400;
		color: var(--ink-3);
	}
	input:not([type='checkbox']):not([type='radio']),
	select {
		width: 100%;
		padding: 0.45rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-weight: 400;
	}
	.two {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0.4rem 0.8rem;
	}
	.two div {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1.25rem;
		margin-top: 0.2rem;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-weight: 400;
	}
	.opts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: 0.6rem 0.8rem;
	}
	.opts label {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.layouts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.5rem;
	}
	.layout {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.35rem;
		padding: 0.55rem 0.4rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		font-weight: 600;
		cursor: pointer;
		text-align: center;
	}
	.layout.on {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
		background: color-mix(in srgb, var(--accent) 8%, transparent);
	}
	.layout input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.layout:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* tiny drawings of each placement */
	.glyph {
		display: grid;
		width: 3.2rem;
		height: 2.2rem;
		gap: 3px;
		padding: 3px;
		border: 1px solid var(--rule-strong);
		border-radius: 3px;
		grid-template-columns: 1fr 1.4fr;
		grid-template-rows: 1fr 1fr;
	}
	.glyph i {
		background: var(--accent);
		border-radius: 2px;
		grid-row: span 2;
		opacity: 0.85;
	}
	.glyph b {
		background: var(--ink-3);
		border-radius: 1px;
		opacity: 0.45;
	}
	.g-right i {
		order: 2;
	}
	.g-center,
	.g-full {
		grid-template-columns: 1fr;
		grid-template-rows: 1.4fr 0.4fr 0.4fr;
	}
	.g-center i {
		grid-row: auto;
		width: 55%;
		justify-self: center;
	}
	.g-full i {
		grid-row: auto;
	}
	.g-hidden {
		grid-template-columns: 1fr;
		grid-template-rows: 1fr 1fr;
	}
	.g-hidden i {
		display: none;
	}
	/* preview */
	.preview {
		position: sticky;
		top: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.75rem;
		border: var(--border-w, 1px) dashed var(--rule-strong);
		border-radius: var(--radius);
		background: var(--paper);
		min-width: 0;
	}
	.mock {
		display: grid;
		gap: 0.75rem;
		align-items: start;
		grid-template-columns: minmax(0, 1fr);
	}
	.mock.layout-left {
		grid-template-columns: 45% minmax(0, 1fr);
	}
	.mock.layout-right {
		grid-template-columns: minmax(0, 1fr) 45%;
	}
	.mock.layout-left.size-small,
	.mock.layout-right.size-small {
		grid-template-columns: 35% minmax(0, 1fr);
	}
	.mock.layout-right.size-small {
		grid-template-columns: minmax(0, 1fr) 35%;
	}
	.mock.layout-left.size-large {
		grid-template-columns: 55% minmax(0, 1fr);
	}
	.mock.layout-right.size-large {
		grid-template-columns: minmax(0, 1fr) 55%;
	}
	.mock.layout-right .mock-fig {
		order: 2;
	}
	.mock.layout-center .mock-fig {
		width: 70%;
		justify-self: center;
	}
	.mock.layout-center.size-small .mock-fig {
		width: 50%;
	}
	.mock.layout-center.size-large .mock-fig {
		width: 90%;
	}
	.mock-info {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.8rem;
		min-width: 0;
	}
	.mock-info p {
		color: var(--ink-2);
		font-style: italic;
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
	}
	.line {
		height: 0.45rem;
		border-radius: 2px;
		background: var(--rule);
	}
	.line.short {
		width: 60%;
	}
	.hidden-note,
	.empty {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.status {
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.form-error {
		color: var(--hidden);
		font-weight: 700;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	@media (max-width: 800px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.preview {
			position: static;
			order: -1;
		}
	}
</style>
