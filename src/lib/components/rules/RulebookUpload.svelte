<script lang="ts">
	// Add a rulebook: pick or drop a PDF, and it starts uploading at once in
	// small pieces (so any size up to the limit fits under the server's request
	// limit) while the Game Master fills in the title. PDF.js reads the file in
	// the browser first: that checks it opens, counts its pages, suggests a
	// title from its metadata and draws the first page for the library card.
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { documentOptions, loadPdfjs } from '#lib/pdf/pdfjs';
	import RulebookFields from './RulebookFields.svelte';

	let {
		slug,
		maxBytes,
		chunkBytes,
		shelves,
		onadded
	}: { slug: string; maxBytes: number; chunkBytes: number; shelves: string[]; onadded?: () => void } = $props();

	let fileInput = $state<HTMLInputElement>();
	let dragging = $state(false);
	let picked = $state<File | null>(null);
	let title = $state('');
	let pages = $state<number | null>(null);
	let cover = $state<Blob | null>(null);
	let coverUrl = $state<string | null>(null);
	let stored = $state<string | null>(null);
	let sent = $state(0);
	let error = $state('');
	let busy = $state(false);
	/** PDF.js is still reading the file (page count, title, cover) */
	let inspecting = $state(false);
	let run = 0;

	const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
	const percent = $derived(picked ? Math.round((sent / picked.size) * 100) : 0);

	function reset() {
		run++;
		picked = null;
		title = '';
		pages = null;
		cover = null;
		if (coverUrl) URL.revokeObjectURL(coverUrl);
		coverUrl = null;
		stored = null;
		sent = 0;
		error = '';
		busy = false;
		inspecting = false;
		if (fileInput) fileInput.value = '';
	}

	async function choose(file: File | undefined) {
		if (!file) return;
		reset();
		const mine = run;
		if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
			error = 'Choose a PDF file.';
			return;
		}
		if (file.size > maxBytes) {
			error = `That PDF is ${mb(file.size)}. Rulebooks can be up to ${mb(maxBytes)}.`;
			return;
		}
		picked = file;
		title = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
		inspecting = true;
		const inspected = inspect(file, mine);
		const uploaded = upload(file, mine);
		const ok = await inspected;
		if (mine === run) inspecting = false;
		if (!ok && mine === run) {
			error ||= 'That PDF could not be opened, so players wouldn’t be able to read it.';
			picked = null;
			run++;
			return;
		}
		await uploaded;
	}

	/** Open the PDF locally: page count, a title from its metadata, a picture of page 1. */
	async function inspect(file: File, mine: number): Promise<boolean> {
		const url = URL.createObjectURL(file);
		try {
			const { lib } = await loadPdfjs();
			const task = lib.getDocument(documentOptions(lib, url));
			let pdf;
			try {
				pdf = await task.promise;
			} catch (e) {
				if ((e as { name?: string })?.name === 'PasswordException') error = 'This PDF is protected with a password. Upload an unlocked copy so players can read it.';
				return false;
			}
			try {
				if (mine !== run) return true;
				pages = pdf.numPages;
				const meta = await pdf.getMetadata().catch(() => null);
				const metaTitle = (meta?.info as { Title?: string } | undefined)?.Title?.trim();
				if (metaTitle && metaTitle.length > 2 && mine === run) title = metaTitle.slice(0, 120);
				const page = await pdf.getPage(1);
				const base = page.getViewport({ scale: 1 });
				const vp = page.getViewport({ scale: 480 / base.width });
				const canvas = document.createElement('canvas');
				canvas.width = Math.floor(vp.width);
				canvas.height = Math.floor(vp.height);
				const ctx = canvas.getContext('2d')!;
				ctx.fillStyle = '#fff';
				ctx.fillRect(0, 0, canvas.width, canvas.height);
				await page.render({ canvas, viewport: vp, background: '#ffffff' }).promise;
				const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
				if (blob && mine === run) {
					cover = blob;
					coverUrl = URL.createObjectURL(blob);
				}
			} catch {
				/* no picture; the card shows an icon instead */
			} finally {
				await task.destroy();
			}
			return true;
		} catch {
			// the reader failed to load: let the server decide
			return true;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async function upload(file: File, mine: number) {
		const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
		let offset = 0;
		while (offset < file.size || (offset === 0 && file.size === 0)) {
			if (mine !== run) return;
			const piece = file.slice(offset, Math.min(file.size, offset + chunkBytes));
			let res: Response | null = null;
			for (let attempt = 0; attempt < 4; attempt++) {
				try {
					res = await fetch(`/c/${slug}/rules/upload`, {
						method: 'POST',
						headers: {
							'content-type': 'application/octet-stream',
							'x-upload-id': id,
							'x-upload-offset': String(offset),
							'x-upload-total': String(file.size)
						},
						body: piece
					});
					if (res.status < 500) break;
				} catch {
					res = null;
				}
				await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
			}
			if (mine !== run) return;
			const body = res ? await res.json().catch(() => ({})) : {};
			if (!res || !res.ok) {
				error = body.error ?? 'The upload stopped. Check your connection and try again.';
				picked = null;
				run++;
				return;
			}
			offset += piece.size;
			sent = offset;
			if (body.status === 'done') {
				stored = body.file;
				return;
			}
		}
	}
</script>

<div class="uploader">
	{#if !picked}
		<label
			class="drop"
			class:dragging
			ondragover={(e) => {
				e.preventDefault();
				dragging = true;
			}}
			ondragleave={() => (dragging = false)}
			ondrop={(e) => {
				e.preventDefault();
				dragging = false;
				choose(e.dataTransfer?.files[0]);
			}}
		>
			<Icon name="upload" size={28} />
			<strong>Choose a PDF or drop it here</strong>
			<span class="hint">Up to {mb(maxBytes)}. Players read it right in the app.</span>
			<input bind:this={fileInput} class="visually-hidden" type="file" accept="application/pdf,.pdf" onchange={(e) => choose(e.currentTarget.files?.[0])} />
		</label>
		{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	{:else}
		<form
			class="ledger-form add"
			method="POST"
			action="?/create"
			enctype="multipart/form-data"
			use:enhance={({ formData, cancel }) => {
				if (!stored || inspecting) {
					cancel();
					return;
				}
				busy = true;
				if (cover) formData.set('cover', cover, 'cover.jpg');
				return async ({ result, update }) => {
					busy = false;
					await update({ reset: false });
					if (result.type === 'success') {
						reset();
						onadded?.();
					}
				};
			}}
		>
			<div class="preview">
				{#if coverUrl}<img src={coverUrl} alt="First page of {picked.name}" />{:else}<span class="no-cover"><Icon name="file-text" size={32} /></span>{/if}
			</div>
			<div class="fields">
				<p class="file-line">
					<strong>{picked.name}</strong>
					<span class="hint">{mb(picked.size)}{pages ? ` · ${pages} page${pages === 1 ? '' : 's'}` : ''}</span>
				</p>
				<div class="progress" role="progressbar" aria-label="Upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
					<span style="width:{percent}%"></span>
				</div>
				<p class="hint" aria-live="polite">{stored ? 'Uploaded. Check the details and add it to the library.' : `Uploading… ${percent}%`}</p>
				<RulebookFields prefix="new-rule" bind:title {shelves} />
				<input type="hidden" name="file" value={stored ?? ''} />
				<input type="hidden" name="pages" value={pages ?? ''} />
				{#if error}<p class="form-error" role="alert">{error}</p>{/if}
				<div class="actions">
					<button class="btn primary" disabled={!stored || inspecting || busy}><Icon name="plus" size="sm" /> {!stored ? 'Uploading…' : inspecting ? 'Reading the PDF…' : 'Add to library'}</button>
					<button type="button" class="btn ghost" onclick={reset}>Cancel</button>
				</div>
			</div>
		</form>
	{/if}
</div>

<style>
	.drop {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.35rem;
		padding: 1.6rem 1rem;
		border: 2px dashed var(--rule-strong, var(--rule));
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink-2);
		text-align: center;
		cursor: pointer;
	}
	.drop:hover,
	.drop.dragging {
		border-color: var(--accent);
		color: var(--accent);
	}
	.drop:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.85rem;
		font-weight: 400;
	}
	.add {
		flex-direction: row !important;
		align-items: flex-start;
		gap: 1.1rem !important;
	}
	.preview {
		flex: none;
		width: 9rem;
	}
	.preview img,
	.no-cover {
		width: 100%;
		aspect-ratio: 3 / 4;
		object-fit: cover;
		object-position: top;
		border-radius: var(--radius-sm);
		box-shadow: 0 2px 10px rgb(0 0 0 / 0.25);
		background: #fff;
	}
	.no-cover {
		display: grid;
		place-items: center;
		color: var(--ink-3);
		background: var(--surface-2);
	}
	.fields {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.file-line {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.6rem;
		align-items: baseline;
		overflow-wrap: anywhere;
	}
	.fields > .hint {
		margin: -0.4rem 0 0;
	}
	.progress {
		height: 0.4rem;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.2s;
	}
	@media (max-width: 600px) {
		.add {
			flex-direction: column !important;
		}
		.preview {
			width: 7rem;
		}
	}
</style>
