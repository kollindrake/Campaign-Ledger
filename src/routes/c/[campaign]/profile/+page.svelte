<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';

	let { data, form } = $props();

	// The avatar is a DiceBear identicon drawn from random digits around the
	// username. Generate a new one, or upload your own picture instead.
	let uploadError = $state<string | null>(null);
	let uploading = $state(false);
	let uploaded = $state<string | null>(null);
	let fileInput: HTMLInputElement;

	// ---------- download ----------

	const fileBase = $derived(`avatar-${data.me.username || 'me'}`);
	function save(blob: Blob, name: string) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
	async function downloadPng() {
		const img = new Image();
		img.src = data.me.src;
		await img.decode();
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 512;
		const ctx = canvas.getContext('2d')!;
		const side = Math.min(img.naturalWidth || 512, img.naturalHeight || 512);
		ctx.drawImage(img, ((img.naturalWidth || 512) - side) / 2, ((img.naturalHeight || 512) - side) / 2, side, side, 0, 0, 512, 512);
		canvas.toBlob((b) => b && save(b, `${fileBase}.png`), 'image/png');
	}
	async function downloadSvg() {
		const res = await fetch(data.me.identicon);
		if (res.ok) save(new Blob([await res.text()], { type: 'image/svg+xml' }), `${fileBase}.svg`);
	}

	// ---------- upload ----------

	/** Crop to a centred square and scale to at most 512 px before sending (animated GIFs go as they are). */
	async function prepare(file: File): Promise<Blob> {
		if (file.type === 'image/gif') return file;
		const url = URL.createObjectURL(file);
		try {
			const img = new Image();
			img.src = url;
			await img.decode();
			const side = Math.min(img.naturalWidth, img.naturalHeight);
			const out = Math.min(512, side);
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = out;
			canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
			const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.9));
			// older browsers fall back to PNG for an unsupported type
			return blob && blob.size < file.size ? blob : file;
		} catch {
			return file; // the server checks it either way
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async function upload() {
		const file = fileInput.files?.[0];
		uploadError = null;
		uploaded = null;
		if (!file) return;
		if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
			uploadError = 'Use a PNG, JPEG, WebP or GIF image.';
			fileInput.value = '';
			return;
		}
		uploading = true;
		try {
			const blob = await prepare(file);
			if (blob.size > data.maxBytes) {
				uploadError = 'Profile images can be up to 2 MB.';
				return;
			}
			const body = new FormData();
			body.set('image', blob, file.name);
			const res = await fetch('?/upload', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
			const out = deserialize(await res.text());
			if (out.type === 'failure') uploadError = String(out.data?.error ?? 'That image could not be used.');
			else if (out.type !== 'success') uploadError = 'The upload failed. Please try again.';
			else {
				await invalidateAll();
				uploaded = 'Profile image uploaded.';
			}
		} finally {
			uploading = false;
			fileInput.value = '';
		}
	}
</script>

<svelte:head><title>Profile · Your account · {data.campaign.name}</title></svelte:head>

<div class="profile-page">
	{#if uploaded ?? form?.saved}<p class="flash" role="status">{uploaded ?? form?.saved}</p>{/if}
	{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
	<section class="panel" aria-labelledby="name-h">
		<h2 id="name-h">Display name</h2>
		<form method="POST" action="?/name" class="ledger-form name-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="field">
				<label for="display-name">Shown to everyone in this campaign</label>
				<input id="display-name" name="name" value={form?.nameValue ?? data.me.name} maxlength="80" required autocomplete="nickname" aria-invalid={!!form?.nameError} aria-describedby={form?.nameError ? 'name-error' : undefined} />
			</div>
			<button class="btn">Save name</button>
			{#if form?.nameError}<p class="form-error" id="name-error" role="alert">{form.nameError}</p>{/if}
		</form>
	</section>


	<section class="studio" aria-labelledby="avatar-h">
		<div class="preview">
			<h2 id="avatar-h">Avatar</h2>
			<div class="big">
				<UserAvatar user={{ id: data.me.id, name: data.me.name }} src={data.me.src} size={208} />
			</div>
			<p class="hint" aria-live="polite">
				{#if data.me.image}Showing your uploaded picture.
				{:else}Your generated avatar, made for <strong>{data.me.username}</strong>.{/if}
			</p>
			<form method="POST" action="?/regenerate" use:enhance class="regen">
				<button class="btn">Generate new profile picture</button>
			</form>
			<div class="tools">
				<button type="button" class="btn ghost" onclick={downloadPng}>Download PNG</button>
				{#if !data.me.image}<button type="button" class="btn ghost" onclick={downloadSvg}>Download SVG</button>{/if}
			</div>
		</div>

		<div class="controls">
			<h3>Use your own picture</h3>
			<p class="hint">Everyone gets a generated avatar. Upload a picture to show it instead, everywhere your avatar appears.</p>
			<div class="upload">
				<label class="btn file" class:busy={uploading}>
					<input bind:this={fileInput} type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} disabled={uploading} />
					{uploading ? 'Uploading…' : data.me.image ? 'Replace picture' : 'Upload picture'}
				</label>
				<span class="hint">PNG, JPEG, WebP or GIF, up to 2 MB. Cropped to a square.</span>
				{#if uploadError}<p class="form-error" role="alert">{uploadError}</p>{/if}
			</div>
			{#if data.me.image}
				<div class="identicon-back">
					<UserAvatar user={{ id: data.me.id, name: data.me.name }} src={data.me.identicon} size={56} decorative />
					<form method="POST" action="?/reset" use:enhance>
						<button class="btn ghost">Remove picture and use my generated avatar</button>
					</form>
				</div>
			{/if}
		</div>
	</section>
</div>

<style>
	.name-form {
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.6rem;
	}
	.name-form .field {
		flex: 1 1 16rem;
		margin: 0;
	}
	.studio {
		display: grid;
		grid-template-columns: minmax(0, 17rem) minmax(0, 1fr);
		gap: 2rem;
		align-items: start;
	}
	h2 {
		font-size: 1.1rem;
		margin: 0 0 0.75rem;
	}
	h3 {
		font-size: 1rem;
		margin: 0 0 0.4rem;
	}
	.controls {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.regen .btn {
		width: 100%;
	}
	.identicon-back {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		flex-wrap: wrap;
	}
	.preview {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		position: sticky;
		top: 1rem;
	}
	.big {
		display: flex;
		justify-content: center;
		padding: 1rem;
		border: 1px solid var(--rule);
		border-radius: 14px;
		background: var(--surface, #fff);
	}
	.tools,
	.upload {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.file {
		position: relative;
		cursor: pointer;
	}
	.file input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.file:focus-within {
		outline: 2px solid var(--accent-l, #2a9d8f);
		outline-offset: 2px;
	}
	.busy {
		opacity: 0.7;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	@media (max-width: 760px) {
		.studio {
			grid-template-columns: 1fr;
		}
		.preview {
			position: static;
		}
	}
</style>
