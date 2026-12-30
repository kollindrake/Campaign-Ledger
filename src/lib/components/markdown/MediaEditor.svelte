<script lang="ts">
	import { onDestroy } from 'svelte';
	import { MEDIA_ACCEPT, MEDIA_FORMATS, mediaKind } from '#lib/media';
	import { imageToMarkdown } from '#lib/richtext';
	import type { ImageAttrs, MediaKind, RichBlock } from '#lib/types';
	import Icon from '../Icon.svelte';
	import Modal from '../relations/Modal.svelte';
	import RichText from '../RichText.svelte';
	import { uploadMedia } from './media-upload';

	// The form behind the Markdown editor's Video and Audio buttons, the
	// counterpart of PictureEditor: it hands back one line's settings. It sits
	// inside the entry's own form, so none of its fields carry a name and Enter
	// never submits.
	let {
		kind,
		media,
		slug,
		render,
		onSave,
		onRemove,
		onClose
	}: {
		kind: MediaKind;
		/** the video or audio to edit, or null for a new one */
		media: ImageAttrs | null;
		slug: string;
		render: (markdown: string) => RichBlock[];
		onSave: (media: ImageAttrs) => void;
		onRemove: () => void;
		onClose: () => void;
	} = $props();

	type Position = NonNullable<ImageAttrs['align']>;
	const POSITIONS: { id: Position; label: string }[] = [
		{ id: 'center', label: 'Centred' },
		{ id: 'wide', label: 'Full width' },
		{ id: 'right', label: 'Right, text beside it' },
		{ id: 'left', label: 'Left, text beside it' }
	];

	// svelte-ignore state_referenced_locally
	const fresh = !media;
	// svelte-ignore state_referenced_locally
	let src = $state(media?.src ?? '');
	// svelte-ignore state_referenced_locally
	let title = $state(media?.alt ?? '');
	// svelte-ignore state_referenced_locally
	let caption = $state(media?.caption ?? '');
	// svelte-ignore state_referenced_locally
	let position = $state<Position>(media?.align ?? 'center');
	let status = $state('');
	let failed = $state(false);
	let uploading = $state(false);
	let fileInput = $state<HTMLInputElement>();
	let closed = false;
	onDestroy(() => (closed = true));

	/** what the chosen file turned out to be: a video file can hold only sound */
	const actual = $derived(mediaKind(src) ?? kind);
	const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
	const current = $derived<ImageAttrs>({
		src,
		alt: flat(title) || (actual === 'video' ? 'Video' : 'Audio'),
		...(flat(caption) ? { caption: flat(caption) } : {}),
		...(position === 'center' ? {} : { align: position })
	});
	const preview = $derived(src ? render(imageToMarkdown(current)) : []);

	async function pick(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		failed = false;
		status = 'Checking the file…';
		const r = await uploadMedia(file, slug, { onprogress: (p) => (status = p < 100 ? `Uploading… ${p}%` : 'Finishing…'), cancelled: () => closed });
		if (!r) return;
		uploading = false;
		if ('error' in r) {
			failed = true;
			status = r.error;
			return;
		}
		status = 'Uploaded.';
		src = r.file;
		if (!title.trim()) title = file.name.replace(/\.\w+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 300);
	}
	function onkeydown(ev: KeyboardEvent) {
		if (ev.key === 'Enter' && ev.target instanceof HTMLInputElement) ev.preventDefault();
	}
</script>

<Modal open title={`${fresh ? 'Add' : 'Edit'} ${kind === 'video' ? (fresh ? 'a video' : 'video') : 'audio'}`} {onClose}>
	<!-- svelte-ignore a11y_no_static_element_interactions (only stops Enter from submitting the page's form) -->
	<div class="form" {onkeydown}>
		<div>
			<button type="button" class="btn" class:primary={!src} disabled={uploading} onclick={() => fileInput?.click()}><Icon name="upload" size="sm" /> {src ? 'Choose another file' : kind === 'video' ? 'Choose a video' : 'Choose an audio file'}</button>
			<input bind:this={fileInput} type="file" accept={MEDIA_ACCEPT[kind]} hidden onchange={pick} aria-label="{kind === 'video' ? 'Video' : 'Audio'} for the text" />
			<span class="status" class:failed role={failed ? 'alert' : 'status'}>{status || MEDIA_FORMATS[kind]}</span>
		</div>
		<label>Title <input bind:value={title} maxlength="300" placeholder={actual === 'video' ? 'Names the video for screen readers' : 'Shown above the player'} autocomplete="off" /></label>
		<label>Caption <input bind:value={caption} maxlength="300" placeholder="Shown under the player (optional)" autocomplete="off" /></label>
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
