<script lang="ts" module>
	export type SettingsPart = 'campaign' | 'dashboard' | 'navigation';
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import type { load } from '#lib/server/campaign-settings';
	import Art from '#lib/components/Art.svelte';
	import DashboardPreview from './DashboardPreview.svelte';
	import { LAYOUT_LABELS } from '#lib/nav';
	import { cloneSettings, diffSettings, type SettingsDraft } from '#lib/preview';
	import { tick } from 'svelte';

	// One form, three Campaign Settings tabs: General → Campaign Details,
	// General → Dashboard and Appearance → Navigation. Each tab posts only its
	// own fields (the hidden "part"); the save action in
	// #lib/server/campaign-settings leaves the others as they are.
	let { data, form, part }: { data: ReturnType<typeof load> & { campaign: { name: string; slug: string } }; form: { message?: string; saved?: boolean } | null; part: SettingsPart } = $props();
	const s = $derived(data.settings);
	const TITLES: Record<SettingsPart, { title: string; intro: string; save: string }> = {
		campaign: { title: 'Campaign Details', intro: 'The campaign’s name, introduction, cover and accent colour.', save: 'Save campaign settings' },
		dashboard: { title: 'Dashboard', intro: 'Stored with the campaign, so every member sees the same dashboard.', save: 'Save dashboard' },
		navigation: { title: 'Navigation', intro: 'Which groups appear in the sidebar for everyone in the campaign.', save: 'Save navigation' }
	};
	const t = $derived(TITLES[part]);

	// A local draft of every field on the page, compared with the saved
	// settings in the preview beside the form. Nothing changes for anyone else
	// until Save; a successful save (new data) resets the draft.
	const fromData = (): SettingsDraft =>
		cloneSettings({
			name: data.settings.name,
			tagline: data.settings.tagline,
			layout: data.settings.layout,
			coverPreset: data.settings.coverPreset,
			accent: data.settings.accent,
			navGroups: data.settings.navGroups.filter((g) => g !== 'config'),
			sections: data.settings.sections
		});
	const saved = $derived(fromData());
	let draft = $state<SettingsDraft>(fromData());
	let syncedKey = JSON.stringify(fromData());
	$effect(() => {
		const key = JSON.stringify(fromData());
		if (key !== syncedKey) {
			draft = fromData();
			syncedKey = key;
		}
	});
	const coverLabels = $derived(Object.fromEntries(data.covers.map((c) => [c.key, c.label])));
	const changes = $derived(diffSettings(saved, draft, { layouts: LAYOUT_LABELS, covers: coverLabels }));
	const resetDraft = () => (draft = fromData());
	const typeLabel: Record<string, string> = {
		intro: 'Introduction',
		feature: 'Featured entry',
		activity: 'Recently edited',
		roster: 'Character portraits',
		calendars: 'Calendars',
		'directory-characters': 'Character directory',
		'directory-sessions': 'Session directory',
		'last-session': 'Previously on (last session played)'
	};
</script>

