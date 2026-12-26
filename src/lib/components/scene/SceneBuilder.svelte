<script lang="ts" generics="T extends SceneSettings">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { uploadImage } from '#lib/components/builder/upload';
	import { LINEAR_DIRECTIONS, type SceneSettings } from '#lib/login-look';
	import { timeAgo } from '#lib/time';
	import { onMount, type Snippet } from 'svelte';

	// The page-scene builders (Login Page Builder, 404 Page Builder): Save,
	// Discard changes and Reset to defaults; background, focal point, overlay
	// and card position; desktop and mobile previews. A page adds its own
	// sections (`before`, `cardExtra`, `after`) and turns the settings into
	// what its preview frame draws (`toLook`). The page's server provides the
	// actions save (field "appearance", JSON), reset and upload (field "file").
	let {
		title,
		campaignName,
		pageName,
		saved,
		normalize,
		defaults,
		toLook,
		previewSrc,
		previewNote,
		banner,
		slug,
		cardHeading = 'Layout',
		before,
		cardExtra,
		after
	}: {
		title: string;
		campaignName: string;
		/** "sign-in page", "404 page" */
		pageName: string;
		saved: { appearance: T; saved: boolean; savedAt: string | null; savedBy: string | null };
		normalize: (input: unknown) => T;
		defaults: () => T;
		toLook: (a: T, imageUrl: string | null) => unknown;
		previewSrc: string;
		previewNote: string;
		banner: { source: string; url: string | null };
		slug: string;
		cardHeading?: string;
		before?: Snippet<[T]>;
		cardExtra?: Snippet<[T]>;
		after?: Snippet<[T]>;
	} = $props();

	const initial = () => structuredClone(saved.appearance);
	let a = $state<T>(initial());
	const initialJson = () => JSON.stringify(normalize(initial()));
	let savedJson = $state(initialJson());
	let status = $state('');
	let busy = $state<string | null>(null);
	let uploadError = $state('');

	const json = $derived(JSON.stringify(normalize(a)));
	const dirty = $derived(json !== savedJson);
	const customUrl = $derived(a.image ? `/c/${slug}/theme-assets/${a.image}` : null);
	const imageUrl = $derived(a.background === 'banner' ? banner.url : a.background === 'custom' ? customUrl : null);
	const look = $derived(toLook(normalize(a), imageUrl));
	const Page = $derived(pageName.charAt(0).toUpperCase() + pageName.slice(1));

	// ---------- previews (unsaved edits go to the frames only) ----------
	let desktopFrame = $state<HTMLIFrameElement>();
	let mobileFrame = $state<HTMLIFrameElement>();
	let desktopBox = $state<HTMLDivElement>();
	let desktopScale = $state(0.5);
	function send() {
		const msg = { type: 'ledger-scene-preview', look: $state.snapshot(look) };
		for (const f of [desktopFrame, mobileFrame]) f?.contentWindow?.postMessage(msg, location.origin);
	}
	$effect(() => {
		void JSON.stringify(look);
		send();
	});
	onMount(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin === location.origin && e.data?.type === 'ledger-scene-preview-ready') send();
		};
		window.addEventListener('message', onMessage);
		const ro = new ResizeObserver(([entry]) => (desktopScale = Math.min(1, entry.contentRect.width / 1280)));
		if (desktopBox) ro.observe(desktopBox);
		const warn = (e: BeforeUnloadEvent) => {
			if (dirty) e.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => {
			window.removeEventListener('message', onMessage);
			window.removeEventListener('beforeunload', warn);
			ro.disconnect();
		};
	});

	// ---------- actions ----------
	async function post(name: string, body = new FormData()) {
		const res = await fetch(`?/${name}`, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
		return deserialize(await res.text());
	}
	async function save() {
		busy = 'save';
		const fd = new FormData();
		fd.set('appearance', json);
		const r = await post('save', fd);
		busy = null;
		if (r.type !== 'success') {
			status = 'Saving failed. Your changes are still here; try again.';
			return;
		}
		const stored = normalize(r.data?.appearance);
		a = stored;
		savedJson = JSON.stringify(stored);
		status = `Saved. The ${pageName} now uses these settings.`;
		await invalidateAll();
	}
	function discard() {
		a = structuredClone(saved.appearance);
		savedJson = JSON.stringify(normalize(a));
		status = 'Changes discarded.';
	}
	async function reset() {
		if (!confirm(`Reset the ${pageName} to the default design? Your saved settings are removed.`)) return;
		busy = 'reset';
		const r = await post('reset');
		busy = null;
		if (r.type !== 'success') {
			status = 'Reset failed. Try again.';
			return;
		}
		a = defaults();
		savedJson = JSON.stringify(normalize(a));
		status = `Reset. The ${pageName} uses the default design again.`;
		await invalidateAll();
	}
	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		busy = 'upload';
		uploadError = '';
		const r = await uploadImage(file);
		busy = null;
		if ('error' in r) {
			uploadError = r.error;
			return;
		}
		a.image = r.file;
		a.background = 'custom';
		a.focusX = 50;
		a.focusY = 50;
		status = 'Image uploaded. Adjust the focal point, then save.';
	}
	function removeImage() {
		a.image = null;
		if (a.background === 'custom') a.background = 'theme';
	}

	// ---------- focal point ----------
	function onPad(e: PointerEvent) {
		if (e.type === 'pointermove' && e.buttons !== 1) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		a.focusX = Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
		a.focusY = Math.round(Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)));
	}
	function onPadKey(e: KeyboardEvent) {
		const d = e.shiftKey ? 10 : 2;
		if (e.key === 'ArrowLeft') a.focusX = Math.max(0, a.focusX - d);
		else if (e.key === 'ArrowRight') a.focusX = Math.min(100, a.focusX + d);
		else if (e.key === 'ArrowUp') a.focusY = Math.max(0, a.focusY - d);
		else if (e.key === 'ArrowDown') a.focusY = Math.min(100, a.focusY + d);
		else return;
		e.preventDefault();
	}
