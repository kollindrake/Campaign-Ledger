<script lang="ts">
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import { avatarDataUri, avatarSvg, cleanInitials, initialsOf, type AvatarPrefs } from '#lib/avatar/generate';

	let { data, form } = $props();

	// The editor works on a copy; nothing is stored until Save.
	const stored = () => ({
		prefs: { ...data.me.prefs },
		useColor: !!data.me.prefs.color,
		color: data.me.prefs.color ?? data.palettes.find((p) => p.id === data.me.prefs.palette)!.colors[0],
		initials: data.me.prefs.initials ?? '',
		// with an uploaded image, the generated-art controls only take over once chosen
		showImage: !!data.me.image
	});
	const start = stored();
	let prefs = $state<AvatarPrefs>(start.prefs);
	let useColor = $state(start.useColor);
	let color = $state(start.color);
	let initialsText = $state(start.initials);
	let showImage = $state(start.showImage);
	let uploadError = $state<string | null>(null);
	let uploading = $state(false);
	let uploaded = $state<string | null>(null);
	let fileInput: HTMLInputElement;

	// After Save / Upload / Reset the page data reloads: start again from what's stored.
	let loadedFrom = (() => data.me.src)();
	$effect(() => {
		if (data.me.src !== loadedFrom) {
			loadedFrom = data.me.src;
			undo();
		}
	});

	const live = $derived<AvatarPrefs>({ ...prefs, color: useColor ? color.toLowerCase() : null, initials: cleanInitials(initialsText) });
	const input = $derived({ seed: data.me.id, name: data.me.name, prefs: live });
	const preview = $derived(showImage && data.me.image ? data.me.image : avatarDataUri(input));
	const thumbs = $derived(data.styles.map((s) => ({ ...s, src: avatarDataUri({ ...input, prefs: { ...live, style: s.id, showInitials: false } }) })));
	const isOriginal = $derived(!data.me.image && JSON.stringify(data.me.prefs) === JSON.stringify(data.me.original));
	const dirty = $derived(JSON.stringify(live) !== JSON.stringify(data.me.prefs) || (!!data.me.image && !showImage));

	function pickPalette(id: string) {
		prefs.palette = id as AvatarPrefs['palette'];
		if (!useColor) color = data.palettes.find((p) => p.id === id)!.colors[0];
		showImage = false;
	}

	function randomize() {
		const r = (n: number) => Math.floor(Math.random() * n);
		prefs.style = data.styles[r(data.styles.length)].id;
		prefs.palette = data.palettes[r(data.palettes.length)].id as AvatarPrefs['palette'];
		prefs.variant = 1 + r(2 ** 30);
		useColor = false;
		color = data.palettes.find((p) => p.id === prefs.palette)!.colors[0];
		showImage = false;
	}

	function undo() {
		const s = stored();
		prefs = s.prefs;
		useColor = s.useColor;
		color = s.color;
		initialsText = s.initials;
		showImage = s.showImage;
	}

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
		img.src = preview;
		await img.decode();
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 512;
		const ctx = canvas.getContext('2d')!;
		const side = Math.min(img.naturalWidth || 512, img.naturalHeight || 512);
		ctx.drawImage(img, ((img.naturalWidth || 512) - side) / 2, ((img.naturalHeight || 512) - side) / 2, side, side, 0, 0, 512, 512);
		canvas.toBlob((b) => b && save(b, `${fileBase}.png`), 'image/png');
	}
	function downloadSvg() {
		save(new Blob([avatarSvg(input)], { type: 'image/svg+xml' }), `${fileBase}.svg`);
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
				<UserAvatar user={{ id: data.me.id, name: data.me.name }} src={preview} size={208} />
			</div>
			<p class="hint" aria-live="polite">
				{#if showImage && data.me.image}Showing your uploaded image.
				{:else if isOriginal && !dirty}Your original generated avatar.
				{:else if dirty}Preview, not saved yet.
				{:else}Your generated avatar.{/if}
			</p>
			<div class="tools">
				<button type="button" class="btn" onclick={randomize}>Randomize</button>
				<button type="button" class="btn ghost" onclick={downloadPng}>Download PNG</button>
				{#if !(showImage && data.me.image)}<button type="button" class="btn ghost" onclick={downloadSvg}>Download SVG</button>{/if}
			</div>
			<div class="upload">
				<label class="btn ghost file" class:busy={uploading}>
					<input bind:this={fileInput} type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} disabled={uploading} />
					{uploading ? 'Uploading…' : data.me.image ? 'Replace image' : 'Upload image'}
				</label>
				<span class="hint">PNG, JPEG, WebP or GIF, up to 2 MB. Cropped to a square.</span>
				{#if uploadError}<p class="form-error" role="alert">{uploadError}</p>{/if}
			</div>
			<form method="POST" action="?/reset" use:enhance class="reset">
				<button class="btn ghost small" disabled={isOriginal && !dirty}>Reset to original avatar</button>
			</form>
		</div>

		<form method="POST" action="?/save" class="ledger-form controls" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<input type="hidden" name="style" value={prefs.style} />
			<input type="hidden" name="palette" value={prefs.palette} />
			<input type="hidden" name="variant" value={prefs.variant} />
			{#if data.me.image}
				<fieldset>
					<legend>Show</legend>
					<label class="check"><input type="radio" name="source" checked={showImage} onchange={() => (showImage = true)} /> My uploaded image</label>
					<label class="check"><input type="radio" name="source" checked={!showImage} onchange={() => (showImage = false)} /> Generated art</label>
					<input type="hidden" name="useGenerated" value={showImage ? '' : 'on'} />
				</fieldset>
			{/if}

			<fieldset>
				<legend>Style</legend>
				<div class="styles">
					{#each thumbs as s (s.id)}
						<label class="style" class:on={prefs.style === s.id}>
							<input type="radio" name="style-pick" value={s.id} checked={prefs.style === s.id} onchange={() => ((prefs.style = s.id), (showImage = false))} />
							<img src={s.src} alt="" width="56" height="56" />
							<span>{s.label}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<fieldset>
				<legend>Color palette</legend>
				<div class="palettes">
					{#each data.palettes as p (p.id)}
						<label class="palette" class:on={prefs.palette === p.id}>
							<input type="radio" name="palette-pick" value={p.id} checked={prefs.palette === p.id} onchange={() => pickPalette(p.id)} />
							<span class="swatches" aria-hidden="true">{#each p.colors.slice(0, 5) as c}<i style="background:{c}"></i>{/each}</span>
							<span>{p.label}</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<div class="row">
				<div class="field">
					<label class="check"><input type="checkbox" name="useColor" bind:checked={useColor} onchange={() => (showImage = false)} /> Primary color</label>
					<input type="color" name="color" bind:value={color} disabled={!useColor} aria-label="Primary color" oninput={() => ((useColor = true), (showImage = false))} />
				</div>
				<div class="field">
					<label for="initials">Initials <span class="hint">optional, up to 3</span></label>
					<input id="initials" name="initials" bind:value={initialsText} maxlength="3" placeholder={initialsOf(data.me.name)} autocomplete="off" oninput={() => (showImage = false)} />
					<label class="check"><input type="checkbox" name="showInitials" bind:checked={prefs.showInitials} onchange={() => (showImage = false)} /> Show initials on the art</label>
					{#if prefs.style === 'monogram'}<span class="hint">Monogram always shows them.</span>{/if}
				</div>
			</div>

			<div class="actions">
				<button class="btn primary" disabled={!dirty}>Save avatar</button>
				<button type="button" class="btn ghost" onclick={undo} disabled={!dirty}>Undo changes</button>
			</div>
		</form>
	</section>
</div>

<style>
	.name-form {
		display: flex;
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
	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 1.1rem;
	}
	legend {
		font-weight: 600;
		margin-bottom: 0.5rem;
	}
	.styles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
		gap: 0.5rem;
	}
	.style,
	.palette {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.4rem;
		border: 1px solid var(--rule);
		border-radius: 10px;
		cursor: pointer;
		font-size: 0.85rem;
		background: var(--surface, #fff);
	}
	.style {
		flex-direction: column;
		text-align: center;
	}
	.style img {
		border-radius: 50%;
	}
	.style input,
	.palette input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.style.on,
	.palette.on {
		border-color: var(--accent-l, #2a9d8f);
		box-shadow: 0 0 0 2px var(--accent-l, #2a9d8f);
	}
	.style:focus-within,
	.palette:focus-within {
		outline: 2px solid var(--accent-l, #2a9d8f);
		outline-offset: 2px;
	}
	.palettes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 0.5rem;
	}
	.swatches {
		display: flex;
		border-radius: 6px;
		overflow: hidden;
		flex: none;
	}
	.swatches i {
		width: 0.85rem;
		height: 1.4rem;
	}
	.row {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 1rem;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: normal;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		margin-top: 1rem;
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
