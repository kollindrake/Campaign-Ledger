<script lang="ts">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { BODY_DEFAULT, COLOR_KEYS, contrastChecks, defaultTheme, normalizeTheme, themeStylesheet } from '#lib/theme';
	import { scopeCustomCss } from '#lib/theme-css';
	import type { PreviewMessage } from '#lib/theme-context';
	import type { Theme, ThemeColors } from '#lib/types';
	import { timeAgo } from '#lib/time';
	import { onMount } from 'svelte';

	let { data } = $props();

	const slug = $derived(data.campaign.slug);
	const initial = () => structuredClone(data.editor.theme);
	let theme = $state<Theme>(initial());
	let saved = $state(JSON.stringify(initial())); // last version the server has (draft or published)
	const initialHasDraft = () => data.editor.hasDraft;
	let hasDraft = $state(initialHasDraft());
	let status = $state('');
	let busy = $state<string | null>(null);
	let serverProblems = $state<{ line: number | null; message: string }[]>([]);
	let tab = $state<'banner' | 'type' | 'colors' | 'shape' | 'css'>('banner');
	let previewPath = $state('');

	const dirty = $derived(JSON.stringify(theme) !== saved);
	const scoped = $derived(scopeCustomCss(theme.customCss, data.campaign.id));
	const css = $derived(themeStylesheet(data.campaign.id, data.accent, normalizeTheme(theme), scoped.css));
	const checks = $derived(contrastChecks(theme, data.accent));
	const failing = $derived(checks.filter((c) => !c.ok));

	// ---------- live preview ----------
	let desktopFrame = $state<HTMLIFrameElement>();
	let mobileFrame = $state<HTMLIFrameElement>();
	let desktopBox = $state<HTMLDivElement>();
	let desktopScale = $state(0.5);
	const previewSrc = $derived(`/c/${slug}${previewPath}?appearance=draft`);

	function send() {
		const msg: PreviewMessage = { type: 'ledger-theme-preview', css, banner: $state.snapshot(normalizeTheme(theme).banner) };
		for (const f of [desktopFrame, mobileFrame]) f?.contentWindow?.postMessage(msg, location.origin);
	}
	$effect(() => {
		void css;
		void theme.banner.source;
		void theme.banner.image;
		void JSON.stringify(theme.banner);
		send();
	});
	onMount(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.origin === location.origin && e.data?.type === 'ledger-theme-preview-ready') send();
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
	function reloadFrames() {
		for (const f of [desktopFrame, mobileFrame]) f?.contentWindow?.location.reload();
	}

	// ---------- server actions ----------
	async function act(name: string, body?: FormData) {
		busy = name;
		status = '';
		const fd = body ?? new FormData();
		if (!body) fd.set('theme', JSON.stringify(theme));
		const res = await fetch(`?/${name}`, { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
		const result = deserialize(await res.text());
		busy = null;
		if (result.type === 'failure') {
			status = String(result.data?.message ?? 'That did not work.');
			serverProblems = (result.data?.problems as typeof serverProblems) ?? [];
			return null;
		}
		if (result.type !== 'success') {
			status = 'Something went wrong. Try again.';
			return null;
		}
		serverProblems = (result.data?.problems as typeof serverProblems) ?? [];
		return result.data ?? {};
	}

	async function previewDraft() {
		if (!(await act('preview'))) return;
		saved = JSON.stringify(theme);
		hasDraft = true;
		status = 'Draft saved. The previews show it; nobody else sees it until you publish.';
		reloadFrames();
	}
	async function publishTheme() {
		if (failing.length && !confirm(`${failing.length} colour pair${failing.length === 1 ? ' is' : 's are'} hard to read. Publish anyway?`)) return;
		if (!(await act('publish'))) return;
		await invalidateAll();
		saved = JSON.stringify(theme);
		hasDraft = false;
		status = 'Published. Every member now sees this theme. The previous version is saved under Restore.';
		reloadFrames();
	}
	async function discard() {
		if (!(await act('discard', new FormData()))) return;
		await invalidateAll();
		theme = structuredClone(data.editor.published);
		saved = JSON.stringify(theme);
		hasDraft = false;
		status = 'Draft discarded. Showing the published theme.';
		reloadFrames();
	}
	async function restorePrevious() {
		if (!confirm('Make the previous published version live again? The current version moves into the history, so you can switch back.')) return;
		if (!(await act('restore', new FormData()))) return;
		await invalidateAll();
		theme = structuredClone(data.editor.published);
		saved = JSON.stringify(theme);
		hasDraft = false;
		status = 'Previous version restored and published.';
		reloadFrames();
	}
	function restoreDefaults() {
		const keepImage = theme.banner.image;
		theme = defaultTheme();
		theme.banner.image = keepImage;
		status = 'Ledger defaults loaded into the editor. Preview or publish to use them.';
	}
	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		const fd = new FormData();
		fd.set('banner', file);
		const out = await act('upload', fd);
		input.value = '';
		if (out?.file) {
			theme.banner.image = String(out.file);
			theme.banner.source = 'upload';
			status = 'Image uploaded. Adjust the crop, then preview or publish.';
		}
	}

	// ---------- helpers ----------
	const DEFAULT_SWATCH: Record<keyof ThemeColors, string> = {
		background: '#f6f1e7',
		panel: '#fffdf8',
		sidebar: '#f3ede1',
		heading: '#1d1a16',
		text: '#1d1a16',
		muted: '#655d52',
		link: '#1f6a85',
		accent: '#1f6a85',
		button: '#1f6a85',
		buttonText: '#ffffff',
		border: '#ddd2bf',
		focus: '#0b57d0'
	};
	const fontLabel = (id: string) => data.fonts.find((f) => f.id === id);
	const allProblems = $derived(scoped.problems.length ? scoped.problems : serverProblems);
	function onBannerPointer(e: PointerEvent) {
		if (e.type === 'pointermove' && e.buttons !== 1) return;
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		theme.banner.focusX = Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
		theme.banner.focusY = Math.round(Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)));
	}
