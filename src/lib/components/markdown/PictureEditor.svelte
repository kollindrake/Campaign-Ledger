<script lang="ts">
	import { imageToMarkdown } from '#lib/richtext';
	import type { ImageAttrs, RichBlock } from '#lib/types';
	import { uploadImage } from '../builder/upload';
	import Icon from '../Icon.svelte';
	import Modal from '../relations/Modal.svelte';
	import RichText from '../RichText.svelte';

	// The form behind the Markdown editor's Picture button. It hands back one
	// image line's settings; the editor writes it into the text. It sits inside
	// the entry's own form, so none of its fields carry a name and Enter never
	// submits.
	let {
		image,
		uploadAction,
		render,
		onSave,
		onRemove,
		onClose
	}: {
		/** the picture to edit, or null for a new one */
		image: ImageAttrs | null;
		uploadAction: string;
		render: (markdown: string) => RichBlock[];
		onSave: (image: ImageAttrs) => void;
		onRemove: () => void;
		onClose: () => void;
	} = $props();

	type Position = NonNullable<ImageAttrs['align']>;
	const POSITIONS: { id: Position; label: string }[] = [
		{ id: 'right', label: 'Right, text beside it' },
		{ id: 'left', label: 'Left, text beside it' },
		{ id: 'center', label: 'Centred' },
		{ id: 'wide', label: 'Full width' }
	];
	const SAMPLE = 'The entry’s text runs beside the picture and carries on underneath it. '.repeat(5);

	// svelte-ignore state_referenced_locally
	const fresh = !image;
	// svelte-ignore state_referenced_locally
	let src = $state(image?.src ?? '');
	// svelte-ignore state_referenced_locally
	let alt = $state(image?.alt ?? '');
	// svelte-ignore state_referenced_locally
	let caption = $state(image?.caption ?? '');
	// svelte-ignore state_referenced_locally
	let position = $state<Position>(image ? (image.align ?? 'center') : 'right');
	let status = $state('');
	let failed = $state(false);
	let uploading = $state(false);
	let fileInput = $state<HTMLInputElement>();

	const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
	const current = $derived<ImageAttrs>({
		src,
		alt: flat(alt) || flat(caption) || 'Picture',
		...(flat(caption) ? { caption: flat(caption) } : {}),
		...(position === 'center' ? {} : { align: position })
	});
	const preview = $derived(src ? render(imageToMarkdown(current) + (position === 'left' || position === 'right' ? `\n\n${SAMPLE}` : '')) : []);

	async function pick(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		failed = false;
		status = 'Uploading picture…';
		const r = await uploadImage(file, uploadAction);
		uploading = false;
		if ('error' in r) {
			failed = true;
			status = r.error;
			return;
		}
		status = 'Picture uploaded.';
		src = r.file;
	}
	function onkeydown(ev: KeyboardEvent) {
		if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.preventDefault();
	}
</script>

<Modal open title={fresh ? 'Add a picture' : 'Edit picture'} {onClose}>
	<!-- svelte-ignore a11y_no_static_element_interactions (only stops Enter from submitting the page's form) -->
	<div class="form" {onkeydown}>
		<div>
			<button type="button" class="btn" class:primary={!src} disabled={uploading} onclick={() => fileInput?.click()}><Icon name="image" size="sm" /> {src ? 'Choose another picture' : 'Choose a picture'}</button>
			<input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={pick} aria-label="Picture for the text" />
			<span class="status" class:failed role={failed ? 'alert' : 'status'}>{status}</span>
		</div>
		<label>Caption <input bind:value={caption} maxlength="300" placeholder="Shown under the picture (optional)" autocomplete="off" /></label>
		<label>Description <input bind:value={alt} maxlength="300" placeholder="What the picture shows, for screen readers" autocomplete="off" /></label>
		<label
			>Position
			<select bind:value={position}>
				{#each POSITIONS as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
			</select>
		</label>
		{#if src}
			<div class="preview" role="group" aria-label="Preview">
				<p class="kicker">Preview</p>
				<div class="lore"><RichText body={preview} /></div>
			</div>
		{/if}
	</div>
	<div class="foot">
		<button type="button" class="btn" class:primary={!!src} disabled={!src || uploading} onclick={() => onSave($state.snapshot(current))}>{fresh ? 'Add to the text' : 'Update the text'}</button>
		<button type="button" class="btn ghost" onclick={onClose}>Cancel</button>
		{#if !fresh}<button type="button" class="btn ghost remove" onclick={onRemove}><Icon name="trash-2" size="sm" /> Remove</button>{/if}
	</div>
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	input:not([type='file']),
	select {
		width: 100%;
		min-width: 0;
		padding: 0.4rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		font: 400 0.9375rem/1.4 var(--font-ui);
	}
	.preview {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	.preview .lore {
		max-width: none;
	}
	.status {
		margin-left: 0.5rem;
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.failed {
		color: var(--tone-rival);
	}
	.foot {
		position: sticky;
		bottom: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		margin: 1rem -1.1rem -1.1rem;
		padding: 0.7rem 1.1rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
	}
	.remove {
		margin-left: auto;
	}
</style>