<svelte:head><title>{t.title} · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name}</p>
	<h1>{t.title}</h1>
	<p class="intro">{t.intro}</p>

	<div class="workspace">
	<form
		id="settings-form"
		method="POST"
		action="?/save"
		use:enhance={() =>
			async ({ update, result }) => {
				await update({ reset: false });
				if (result.type === 'success' && result.data?.moved) {
					await tick();
					document.getElementById(`move-${result.data.moved}`)?.focus();
				}
			}}
	>
		<input type="hidden" name="part" value={part} />
		{#if part === 'campaign'}
		<fieldset class="identity">
			<legend>Campaign</legend>
			<div class="field">
				<label for="cs-name">Name</label>
				<input id="cs-name" name="name" value={draft.name} oninput={(e) => (draft.name = e.currentTarget.value)} required maxlength="120" />
			</div>
			<div class="field">
				<label for="cs-tagline">Tagline <span class="help">one line under the name</span></label>
				<input id="cs-tagline" name="tagline" value={draft.tagline} oninput={(e) => (draft.tagline = e.currentTarget.value)} maxlength="200" />
			</div>
			<div class="field">
				<label for="cs-intro">Introduction <span class="help">shown by the “About this campaign” section</span></label>
				<textarea id="cs-intro" name="intro" rows="4" maxlength="4000">{s.intro}</textarea>
			</div>
		</fieldset>
		<fieldset>
			<legend>Cover image</legend>
			<div class="covers">
				{#each data.covers as c (c.key)}
					<label class="cover">
						<input type="radio" name="cover" value={c.key} bind:group={draft.coverPreset} />
						<Art art={c.art} class="cover-art" />
						<span>{c.label}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<fieldset>
			<legend>Accent colour</legend>
			<p class="help">Links and highlights are darkened or lightened automatically to keep text readable.</p>
			<input type="color" name="accent" value={draft.accent} oninput={(e) => (draft.accent = e.currentTarget.value)} aria-label="Accent colour" />
		</fieldset>
		{:else if part === 'dashboard'}
		<fieldset>
			<legend>Layout</legend>
			<p class="help">
				<strong>World presentation</strong> shows the homepage you build in
				<a href="/c/{data.campaign.slug}/configuration/appearance/homepage">Appearance → Homepage Builder</a>. The sections below are used by the other three layouts, and are kept when you switch.
			</p>
			<select name="layout" aria-label="Layout" bind:value={draft.layout}>
				{#each Object.entries(LAYOUT_LABELS) as [id, label]}
					<option value={id}>{label}</option>
				{/each}
			</select>
		</fieldset>
		<fieldset>
			<legend>Sections, in reading order</legend>
			<ol class="sections">
				{#each draft.sections as sec, i (sec.id)}
					<li>
						<input type="checkbox" id="en-{sec.id}" name="enabled:{sec.id}" bind:checked={sec.enabled} />
						<label for="en-{sec.id}" class="type">{typeLabel[sec.type]}</label>
						<label class="visually-hidden" for="ti-{sec.id}">Heading for {typeLabel[sec.type]}</label>
						<input class="title" id="ti-{sec.id}" name="title:{sec.id}" bind:value={sec.title} />
						<span class="moves">
							<button class="btn ghost" id="move-{sec.id}:up" name="move" value="{sec.id}:up" disabled={i === 0} aria-label="Move {typeLabel[sec.type]} up">↑</button>
							<button class="btn ghost" id="move-{sec.id}:down" name="move" value="{sec.id}:down" disabled={i === draft.sections.length - 1} aria-label="Move {typeLabel[sec.type]} down">↓</button>
						</span>
					</li>
				{/each}
			</ol>
		</fieldset>
		<fieldset>
			<legend>Dashboard calendars</legend>
			<p class="help">Which calendars the dashboard shows side by side. Leave all unticked to show every calendar.</p>
			{#each data.calendars as c (c.id)}
				<label class="check"><input type="checkbox" name="calendar" value={c.id} checked={s.calendarIds?.includes(c.id) ?? false} /> {c.name}</label>
			{:else}
				<p class="help">No calendars yet.</p>
			{/each}
		</fieldset>
		{:else}
		<fieldset>
			<legend>Navigation groups</legend>
			<p class="help">Groups only appear when they have entries this viewer can open.</p>
			{#each data.groups as g (g.id)}
				<label class="check"><input type="checkbox" name="nav" value={g.id} bind:group={draft.navGroups} /> {g.label}</label>
			{/each}
		</fieldset>
		{/if}

		<div class="save">
			<button class="btn primary">{t.save}</button>
			<p role="status">{form?.message ?? (form?.saved ? 'Saved.' : '')}</p>
		</div>
		{#if changes.length}
			<p class="save-note">{changes.length} unsaved {changes.length === 1 ? 'change' : 'changes'}. Save to update the campaign for everyone.</p>
		{/if}
	</form>

	<aside class="preview-rail" aria-label="Dashboard preview">
		<DashboardPreview campaign={{ name: data.campaign.name, tagline: data.settings.tagline, slug: data.campaign.slug }} {saved} {draft} covers={data.covers} groups={data.groups} onReset={resetDraft} />
	</aside>
	</div>
</div>

<style>
	.identity .field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-bottom: 0.6rem;
		max-width: 40rem;
	}
	.identity input,
	.identity textarea {
		width: 100%;
	}
	.page {
		max-width: 80rem;
	}
	.workspace {
		display: grid;
		grid-template-columns: minmax(0, 46rem) minmax(18rem, 30rem);
		gap: 1.5rem;
		align-items: start;
	}
	.preview-rail {
		position: sticky;
		top: 1rem;
		margin-top: 1.25rem;
		min-width: 0;
	}
	.intro {
		max-width: 46rem;
	}
	.save-note {
		color: var(--ink-3);
		font-size: 0.875rem;
		margin-top: -0.75rem;
	}
	@media (max-width: 1280px) {
		.workspace {
			grid-template-columns: minmax(0, 46rem);
		}
		.preview-rail {
			position: static;
			margin-top: 0;
		}
	}
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
		margin: 0.25rem 0;
	}
	.intro,
	.help {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		margin-top: 1.25rem;
	}
	fieldset {
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 0.9rem 1rem 1rem;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	legend {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.1rem;
		padding: 0 0.3rem;
	}
	.sections {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.sections li {
		display: grid;
		grid-template-columns: auto 10rem minmax(0, 1fr) auto;
		gap: 0.6rem;
		align-items: center;
		padding: 0.35rem 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.type {
		font-weight: 700;
	}
	.title,
	select {
		padding: 0.4rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		min-width: 0;
	}
	.moves .btn {
		min-height: 2.25rem;
		padding: 0.3rem 0.65rem;
	}
	.check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.covers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 0.75rem;
	}
	.cover {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		font-size: 0.8125rem;
		position: relative;
	}
	.cover input {
		position: absolute;
		top: 0.4rem;
		left: 0.4rem;
	}
	.cover :global(.cover-art) {
		aspect-ratio: 16 / 9;
		border-radius: var(--radius-sm);
		box-shadow: 0 0 0 var(--border-w, 1px) var(--rule);
	}
	.cover:has(input:checked) :global(.cover-art) {
		box-shadow: 0 0 0 3px var(--accent);
	}
	input[type='color'] {
		width: 4rem;
		height: 2.5rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.save {
		display: flex;
		align-items: center;
		gap: 1rem;
	}
	@media (max-width: 600px) {
		.sections li {
			grid-template-columns: auto minmax(0, 1fr) auto;
		}
		.title {
			grid-column: 2 / -1;
		}
	}
</style>
