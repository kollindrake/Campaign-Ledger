<script lang="ts">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { BODY_DEFAULT, COLOR_KEYS, contrastChecks, DEFAULT_ACCENT, defaultTheme, effectiveAccent, normalizeTheme, themeStylesheet } from '#lib/theme';
	import { scopeCustomCss } from '#lib/theme-css';
	import type { PreviewMessage } from '#lib/theme-context';
	import type { Theme, ThemeColors } from '#lib/types';
	import { timeAgo } from '#lib/time';
	import { onMount } from 'svelte';
	import CssEditor from '#lib/components/CssEditor.svelte';
	import CoverPicker from '#lib/components/config/CoverPicker.svelte';
	import { THEME_PRESETS, applyPreset, exportTheme, importTheme } from '#lib/theme-presets';
	import SiteIconDialog from '#lib/components/config/SiteIconDialog.svelte';
	import { MAX_SOURCE_BYTES, SITE_ICON_ACCEPT, SITE_ICON_FORMATS, type IconLayout } from '#lib/site-icon';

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
	let tab = $state<'presets' | 'banner' | 'type' | 'colors' | 'background' | 'shape' | 'css'>('presets');
	let previewPath = $state('');

	const dirty = $derived(JSON.stringify(theme) !== saved);
	const scoped = $derived(scopeCustomCss(theme.customCss, data.campaign.id));
	const css = $derived(themeStylesheet(data.campaign.id, data.accent, normalizeTheme(theme), scoped.css, `/c/${data.campaign.slug}/theme-assets`));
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
	// ---------- presets, saved themes, import and export ----------
	function usePreset(id: string) {
		theme = applyPreset($state.snapshot(theme) as Theme, id);
		status = `${THEME_PRESETS.find((p) => p.id === id)?.label} applied. Your banner, background and custom CSS were kept. Preview or publish to use it.`;
	}
	let saveName = $state('');
	async function saveToLibrary() {
		const fd = new FormData();
		fd.set('name', saveName);
		fd.set('theme', JSON.stringify(theme));
		if (!(await act('librarySave', fd))) return;
		await invalidateAll();
		status = `Saved “${saveName.trim()}” to this campaign’s themes.`;
		saveName = '';
	}
	async function deleteSaved(id: string, name: string) {
		if (!confirm(`Delete the saved theme “${name}”?`)) return;
		const fd = new FormData();
		fd.set('id', id);
		if (await act('libraryDelete', fd)) await invalidateAll();
	}
	function useSaved(t: Theme, name: string) {
		const keep = { image: theme.banner.image, logo: theme.banner.logo, favicon: theme.banner.favicon, bg: theme.background.image };
		theme = structuredClone(t);
		if (!theme.banner.image) theme.banner.image = keep.image;
		if (!theme.banner.logo) theme.banner.logo = keep.logo;
		if (!theme.banner.favicon) theme.banner.favicon = keep.favicon;
		if (!theme.background.image) theme.background.image = keep.bg;
		status = `“${name}” loaded into the editor. Preview or publish to use it.`;
	}
	function download(name: string, text: string, type: string) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([text], { type }));
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
	const fileSlug = $derived(data.campaign.slug.replace(/[^a-z0-9-]/g, ''));
	function exportJson() {
		download(`${fileSlug}-theme.json`, exportTheme($state.snapshot(theme) as Theme, `${data.campaign.name} theme`), 'application/json');
	}
	async function importJson(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		const r = importTheme(await f.text(), $state.snapshot(theme) as Theme);
		if ('error' in r) status = r.error;
		else {
			theme = r.theme;
			status = `Imported “${r.name}”. Preview or publish to use it.`;
		}
	}
	async function importCss(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		const text = await f.text();
		if (theme.customCss.trim() && !confirm('Replace the current custom CSS with this file?')) return;
		theme.customCss = text.slice(0, 20000);
		status = 'CSS imported. Check the problems list, then preview.';
	}
	async function uploadAsset(e: Event, apply: (file: string) => void, kind = 'image') {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		const fd = new FormData();
		fd.set('banner', file);
		fd.set('kind', kind);
		const out = await act('upload', fd);
		input.value = '';
		if (out?.file) apply(String(out.file));
	}

	// ---------- site icon ----------
	type PreparedIcon = { preview: string; width: number; height: number; sourceWidth: number; sourceHeight: number; format: string; animated: boolean; small: boolean };
	let iconState = $state<'idle' | 'processing' | 'generating' | 'ready' | 'failed'>('idle');
	let iconError = $state('');
	let iconDialog = $state<PreparedIcon | null>(null);
	let dialogError = $state('');
	async function iconAction(name: 'iconPrepare' | 'iconApply', fd: FormData) {
		try {
			const res = await fetch(`?/${name}`, { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
			const result = deserialize(await res.text());
			if (result.type === 'success') return { ok: true as const, data: result.data ?? {} };
			if (result.type === 'failure') return { ok: false as const, message: String(result.data?.message ?? 'That did not work.') };
			return { ok: false as const, message: res.status === 413 ? 'The file is too large to upload.' : 'Something went wrong. Try again.' };
		} catch {
			return { ok: false as const, message: 'The upload did not reach the server. Check the connection and try again.' };
		}
	}
	async function chooseIcon(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		if (file.size > MAX_SOURCE_BYTES) {
			iconState = 'failed';
			iconError = 'Images can be up to 10 MB.';
			return;
		}
		iconState = 'processing';
		const fd = new FormData();
		fd.set('image', file);
		const out = await iconAction('iconPrepare', fd);
		if (!out.ok) {
			iconState = 'failed';
			iconError = out.message;
			return;
		}
		const icon = out.data.icon as ({ kind: 'ico'; file: string } | ({ kind: 'image' } & PreparedIcon));
		if (icon.kind === 'ico') {
			theme.banner.favicon = icon.file;
			iconState = 'ready';
			return;
		}
		dialogError = '';
		iconDialog = icon;
		iconState = 'idle';
	}
	async function applyIcon(layout: IconLayout) {
		if (!iconDialog) return;
		iconState = 'generating';
		dialogError = '';
		const fd = new FormData();
		fd.set('image', await (await fetch(iconDialog.preview)).blob(), 'icon.png');
		fd.set('layout', JSON.stringify(layout));
		const out = await iconAction('iconApply', fd);
		if (!out.ok) {
			iconState = 'failed';
			iconError = out.message;
			dialogError = out.message;
			return;
		}
		theme.banner.favicon = String(out.data.file);
		iconDialog = null;
		iconState = 'ready';
	}
	function cancelIcon() {
		iconDialog = null;
		iconState = 'idle';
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
		background: '#091106',
		panel: '#132710',
		sidebar: '#0d1b0a',
		heading: '#dbebd3',
		text: '#dbebd3',
		muted: '#a0c791',
		link: DEFAULT_ACCENT,
		accent: DEFAULT_ACCENT,
		button: DEFAULT_ACCENT,
		buttonText: '#0b1808',
		border: '#2d5423',
		focus: '#92d879',
		primary: DEFAULT_ACCENT,
		secondary: '#e9b54a'
	};
	// Unset Accent uses the stored campaign accent; unset Links and Buttons follow the accent.
	const swatch = (key: keyof ThemeColors) => (key === 'accent' || key === 'link' || key === 'button' ? effectiveAccent(theme, data.accent) : DEFAULT_SWATCH[key]);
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
			<button class="btn" onclick={previewDraft} disabled={!!busy}><Icon name="search" size="md" /> Preview</button>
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
				{#each [['presets', 'Presets'], ['banner', 'Branding'], ['type', 'Fonts'], ['colors', 'Colours'], ['background', 'Background'], ['shape', 'Components'], ['css', 'Advanced CSS']] as [id, label] (id)}
					<button role="tab" id="tab-{id}" aria-selected={tab === id} aria-controls="panel-{id}" class:on={tab === id} onclick={() => (tab = id as typeof tab)}>
						{label}{#if id === 'colors' && failing.length}<span class="dot" aria-label="{failing.length} readability warnings">{failing.length}</span>{/if}{#if id === 'css' && scoped.problems.length}<span class="dot">{scoped.problems.length}</span>{/if}
					</button>
				{/each}
			</div>

			{#if tab === 'presets'}
				<div class="panel-body" role="tabpanel" id="panel-presets" aria-labelledby="tab-presets">
					<h2>Start from a preset</h2>
					<p class="hint">Applies colours, fonts and component styles. Your banner image, logo, background image and custom CSS are kept.</p>
					<ul class="presets">
						{#each THEME_PRESETS as p (p.id)}
							<li>
								<button class="preset" onclick={() => usePreset(p.id)}>
									<span class="sw" aria-hidden="true">{#each p.swatch as c, i (i)}<span style="background:{c}"></span>{/each}</span>
									<strong>{p.label}</strong>
									<span class="hint">{p.description}</span>
								</button>
							</li>
						{/each}
					</ul>
					<h2>Saved themes</h2>
					<p class="hint">Named copies kept with this campaign. Saving under an existing name replaces it.</p>
					<div class="inline">
						<input type="text" maxlength="60" placeholder="Name, e.g. Winter festival" bind:value={saveName} aria-label="Name for the saved theme" />
						<button class="btn" onclick={saveToLibrary} disabled={!saveName.trim() || !!busy}>Save current</button>
					</div>
					{#if data.library.length}
						<ul class="saved">
							{#each data.library as t (t.id)}
								<li>
									<span class="grow"><strong>{t.name}</strong><span class="hint"> · {t.savedBy}, {timeAgo(t.savedAt)}</span></span>
									<button class="btn ghost tiny" onclick={() => useSaved(t.theme, t.name)}>Load</button>
									<button class="btn ghost tiny" onclick={() => { saveName = `${t.name} copy`; useSaved(t.theme, t.name); }}>Duplicate</button>
									<button class="btn ghost tiny" onclick={() => deleteSaved(t.id, t.name)} aria-label="Delete {t.name}"><Icon name="trash-2" size="sm" /></button>
								</li>
							{/each}
						</ul>
					{/if}
					<h2>Import and export</h2>
					<p class="hint">A theme file holds the settings and custom CSS, not uploaded images, so it can be shared with other campaigns.</p>
					<div class="inline">
						<button class="btn" onclick={exportJson}><Icon name="download" size="sm" /> Export theme</button>
						<label class="btn file-btn"><Icon name="file-text" size="sm" /> Import theme…<input type="file" accept="application/json,.json" onchange={importJson} /></label>
					</div>
				</div>
			{:else if tab === 'banner'}
				<div class="panel-body" role="tabpanel" id="panel-banner" aria-labelledby="tab-banner">
					<h2 class="with-icon"><Icon name="palette" size="sm" /> Branding</h2>
					<p class="hint">The campaign banner, logo and site icon.</p>
					<fieldset class="seg">
						<legend>Campaign banner</legend>
						<label><input type="radio" bind:group={theme.banner.source} value="none" /> None</label>
						<label><input type="radio" bind:group={theme.banner.source} value="cover" /> Cover art</label>
						<label><input type="radio" bind:group={theme.banner.source} value="upload" disabled={!theme.banner.image} /> Uploaded image</label>
					</fieldset>
					<div class="field">
						<label for="upload">Upload a banner image</label>
						<input id="upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={upload} />
						<p class="hint">PNG, JPEG, WebP or GIF, up to 5 MB. At least 1600 px wide looks sharp on large screens.</p>
					</div>
					<div class="field">
						<span class="label">Campaign logo</span>
						{#if theme.banner.logo}
							<img class="logo-prev" src="/c/{slug}/theme-assets/{theme.banner.logo}" alt="Current logo" />
							<button class="btn ghost tiny" onclick={() => (theme.banner.logo = null)}>Remove logo</button>
						{/if}
						<label class="btn file-btn"><Icon name="image" size="sm" /> {theme.banner.logo ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/png,image/webp,image/gif,image/jpeg" onchange={(e) => uploadAsset(e, (f) => (theme.banner.logo = f))} /></label>
						<p class="hint">A PNG or WebP with a transparent background works best. Shown on the homepage banner, header and Logo block.</p>
					</div>
					<div class="field">
						<span class="label site-icon-label"
							>Site icon <button type="button" class="info-tip" aria-label="Supported formats" data-tip="Supported: {SITE_ICON_FORMATS.map((f) => f.label).join(', ')}"><Icon name="info" size="sm" /></button></span
						>
						<div class="favicon-row">
							<img class="favicon-prev" src={theme.banner.favicon ? `/c/${slug}/theme-assets/${theme.banner.favicon}` : '/favicon.ico'} alt={theme.banner.favicon ? 'Current site icon' : 'Default site icon'} />
							<span class="hint">{theme.banner.favicon ? 'Custom icon' : 'Ledger default'}</span>
							{#if theme.banner.favicon}
								<button class="btn ghost tiny" onclick={() => { theme.banner.favicon = null; iconState = 'idle'; }} disabled={iconState === 'processing' || iconState === 'generating'}>Reset to default</button>
							{/if}
						</div>
						<label class="btn file-btn" class:disabled={iconState === 'processing' || iconState === 'generating'}
							><Icon name="image" size="sm" /> {theme.banner.favicon ? 'Replace icon' : 'Upload icon'}<input
								type="file"
								accept={SITE_ICON_ACCEPT}
								disabled={iconState === 'processing' || iconState === 'generating'}
								onchange={chooseIcon}
							/></label
						>
						<p class="hint">The icon displayed in browser tabs and bookmarks. Upload an ICO or a supported image up to 10 MB. Images are automatically converted to ICO.</p>
						{#if iconState !== 'idle'}
							<p class="icon-state {iconState}" role="status" aria-live="polite">
								{#if iconState === 'processing'}<span class="spin"><Icon name="refresh-cw" size="sm" /></span> Processing image...
								{:else if iconState === 'generating'}<span class="spin"><Icon name="refresh-cw" size="sm" /></span> Generating icon...
								{:else if iconState === 'ready'}<Icon name="check" size="sm" /> Icon ready. Publish to show it in browser tabs.
								{:else}<Icon name="triangle-alert" size="sm" /> Conversion failed: {iconError}{/if}
							</p>
						{/if}
					</div>
					<CoverPicker preset={data.cover.preset} options={data.cover.options} onsaved={reloadFrames} />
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
							<label><input type="radio" bind:group={theme.banner.titleAlign} value="end" /> Right</label>
						</fieldset>
						<div class="two">
							<div class="field">
								<label for="gr">Gradient into the page</label>
								<select id="gr" bind:value={theme.banner.gradient}>
									<option value="none">None</option><option value="bottom">Fade at the bottom</option><option value="top">Fade at the top</option><option value="both">Top and bottom</option><option value="radial">Vignette</option>
								</select>
							</div>
							<div class="field">
								<label for="gs">Gradient strength <output>{theme.banner.gradientStrength}%</output></label>
								<input id="gs" type="range" min="0" max="100" bind:value={theme.banner.gradientStrength} disabled={theme.banner.gradient === 'none'} />
							</div>
						</div>
						<div class="two">
							<div class="field">
								<label for="gc">Gradient colour</label>
								<div class="inline">
									<input id="gc" type="color" value={theme.banner.gradientColor ?? '#000000'} oninput={(e) => (theme.banner.gradientColor = e.currentTarget.value)} />
									{#if theme.banner.gradientColor}<button class="btn ghost tiny" onclick={() => (theme.banner.gradientColor = null)}>Page colour</button>{:else}<span class="chip">Page colour</span>{/if}
								</div>
							</div>
							<div class="field">
								<label for="bb">Decorative border</label>
								<select id="bb" bind:value={theme.banner.border}><option value="none">None</option><option value="line">Line</option><option value="double">Double inset</option><option value="frame">Frame</option></select>
							</div>
						</div>
						<p class="hint">Gradient and border show on the World presentation banner.</p>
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
					<div class="field">
						<label for="ht">Heading letter spacing <output>{theme.type.headingTracking.toFixed(3)}em</output></label>
						<input id="ht" type="range" min="-0.05" max="0.2" step="0.005" bind:value={theme.type.headingTracking} />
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
					<div class="field">
						<label for="btk">Body letter spacing <output>{theme.type.bodyTracking.toFixed(3)}em</output></label>
						<input id="btk" type="range" min="-0.02" max="0.1" step="0.005" bind:value={theme.type.bodyTracking} />
					</div>
					<h2>Interface</h2>
					<div class="field">
						<label for="uf">Interface font (menus, lists, buttons)</label>
						<select id="uf" bind:value={theme.type.uiFont}>
							<option value={BODY_DEFAULT}>Same as the body choice</option>
							{#each data.fonts as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
						</select>
					</div>
				</div>
			{:else if tab === 'background'}
				<div class="panel-body" role="tabpanel" id="panel-background" aria-labelledby="tab-background">
					<p class="hint">An image behind every campaign page (the background colour is set under Colours → Page background). Admin pages keep the plain look.</p>
					<div class="field">
						<span class="label">Background image</span>
						{#if theme.background.image}
							<img class="logo-prev wide" src="/c/{slug}/theme-assets/{theme.background.image}" alt="Current background" />
							<button class="btn ghost tiny" onclick={() => (theme.background.image = null)}>Remove image</button>
						{/if}
						<label class="btn file-btn"><Icon name="image" size="sm" /> {theme.background.image ? 'Replace image' : 'Upload image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange={(e) => uploadAsset(e, (f) => (theme.background.image = f))} /></label>
					</div>
					<div class="two">
						<div class="field"><label for="bp">Position</label><select id="bp" bind:value={theme.background.position}><option value="center">Centre</option><option value="top">Top</option><option value="bottom">Bottom</option><option value="left">Left</option><option value="right">Right</option></select></div>
						<div class="field"><label for="br">Repeat</label><select id="br" bind:value={theme.background.repeat}><option value="no-repeat">Don't repeat</option><option value="repeat">Tile</option><option value="repeat-x">Across</option><option value="repeat-y">Down</option></select></div>
						<div class="field"><label for="bsz">Size</label><select id="bsz" bind:value={theme.background.size}><option value="cover">Cover the page</option><option value="contain">Fit inside</option><option value="auto">Natural size</option></select></div>
						<label class="check-line"><input type="checkbox" bind:checked={theme.background.fixed} /> Fixed while scrolling</label>
					</div>
					<div class="two">
						<div class="field"><label for="boc">Overlay colour</label><input id="boc" type="color" bind:value={theme.background.overlayColor} /></div>
						<div class="field"><label for="boo">Overlay opacity <output>{theme.background.overlayOpacity}%</output></label><input id="boo" type="range" min="0" max="95" bind:value={theme.background.overlayOpacity} /></div>
					</div>
					<p class="hint">Raise the overlay or card opacity (Components) if text over the image gets hard to read.</p>
				</div>
			{:else if tab === 'colors'}
				<div class="panel-body" role="tabpanel" id="panel-colors" aria-labelledby="tab-colors">
					<p class="hint">
						Unset colours use the Ledger default, Digital Rust: phosphor green on dark hardware, for every reader. Once you set the page, panel, sidebar or text
						colour, the remaining colours are filled to match it, light or dark.
					</p>
					<ul class="colors">
						{#each COLOR_KEYS as c (c.key)}
							<li>
								<label for="c-{c.key}">
									<span class="name">{c.label}{#if c.key === 'accent'}<span class="tip" data-tip="The campaign's one accent colour: links, buttons, highlights and the current page, on campaign pages and in Campaign Settings. Default keeps the campaign's original accent ({data.accent})."><Icon name="info" size="sm" label="About the accent colour" /></span>{/if}</span>
									<span class="hint">{c.hint}</span>
								</label>
								<input
									id="c-{c.key}"
									type="color"
									value={theme.colors[c.key] ?? swatch(c.key)}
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
									<Icon name={c.ok ? 'check' : 'triangle-alert'} size="sm" />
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
						<label><input type="radio" bind:group={theme.shape.shadow} value="hard" /> Solid edge</label>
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
					<div class="field">
						<label for="co">Card opacity <output>{theme.shape.cardOpacity}%</output></label>
						<input id="co" type="range" min="40" max="100" bind:value={theme.shape.cardOpacity} />
						<p class="hint">Below 100% lets a background image show through cards.</p>
					</div>
					<fieldset class="seg">
						<legend>Navigation links</legend>
						<label><input type="radio" bind:group={theme.shape.navStyle} value="plain" /> Plain</label>
						<label><input type="radio" bind:group={theme.shape.navStyle} value="pill" /> Pill</label>
						<label><input type="radio" bind:group={theme.shape.navStyle} value="underline" /> Underline</label>
						<label><input type="radio" bind:group={theme.shape.navStyle} value="solid" /> Solid</label>
					</fieldset>
					<fieldset class="seg">
						<legend>Primary buttons</legend>
						<label><input type="radio" bind:group={theme.shape.buttonStyle} value="solid" /> Solid</label>
						<label><input type="radio" bind:group={theme.shape.buttonStyle} value="outline" /> Outline</label>
						<label><input type="radio" bind:group={theme.shape.buttonStyle} value="soft" /> Soft</label>
					</fieldset>
					<fieldset class="seg">
						<legend>Button shape</legend>
						<label><input type="radio" bind:group={theme.shape.buttonShape} value="rounded" /> Rounded</label>
						<label><input type="radio" bind:group={theme.shape.buttonShape} value="pill" /> Pill</label>
						<label><input type="radio" bind:group={theme.shape.buttonShape} value="square" /> Square</label>
					</fieldset>
				</div>
			{:else}
				<div class="panel-body" role="tabpanel" id="panel-css" aria-labelledby="tab-css">
					<p class="hint">
						Rules apply only inside this campaign's dashboard. Every selector is scoped automatically; <code>:root</code> and <code>body</code> mean the
						dashboard itself. Not allowed: <code>@import</code>, <code>@font-face</code>, <code>url()</code>, <code>position: fixed</code> and z-index above
						40. Campaign Settings use this CSS too (<code>.ledger-settings</code> targets only them); sign-in and account pages never do.
					</p>
					<p class="hint">
						If a published theme makes these pages hard to use, <a href="?appearance=plain">open them without the theme</a> and fix it from
						there.
					</p>
					<label for="css" class="label">Custom CSS</label>
					<CssEditor id="css" bind:value={theme.customCss} rows={14} placeholder={`.ledger-banner-title {\n  letter-spacing: 0.04em;\n}`} />
					<div class="inline">
						<button class="btn tiny" onclick={() => download(`${fileSlug}-custom.css`, theme.customCss, 'text/css')} disabled={!theme.customCss.trim()}><Icon name="download" size="sm" /> Export .css</button>
						<label class="btn tiny file-btn"><Icon name="file-text" size="sm" /> Import .css<input type="file" accept="text/css,.css" onchange={importCss} /></label>
						<button class="btn ghost tiny" onclick={() => confirm('Clear all custom CSS?') && (theme.customCss = '')} disabled={!theme.customCss}>Reset</button>
					</div>
					{#if allProblems.length}
						<ul class="problems" role="alert">
							{#each allProblems as p, i (i)}<li>{p.line ? `Line ${p.line}: ` : ''}{p.message}</li>{/each}
						</ul>
					{:else if theme.customCss.trim()}
						<p class="ok"><Icon name="check" size="sm" /> Parsed and scoped.</p>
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

{#if iconDialog}
	<SiteIconDialog icon={iconDialog} title={data.campaign.name} busy={iconState === 'generating'} error={dialogError} onCancel={cancelIcon} onApply={applyIcon} />
{/if}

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
	.presets {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: 0.5rem;
	}
	.preset {
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.3rem;
		padding: 0.6rem;
		text-align: left;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
	}
	.preset:hover {
		border-color: var(--accent);
	}
	.sw {
		display: flex;
		width: 100%;
		height: 1.6rem;
		border-radius: 4px;
		overflow: hidden;
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
	}
	.sw span {
		flex: 1;
	}
	.saved {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.saved li {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.35rem 0.5rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.grow {
		flex: 1;
	}
	.inline {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.inline input[type='text'] {
		flex: 1;
		min-width: 10rem;
	}
	.file-btn {
		position: relative;
		overflow: hidden;
	}
	.file-btn input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	h2.with-icon {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.site-icon-label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.info-tip {
		display: inline-grid;
		place-items: center;
		padding: 0.1rem;
		border: 0;
		background: none;
		color: var(--ink-3);
		cursor: help;
		border-radius: 50%;
	}
	.info-tip:hover,
	.info-tip:focus-visible {
		color: var(--ink);
	}
	.file-btn.disabled {
		opacity: 0.6;
		pointer-events: none;
	}
	.icon-state {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-top: 0.3rem;
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.icon-state.ready {
		color: var(--tone-ally);
	}
	.icon-state.failed {
		color: var(--tone-rival);
	}
	.icon-state .spin {
		display: inline-flex;
		animation: icon-spin 1s linear infinite;
	}
	@keyframes icon-spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.icon-state .spin {
			animation: none;
		}
	}
	.favicon-row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-bottom: 0.4rem;
	}
	.favicon-prev {
		width: 32px;
		height: 32px;
		object-fit: contain;
		border-radius: 4px;
		background: repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 8px 8px;
	}
	.logo-prev {
		max-height: 4rem;
		max-width: 12rem;
		object-fit: contain;
		align-self: flex-start;
		background: repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 12px 12px;
		border-radius: 4px;
	}
	.logo-prev.wide {
		max-height: 7rem;
		max-width: 100%;
	}
	.check-line {
		display: flex;
		gap: 0.45rem;
		align-items: center;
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
	select {
		padding: 0.4rem 0.5rem;
		border: 1px solid var(--rule-strong);
		border-radius: 6px;
		background: var(--field);
		min-width: 0;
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
	.colors .tip {
		display: inline-flex;
		margin-left: 0.3rem;
		vertical-align: -0.15em;
		color: var(--ink-3);
		cursor: help;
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
		color: color-mix(in srgb, var(--tone-ally) 80%, var(--ink));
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
		color: color-mix(in srgb, var(--tone-ally) 80%, var(--ink));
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