</script>

<svelte:head><title>Appearance · {data.campaign.name}</title></svelte:head>

<div class="editor">
	<header class="top">
		<div>
			<p class="kicker">{data.campaign.name}</p>
			<h1>Appearance</h1>
			<p class="sub">
				{#if data.editor.publishedAt && data.editor.publishedBy !== 'Ledger default'}
					Published {timeAgo(data.editor.publishedAt)} by {data.editor.publishedBy}.
				{:else}
					Using the Ledger default theme.
				{/if}
				Only this campaign changes{#if data.otherCampaigns.length}; {data.otherCampaigns.join(' and ')} keep their own themes{/if}.
			</p>
		</div>
		<div class="bar" role="toolbar" aria-label="Theme actions">
			<span class="state" class:dirty>{dirty ? 'Unsaved changes' : hasDraft ? 'Draft saved, only you see it' : 'Matches the published theme'}</span>
			<button class="btn" onclick={previewDraft} disabled={!!busy}><Icon name="search" size={18} /> Preview</button>
			<button class="btn primary" onclick={publishTheme} disabled={!!busy || scoped.failed}>Publish</button>
			<button class="btn ghost" onclick={discard} disabled={!!busy || (!hasDraft && !dirty)}>Discard</button>
			<details class="more">
				<summary class="btn ghost">Restore</summary>
				<div class="menu">
					<button class="btn ghost" onclick={restoreDefaults}>Restore Ledger defaults (into the editor)</button>
					<button class="btn ghost" onclick={restorePrevious} disabled={!data.editor.history.length}>
						Restore previous published version{#if data.editor.history[0]}<span class="when">&nbsp;({data.editor.history[0].publishedBy === 'Ledger default' ? 'Ledger default' : timeAgo(data.editor.history[0].publishedAt)})</span>{/if}
					</button>
				</div>
			</details>
		</div>
	</header>
	<p class="status" role="status" aria-live="polite">{status}</p>

	<div class="grid">
		<div class="controls">
			<div class="tabs" role="tablist" aria-label="Theme settings">
				{#each [['banner', 'Banner'], ['type', 'Fonts'], ['colors', 'Colours'], ['shape', 'Layout'], ['css', 'Advanced CSS']] as [id, label] (id)}
					<button role="tab" id="tab-{id}" aria-selected={tab === id} aria-controls="panel-{id}" class:on={tab === id} onclick={() => (tab = id as typeof tab)}>
						{label}{#if id === 'colors' && failing.length}<span class="dot" aria-label="{failing.length} readability warnings">{failing.length}</span>{/if}{#if id === 'css' && scoped.problems.length}<span class="dot">{scoped.problems.length}</span>{/if}
					</button>
				{/each}
			</div>

			{#if tab === 'banner'}
				<div class="panel-body" role="tabpanel" id="panel-banner" aria-labelledby="tab-banner">
					<fieldset class="seg">
						<legend>Banner</legend>
						<label><input type="radio" bind:group={theme.banner.source} value="none" /> None</label>
						<label><input type="radio" bind:group={theme.banner.source} value="cover" /> Cover art</label>
						<label><input type="radio" bind:group={theme.banner.source} value="upload" disabled={!theme.banner.image} /> Uploaded image</label>
					</fieldset>
					<div class="field">
						<label for="upload">Upload an image</label>
						<input id="upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} />
						<p class="hint">PNG, JPEG, WebP or GIF, up to 5 MB. At least 1600 px wide looks sharp on large screens.</p>
					</div>
					{#if theme.banner.source !== 'none'}
						<div class="field">
							<span class="label" id="focus-l">Focal point</span>
							<div
								class="focus-pad"
								role="slider"
								tabindex="0"
								aria-labelledby="focus-l"
								aria-valuetext="{theme.banner.focusX}% across, {theme.banner.focusY}% down"
								aria-valuenow={theme.banner.focusX}
								onpointerdown={onBannerPointer}
								onpointermove={onBannerPointer}
								onkeydown={(e) => {
									const d = e.shiftKey ? 10 : 2;
									if (e.key === 'ArrowLeft') theme.banner.focusX = Math.max(0, theme.banner.focusX - d);
									else if (e.key === 'ArrowRight') theme.banner.focusX = Math.min(100, theme.banner.focusX + d);
									else if (e.key === 'ArrowUp') theme.banner.focusY = Math.max(0, theme.banner.focusY - d);
									else if (e.key === 'ArrowDown') theme.banner.focusY = Math.min(100, theme.banner.focusY + d);
									else return;
									e.preventDefault();
								}}
							>
								{#if theme.banner.source === 'upload' && theme.banner.image}
									<img src="/c/{slug}/theme-assets/{theme.banner.image}" alt="" draggable="false" />
								{:else}
									<span class="cover-hint">Cover art</span>
								{/if}
								<span class="pin" style="left:{theme.banner.focusX}%;top:{theme.banner.focusY}%"></span>
							</div>
							<p class="hint">Click or drag to choose the part of the image that stays in view. Arrow keys move it too.</p>
						</div>
						<div class="field">
							<label for="zoom">Crop (zoom) <output>{theme.banner.zoom.toFixed(2)}×</output></label>
							<input id="zoom" type="range" min="1" max="3" step="0.05" bind:value={theme.banner.zoom} />
						</div>
						<div class="two">
							<div class="field">
								<label for="hd">Height on desktop <output>{theme.banner.heightDesktop}px</output></label>
								<input id="hd" type="range" min="120" max="560" step="10" bind:value={theme.banner.heightDesktop} />
							</div>
							<div class="field">
								<label for="hm">Height on mobile <output>{theme.banner.heightMobile}px</output></label>
								<input id="hm" type="range" min="100" max="400" step="10" bind:value={theme.banner.heightMobile} />
							</div>
						</div>
						<div class="two">
							<div class="field">
								<label for="oc">Overlay colour</label>
								<input id="oc" type="color" bind:value={theme.banner.overlayColor} />
							</div>
							<div class="field">
								<label for="oo">Overlay opacity <output>{theme.banner.overlayOpacity}%</output></label>
								<input id="oo" type="range" min="0" max="90" step="1" bind:value={theme.banner.overlayOpacity} />
							</div>
						</div>
						<fieldset class="seg">
							<legend>Title position</legend>
							<label><input type="radio" bind:group={theme.banner.titleAlign} value="start" /> Bottom left</label>
							<label><input type="radio" bind:group={theme.banner.titleAlign} value="center" /> Centred</label>
						</fieldset>
						<p class="hint">Check the mobile preview: the title wraps there and covers more of the image.</p>
					{/if}
				</div>
			{:else if tab === 'type'}
				<div class="panel-body" role="tabpanel" id="panel-type" aria-labelledby="tab-type">
					<h2>Headings</h2>
					<div class="field">
						<label for="hf">Heading font</label>
						<select id="hf" bind:value={theme.type.headingFont}>
							{#each data.fonts as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
						</select>
						<p class="sample" style="font-family:{fontLabel(theme.type.headingFont)?.stack};font-weight:{theme.type.headingWeight}">The Glass Toll is due at dawn</p>
						<p class="hint">If it can't load, falls back to {fontLabel(theme.type.headingFont)?.fallbackLabel}.</p>
					</div>
					<div class="three">
						<div class="field">
							<label for="hs">Size <output>{Math.round(theme.type.headingScale * 100)}%</output></label>
							<input id="hs" type="range" min="0.8" max="1.4" step="0.05" bind:value={theme.type.headingScale} />
						</div>
						<div class="field">
							<label for="hw">Weight</label>
							<select id="hw" bind:value={theme.type.headingWeight}>
								{#each [400, 500, 600, 700, 800] as w (w)}<option value={w}>{w}</option>{/each}
							</select>
						</div>
						<div class="field">
							<label for="hl">Line height <output>{theme.type.headingLineHeight.toFixed(2)}</output></label>
							<input id="hl" type="range" min="1" max="1.6" step="0.05" bind:value={theme.type.headingLineHeight} />
						</div>
					</div>
					<h2>Body</h2>
					<div class="field">
						<label for="bf">Body font</label>
						<select id="bf" bind:value={theme.type.bodyFont}>
							<option value={BODY_DEFAULT}>Ledger default (Literata for lore, Atkinson Hyperlegible for lists)</option>
							{#each data.fonts as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
						</select>
						<p class="sample body" style="font-family:{theme.type.bodyFont === BODY_DEFAULT ? "'Literata', Georgia, serif" : fontLabel(theme.type.bodyFont)?.stack};font-size:{theme.type.bodySize}px;font-weight:{theme.type.bodyWeight};line-height:{theme.type.bodyLineHeight}">
							Freight wagons cross the plain at night, when the glass is cool enough to bear the wheels.
						</p>
						{#if theme.type.bodyFont !== BODY_DEFAULT}<p class="hint">If it can't load, falls back to {fontLabel(theme.type.bodyFont)?.fallbackLabel}.</p>{/if}
					</div>
					<div class="three">
						<div class="field">
							<label for="bs">Size <output>{theme.type.bodySize}px</output></label>
							<input id="bs" type="range" min="14" max="22" step="1" bind:value={theme.type.bodySize} />
						</div>
						<div class="field">
							<label for="bw">Weight</label>
							<select id="bw" bind:value={theme.type.bodyWeight}>
								{#each [300, 400, 500, 600] as w (w)}<option value={w}>{w}</option>{/each}
							</select>
						</div>
						<div class="field">
							<label for="bl">Line height <output>{theme.type.bodyLineHeight.toFixed(2)}</output></label>
							<input id="bl" type="range" min="1.3" max="2" step="0.05" bind:value={theme.type.bodyLineHeight} />
						</div>
					</div>
				</div>
			{:else if tab === 'colors'}
				<div class="panel-body" role="tabpanel" id="panel-colors" aria-labelledby="tab-colors">
					<p class="hint">
						Unset colours use the Ledger default, which follows each reader's light or dark setting. Once you set the page, panel, sidebar or text colour, the
						palette is fixed and the remaining colours are filled to match.
					</p>
					<ul class="colors">
						{#each COLOR_KEYS as c (c.key)}
							<li>
								<label for="c-{c.key}">
									<span class="name">{c.label}</span>
									<span class="hint">{c.hint}</span>
								</label>
								<input
									id="c-{c.key}"
									type="color"
									value={theme.colors[c.key] ?? DEFAULT_SWATCH[c.key]}
									oninput={(e) => (theme.colors[c.key] = e.currentTarget.value)}
									class:unset={!theme.colors[c.key]}
								/>
								{#if theme.colors[c.key]}
									<button class="btn ghost tiny" onclick={() => (theme.colors[c.key] = null)} aria-label="Use the default {c.label.toLowerCase()} colour">Default</button>
								{:else}
									<span class="chip">Default</span>
								{/if}
							</li>
						{/each}
					</ul>
					{#if checks.length}
						<h2>Readability</h2>
						<ul class="checks">
							{#each checks as c (c.label)}
								<li class:bad={!c.ok}>
									<Icon name={c.ok ? 'check' : 'alert'} size={16} />
									{c.label}: {c.ratio}:1 {c.ok ? '' : `(needs ${c.min}:1)`}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{:else if tab === 'shape'}
				<div class="panel-body" role="tabpanel" id="panel-shape" aria-labelledby="tab-shape">
					<div class="two">
						<div class="field">
							<label for="rad">Card radius <output>{theme.shape.radius}px</output></label>
							<input id="rad" type="range" min="0" max="28" step="1" bind:value={theme.shape.radius} />
						</div>
						<div class="field">
							<label for="bw2">Border width <output>{theme.shape.borderWidth}px</output></label>
							<input id="bw2" type="range" min="0" max="4" step="1" bind:value={theme.shape.borderWidth} />
						</div>
					</div>
					<fieldset class="seg">
						<legend>Shadow</legend>
						<label><input type="radio" bind:group={theme.shape.shadow} value="none" /> None</label>
						<label><input type="radio" bind:group={theme.shape.shadow} value="subtle" /> Subtle</label>
						<label><input type="radio" bind:group={theme.shape.shadow} value="raised" /> Raised</label>
					</fieldset>
					<div class="field">
						<label for="cw">Content width <output>{theme.shape.contentWidth ? `${theme.shape.contentWidth}rem` : 'Layout default'}</output></label>
						<input id="cw" type="range" min="0" max="120" step="2" value={theme.shape.contentWidth} oninput={(e) => { const v = Number(e.currentTarget.value); theme.shape.contentWidth = v < 40 ? 0 : v; }} />
						<p class="hint">Far left keeps each layout's own width (wide for Exploration and Session, narrow for Directory).</p>
					</div>
					<div class="field">
						<label for="sp">Spacing <output>{Math.round(theme.shape.spacing * 100)}%</output></label>
						<input id="sp" type="range" min="0.75" max="1.5" step="0.05" bind:value={theme.shape.spacing} />
					</div>
					<fieldset class="seg">
						<legend>List density</legend>
						<label><input type="radio" bind:group={theme.shape.density} value="comfortable" /> Comfortable</label>
						<label><input type="radio" bind:group={theme.shape.density} value="compact" /> Compact</label>
					</fieldset>
				</div>
			{:else}
				<div class="panel-body" role="tabpanel" id="panel-css" aria-labelledby="tab-css">
					<p class="hint">
						Rules apply only inside this campaign's dashboard. Every selector is scoped automatically; <code>:root</code> and <code>body</code> mean the
						dashboard itself. Not allowed: <code>@import</code>, <code>@font-face</code>, <code>url()</code>, <code>position: fixed</code> and z-index above
						40. Account, sign-in and admin pages never use this CSS.
					</p>
					<label for="css" class="label">Custom CSS</label>
					<textarea id="css" bind:value={theme.customCss} spellcheck="false" rows="12" placeholder={`.ledger-banner-title {\n  letter-spacing: 0.04em;\n}`}></textarea>
					{#if allProblems.length}
						<ul class="problems" role="alert">
							{#each allProblems as p, i (i)}<li>{p.line ? `Line ${p.line}: ` : ''}{p.message}</li>{/each}
						</ul>
					{:else if theme.customCss.trim()}
						<p class="ok"><Icon name="check" size={16} /> Parsed and scoped.</p>
					{/if}
					<details class="sel">
						<summary>Documented selectors</summary>
						<dl>
							{#each data.selectors as s (s.selector)}
								<dt><code>{s.selector}</code></dt>
								<dd>{s.what}</dd>
							{/each}
						</dl>
						<p class="hint">Custom properties such as <code>--paper</code>, <code>--surface</code>, <code>--ink</code>, <code>--accent</code> and <code>--radius</code> can be overridden too.</p>
					</details>
				</div>
			{/if}
		</div>

		<div class="previews">
			<div class="preview-head">
				<h2>Preview</h2>
				<label>
					<span>Page</span>
					<select bind:value={previewPath}>
						<option value="">Campaign home</option>
						<option value="/k/character">Characters</option>
						<option value="/character">My Character (sample)</option>
					</select>
				</label>
			</div>
			<div class="frames">
				<figure class="desktop">
					<figcaption>Desktop, 1280 px</figcaption>
					<div class="frame-box" bind:this={desktopBox} style="height:{800 * desktopScale}px">
						<iframe bind:this={desktopFrame} title="Desktop preview" src={previewSrc} style="transform:scale({desktopScale})" width="1280" height="800"></iframe>
					</div>
				</figure>
				<figure class="mobile">
					<figcaption>Mobile, 390 px</figcaption>
					<div class="frame-box phone" style="height:{780 * 0.72}px;width:{390 * 0.72}px">
						<iframe bind:this={mobileFrame} title="Mobile preview" src={previewSrc} style="transform:scale(0.72)" width="390" height="780"></iframe>
					</div>
				</figure>
			</div>
		</div>
	</div>
</div>

<style>
	.editor {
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
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
		margin: 0.2rem 0;
	}
	h2 {
		font-size: 1.05rem;
		margin-top: 0.4rem;
	}
	.sub,
	.hint {
		color: var(--ink-3);
		font-size: 0.85rem;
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
	.more {
		position: relative;
	}
	.more summary {
		list-style: none;
	}
	.more summary::-webkit-details-marker {
		display: none;
	}
	.menu {
		position: absolute;
		right: 0;
		top: calc(100% + 4px);
		z-index: 30;
		min-width: 22rem;
		display: flex;
		flex-direction: column;
		padding: 0.35rem;
		background: var(--surface);
		border: 1px solid var(--rule-strong);
		border-radius: 8px;
		box-shadow: var(--shadow);
	}
	.menu .btn {
		justify-content: flex-start;
		font-weight: 400;
	}
	.when {
		color: var(--ink-3);
	}
	.status {
		min-height: 1.3rem;
		font-size: 0.9rem;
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
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
		padding: 0.35rem;
		border-bottom: 1px solid var(--rule);
		position: sticky;
		top: 0;
		background: var(--surface);
		z-index: 2;
	}
	.tabs button {
		border: 0;
		background: transparent;
		padding: 0.4rem 0.6rem;
		border-radius: 6px;
		font-weight: 700;
		font-size: 0.875rem;
		color: var(--ink-2);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.tabs button.on {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.dot {
		display: inline-grid;
		place-items: center;
		min-width: 1.1rem;
		height: 1.1rem;
		border-radius: 999px;
		background: var(--hidden);
		color: #fff;
		font-size: 0.7rem;
	}
	.panel-body {
		padding: 0.9rem 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.field label,
	.label,
	legend {
		font-weight: 700;
		font-size: 0.9rem;
	}
	output {
		font-weight: 400;
		color: var(--ink-3);
		margin-left: 0.3rem;
	}
	.two,
	.three {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	.three {
		grid-template-columns: 1fr 1fr 1fr;
	}
	select,
	textarea {
		padding: 0.4rem 0.5rem;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--paper);
		min-width: 0;
	}
	textarea {
		font: 0.85rem/1.5 ui-monospace, 'Cascadia Mono', Menlo, monospace;
		resize: vertical;
	}
	input[type='range'] {
		width: 100%;
		accent-color: var(--accent);
	}
	input[type='color'] {
		width: 3rem;
		height: 2.2rem;
		padding: 2px;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--surface);
	}
	input[type='color'].unset {
		opacity: 0.55;
	}
	.seg {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
	}
	.seg legend {
		margin-bottom: 0.25rem;
		width: 100%;
	}
	.seg label {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.9rem;
	}
	.focus-pad {
		position: relative;
		aspect-ratio: 16 / 7;
		border-radius: 6px;
		overflow: hidden;
		background: linear-gradient(135deg, #2c3c5e, #e39a66);
		cursor: crosshair;
		touch-action: none;
	}
	.focus-pad img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}
	.cover-hint {
		position: absolute;
		left: 0.5rem;
		bottom: 0.4rem;
		color: #fff;
		font-size: 0.8rem;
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
	.sample {
		padding: 0.5rem 0.6rem;
		background: var(--paper);
		border-radius: 6px;
		font-size: 1.3rem;
	}
	.sample.body {
		font-size: 1rem;
	}
	.colors,
	.checks,
	.problems {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.colors li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 4.6rem;
		gap: 0.5rem;
		align-items: center;
		padding: 0.3rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.colors label {
		display: flex;
		flex-direction: column;
		font-weight: 400;
	}
	.colors .name {
		font-weight: 700;
	}
	.colors .hint {
		font-size: 0.75rem;
	}
	.tiny {
		min-height: 2rem;
		padding: 0.2rem 0.5rem;
		font-size: 0.8rem;
	}
	.checks li {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.875rem;
		color: color-mix(in srgb, #1f7a4a 80%, var(--ink));
	}
	.checks li.bad {
		color: var(--hidden);
		font-weight: 700;
	}
	.problems {
		padding: 0.5rem 0.7rem;
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
		font-size: 0.85rem;
	}
	.ok {
		display: flex;
		gap: 0.3rem;
		align-items: center;
		font-size: 0.85rem;
		color: color-mix(in srgb, #1f7a4a 80%, var(--ink));
	}
	.sel dl {
		margin: 0.5rem 0;
		font-size: 0.85rem;
	}
	.sel dd {
		margin: 0 0 0.4rem;
		color: var(--ink-3);
	}
	.sel summary {
		font-weight: 700;
		cursor: pointer;
	}
	code {
		font-size: 0.85em;
	}
	.previews {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.preview-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
	}
	.preview-head label {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.875rem;
		font-weight: 700;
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