</script>

<div class="scene-builder">
	<header class="top">
		<div>
			<p class="kicker">{campaignName} · Appearance</p>
			<h1>{title}</h1>
			<p class="sub">
				{#if saved.saved && saved.savedAt}Saved {timeAgo(saved.savedAt)} by {saved.savedBy}.
				{:else}Not customised yet: the {pageName} uses the default design.{/if}
				Nothing changes on the {pageName} until you save.
			</p>
		</div>
		<div class="bar" role="toolbar" aria-label="{Page} actions">
			<span class="state" class:dirty aria-live="polite">{dirty ? 'Unsaved changes' : saved.saved ? `Matches the ${pageName}` : 'Default design'}</span>
			<button class="btn ghost" onclick={discard} disabled={!!busy || !dirty}>Discard changes</button>
			<button class="btn ghost" onclick={reset} disabled={!!busy || (!saved.saved && !dirty)}>Reset to defaults</button>
			<button class="btn primary" onclick={save} disabled={!!busy || (!dirty && saved.saved)}>Save</button>
		</div>
	</header>
	<p class="status" role="status" aria-live="polite">{status}</p>

	<div class="grid">
		<div class="controls">
			{@render before?.(a)}
			<section class="panel-body" aria-labelledby="bg-h">
				<h2 id="bg-h">Background</h2>
				<fieldset class="seg col">
					<legend class="visually-hidden">Background source</legend>
					<label><input type="radio" bind:group={a.background} value="theme" /> Theme default</label>
					<label><input type="radio" bind:group={a.background} value="banner" /> Campaign banner</label>
					<label><input type="radio" bind:group={a.background} value="custom" disabled={!a.image} /> Custom image</label>
				</fieldset>
				{#if a.background === 'banner'}
					<p class="hint">
						{#if banner.url}Follows the campaign banner (Appearance → Theme → Branding): change the banner and the {pageName} changes with it.
						{:else if banner.source === 'none'}The campaign banner is switched off in Appearance → Theme, so the theme background shows until a banner is chosen.
						{:else}The banner image is missing, so the theme background shows.{/if}
					</p>
				{/if}
				<div class="field">
					<span class="label">Custom image</span>
					{#if a.image}
						<img class="thumb" src={customUrl} alt="" />
						<div class="inline">
							<label class="btn small file-btn">Replace<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} disabled={!!busy} /></label>
							<button type="button" class="btn small ghost" onclick={removeImage}>Remove</button>
						</div>
					{:else}
						<label class="btn small file-btn"><Icon name="image" size="sm" /> Upload image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} disabled={!!busy} /></label>
					{/if}
					{#if busy === 'upload'}<p class="hint">Uploading…</p>{/if}
					{#if uploadError}<p class="bad" role="alert">{uploadError}</p>{/if}
					<p class="hint">PNG, JPEG, WebP or GIF up to 8 MB. Large photos are resized in your browser before upload.</p>
				</div>
			</section>

			{#if a.background !== 'theme'}
				<section class="panel-body" aria-labelledby="place-h">
					<h2 id="place-h">Image placement</h2>
					<div class="field">
						<span class="label" id="focus-l">Focal point</span>
						<div
							class="focus-pad"
							role="slider"
							tabindex="0"
							aria-labelledby="focus-l"
							aria-valuetext="{a.focusX}% across, {a.focusY}% down"
							aria-valuenow={a.focusX}
							onpointerdown={onPad}
							onpointermove={onPad}
							onkeydown={onPadKey}
						>
							{#if imageUrl}<img src={imageUrl} alt="" draggable="false" />{:else}<span class="pad-hint">No image</span>{/if}
							<span class="pin" style="left:{a.focusX}%;top:{a.focusY}%"></span>
						</div>
						<p class="hint">The image always covers the whole screen. Click or drag to choose the part that stays in view when phones crop a wide picture. Arrow keys move it too.</p>
					</div>
					<button type="button" class="btn small ghost self-start" onclick={() => ((a.focusX = 50), (a.focusY = 50))} disabled={a.focusX === 50 && a.focusY === 50}>Centre the image</button>
				</section>

				<section class="panel-body" aria-labelledby="ov-h">
					<h2 id="ov-h">Overlay</h2>
					<div class="field">
						<label for="ov">Style</label>
						<select id="ov" bind:value={a.overlay}>
							<option value="none">None</option>
							<option value="solid">Solid</option>
							<option value="linear">Linear gradient</option>
							<option value="radial">Radial gradient</option>
						</select>
					</div>
					{#if a.overlay !== 'none'}
						<div class="two">
							<div class="field">
								<label for="oc">Colour</label>
								<input id="oc" type="color" bind:value={a.overlayColor} />
							</div>
							<div class="field">
								<label for="oo">Opacity <output>{a.overlayOpacity}%</output></label>
								<input id="oo" type="range" min="0" max="95" step="1" bind:value={a.overlayOpacity} />
							</div>
						</div>
						{#if a.overlay === 'linear'}
							<div class="field">
								<label for="od">Direction</label>
								<select id="od" bind:value={a.overlayAngle}>
									{#each LINEAR_DIRECTIONS as d (d.angle)}<option value={d.angle}>{d.label}</option>{/each}
								</select>
							</div>
						{/if}
					{/if}
					<p class="hint">Darkens or tints the image so the card stands out from bright artwork.</p>
				</section>
			{/if}

			<section class="panel-body" aria-labelledby="card-h">
				<h2 id="card-h">{cardHeading}</h2>
				<fieldset class="seg">
					<legend>Position on desktop</legend>
					<label><input type="radio" bind:group={a.cardAlign} value="left" /> Left</label>
					<label><input type="radio" bind:group={a.cardAlign} value="center" /> Centre</label>
					<label><input type="radio" bind:group={a.cardAlign} value="right" /> Right</label>
				</fieldset>
				<p class="hint">Phones always centre the card.</p>
				{@render cardExtra?.(a)}
			</section>
			{@render after?.(a)}
		</div>

		<div class="previews">
			<div class="preview-head">
				<h2>Preview</h2>
				<p class="hint">{previewNote}</p>
			</div>
			<div class="frames">
				<figure class="desktop">
					<figcaption>Desktop, 1280 px</figcaption>
					<div class="frame-box" bind:this={desktopBox} style="height:{800 * desktopScale}px">
						<iframe bind:this={desktopFrame} title="Desktop preview of the {pageName}" src={previewSrc} style="transform:scale({desktopScale})" width="1280" height="800" tabindex="-1"></iframe>
					</div>
				</figure>
				<figure class="mobile">
					<figcaption>Mobile, 390 px</figcaption>
					<div class="frame-box phone" style="height:{780 * 0.72}px;width:{390 * 0.72}px">
						<iframe bind:this={mobileFrame} title="Mobile preview of the {pageName}" src={previewSrc} style="transform:scale(0.72)" width="390" height="780" tabindex="-1"></iframe>
					</div>
				</figure>
			</div>
		</div>
	</div>
</div>

<style>
	/* The controls in the pages' own sections share these styles. */
	.scene-builder {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		max-width: 110rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: 0.75rem 1.5rem;
	}
	.kicker {
		margin: 0;
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-3);
	}
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
		margin: 0.2rem 0;
	}
	.scene-builder :global(h2) {
		font-size: 1.05rem;
		margin: 0;
	}
	.scene-builder :global(.sub),
	.scene-builder :global(.hint) {
		color: var(--ink-3);
		font-size: 0.85rem;
		margin: 0;
	}
	.scene-builder :global(.bad) {
		color: var(--hidden);
		font-weight: 700;
		font-size: 0.875rem;
		margin: 0;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.state {
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin-right: 0.3rem;
	}
	.state.dirty {
		color: var(--hidden);
		font-weight: 700;
	}
	.status {
		min-height: 1.3rem;
		font-size: 0.9rem;
		margin: 0;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(19rem, 25rem) minmax(0, 1fr);
		gap: 1.25rem;
		align-items: start;
	}
	.controls {
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: 10px;
		position: sticky;
		top: 1rem;
		max-height: calc(100vh - 2rem);
		overflow-y: auto;
	}
	.scene-builder :global(.panel-body) {
		padding: 0.9rem 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.scene-builder :global(.panel-body + .panel-body) {
		border-top: 1px solid var(--rule);
	}
	.scene-builder :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.scene-builder :global(.field label),
	.scene-builder :global(.label),
	.scene-builder :global(legend) {
		font-weight: 700;
		font-size: 0.9rem;
	}
	.scene-builder :global(output) {
		font-weight: 400;
		color: var(--ink-3);
		margin-left: 0.3rem;
	}
	.scene-builder :global(.two) {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.75rem;
	}
	.scene-builder :global(select) {
		padding: 0.4rem 0.5rem;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--field);
		min-width: 0;
	}
	.scene-builder :global(input[type='text']),
	.scene-builder :global(textarea) {
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--field);
		color: var(--ink);
		font: inherit;
		min-width: 0;
	}
	.scene-builder :global(textarea) {
		resize: vertical;
	}
	.scene-builder :global(input[type='range']) {
		width: 100%;
		accent-color: var(--accent);
	}
	.scene-builder :global(input[type='color']) {
		width: 3rem;
		height: 2.2rem;
		padding: 2px;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--surface);
	}
	.scene-builder :global(.seg) {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
	}
	.scene-builder :global(.seg.col) {
		flex-direction: column;
	}
	.scene-builder :global(.seg legend) {
		margin-bottom: 0.25rem;
	}
	/* a hidden legend keeps its 1px, or it makes the page scroll sideways */
	.scene-builder :global(.seg legend:not(.visually-hidden)) {
		width: 100%;
	}
	.scene-builder :global(.seg label),
	.scene-builder :global(.check-line) {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.9rem;
	}
	.scene-builder :global(.inline) {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.scene-builder :global(.small) {
		min-height: 2rem;
		font-size: 0.8125rem;
	}
	.scene-builder :global(.self-start) {
		align-self: flex-start;
	}
	.scene-builder :global(.file-btn) {
		position: relative;
		overflow: hidden;
		align-self: flex-start;
	}
	.scene-builder :global(.file-btn input) {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.scene-builder :global(.file-btn:focus-within) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.scene-builder :global(.thumb) {
		max-width: 100%;
		max-height: 9rem;
		object-fit: cover;
		border-radius: 6px;
		border: 1px solid var(--rule);
		align-self: flex-start;
	}
	.focus-pad {
		position: relative;
		min-height: 6rem;
		border-radius: 6px;
		overflow: hidden;
		background: var(--surface-2);
		cursor: crosshair;
		touch-action: none;
	}
	.focus-pad:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	/* the whole picture, so the pin sits exactly on the chosen point */
	.focus-pad img {
		display: block;
		width: 100%;
		height: auto;
		pointer-events: none;
	}
	.pad-hint {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: var(--ink-3);
		font-size: 0.85rem;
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
	.previews {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.preview-head {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
	}
	.frames {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: flex-start;
	}
	figure {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.desktop {
		flex: 1 1 30rem;
		min-width: 0;
	}
	figcaption {
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--ink-3);
	}
	.frame-box {
		position: relative;
		overflow: hidden;
		border-radius: 8px;
		border: 1px solid var(--rule-strong);
		background: var(--paper);
	}
	.frame-box.phone {
		border-radius: 18px;
		border-width: 6px;
		border-color: #2a2a2e;
	}
	iframe {
		border: 0;
		transform-origin: 0 0;
		position: absolute;
		top: 0;
		left: 0;
	}
	@media (max-width: 1100px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.controls {
			position: static;
			max-height: none;
		}
	}
</style>
