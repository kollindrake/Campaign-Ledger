<script lang="ts" module>
	export type SettingsPart = 'campaign' | 'dashboard' | 'navigation';
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import type { load } from '#lib/server/campaign-settings';
	import Icon from '#lib/components/Icon.svelte';
	import DashboardPreview from './DashboardPreview.svelte';
	import { LAYOUT_LABELS } from '#lib/nav';
	import { cloneSettings, diffSettings, type SettingsDraft } from '#lib/preview';
	import { tick } from 'svelte';

	// One form, three Campaign Settings tabs: General → Campaign Details,
	// General → Dashboard and Appearance → Navigation. Each tab posts only its
	// own fields (the hidden "part"); the save action in
	// #lib/server/campaign-settings leaves the others as they are. Campaign
	// Details is text only: the cover image and accent colour are set in
	// Appearance → Theme.
	//
	// Styling comes from the shared .ledger-form, .panel, .btn and .kicker rules
	// (src/app.css), so every theme (light, dark, custom) reaches this page.
	let { data, form, part }: { data: ReturnType<typeof load> & { campaign: { name: string; slug: string } }; form: { message?: string; saved?: boolean; field?: string } | null; part: SettingsPart } = $props();
	const s = $derived(data.settings);
	const TITLES: Record<SettingsPart, { kicker: string; title: string; intro: string; save: string }> = {
		campaign: { kicker: 'General', title: 'Campaign Details', intro: 'The campaign’s name and the words that introduce it to players.', save: 'Save campaign details' },
		dashboard: { kicker: 'General', title: 'Dashboard', intro: 'Stored with the campaign, so every member sees the same dashboard.', save: 'Save dashboard' },
		navigation: { kicker: 'Appearance', title: 'Navigation', intro: 'Which groups appear in the sidebar for everyone in the campaign.', save: 'Save navigation' }
	};
	const t = $derived(TITLES[part]);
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
	const failed = $derived(!!form?.message && !form?.saved);
	const nameError = $derived(failed && form?.field === 'name' ? form.message : null);
	const max = $derived(data.limits);
	const appearance = $derived(`/c/${data.campaign.slug}/configuration/appearance`);

	// A local draft of the fields on the page, compared with the saved settings
	// in the preview beside the form. Nothing changes for anyone else until
	// Save; a successful save (new data) resets the draft. Cover and accent come
	// from Appearance → Theme, so they are shown but not part of the draft.
	const fromData = (): SettingsDraft =>
		cloneSettings({
			name: data.settings.name,
			tagline: data.settings.tagline,
			layout: data.settings.layout,
			coverPreset: data.preview.coverPreset,
			accent: '',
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
	const previewCovers = $derived([{ key: data.preview.coverPreset, label: data.preview.coverLabel, art: data.preview.cover }]);
	const changes = $derived(diffSettings(saved, draft, { layouts: LAYOUT_LABELS }));
	const resetDraft = () => (draft = fromData());
</script>

<svelte:head><title>{t.title} · Campaign Settings · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{t.kicker}</p>
	<h1>{t.title}</h1>
	<p class="lede">{t.intro}</p>

	<div class="workspace">
	<form
		id="settings-form"
		method="POST"
		action="?/save"
		class="ledger-form"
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
			<section class="panel" aria-labelledby="cs-identity-h">
				<h2 id="cs-identity-h">Identity</h2>
				<div class="field">
					<label for="cs-name">Campaign name</label>
					<input
						id="cs-name"
						name="name"
						value={draft.name}
						oninput={(e) => (draft.name = e.currentTarget.value)}
						required
						maxlength={max.name}
						autocomplete="off"
						aria-invalid={nameError ? 'true' : undefined}
						aria-describedby="cs-name-hint"
					/>
					{#if nameError}
						<p class="form-error hint" id="cs-name-hint">{nameError}</p>
					{:else}
						<p class="hint" id="cs-name-hint">Shown in the sidebar, the browser tab and on the homepage banner. Also names the campaign’s world.</p>
					{/if}
				</div>
				<div class="field">
					<label for="cs-tagline">Tagline</label>
					<input id="cs-tagline" name="tagline" value={draft.tagline} oninput={(e) => (draft.tagline = e.currentTarget.value)} maxlength={max.tagline} autocomplete="off" aria-describedby="cs-tagline-hint" />
					<p class="hint" id="cs-tagline-hint">One line under the name on the banner and in the sidebar. Up to {max.tagline} characters.</p>
				</div>
			</section>
			<section class="panel" aria-labelledby="cs-intro-h">
				<h2 id="cs-intro-h">Introduction</h2>
				<div class="field">
					<label for="cs-intro" class="with-tip">
						Campaign introduction
						<span class="tip" data-tip="Shown by the “Introduction” dashboard section and the World presentation’s campaign blocks."><Icon name="info" size="sm" label="Where the introduction appears" /></span>
					</label>
					<textarea id="cs-intro" name="intro" rows="6" maxlength={max.intro} aria-describedby="cs-intro-hint">{s.intro}</textarea>
					<p class="hint" id="cs-intro-hint">A short description of the campaign for players: the premise, the setting, the tone. Up to {max.intro.toLocaleString('en')} characters.</p>
				</div>
			</section>
			<aside class="moved" aria-label="Appearance settings">
				<Icon name="palette" size="md" />
				<p>
					The cover image, logo, site icon and accent colour are set in
					<a href="{appearance}/theme">Appearance → Theme</a>: the cover under <strong>Branding</strong>, the accent under <strong>Colours</strong>.
				</p>
			</aside>
		{:else if part === 'dashboard'}
			<section class="panel" aria-labelledby="db-layout-h">
				<h2 id="db-layout-h">Layout</h2>
				<div class="field">
					<label for="db-layout">Dashboard layout</label>
					<select id="db-layout" name="layout" aria-describedby="db-layout-hint" bind:value={draft.layout}>
						{#each Object.entries(LAYOUT_LABELS) as [id, label]}
							<option value={id}>{label}</option>
						{/each}
					</select>
					<p class="hint" id="db-layout-hint">
						<strong>World presentation</strong> shows the homepage you build in
						<a href="{appearance}/homepage">Appearance → Homepage Builder</a>. The sections below are used by the other three layouts, and are kept when you switch.
					</p>
				</div>
			</section>
			<section class="panel" aria-labelledby="db-sections-h">
				<h2 id="db-sections-h">Sections, in reading order</h2>
				<ol class="sections">
					{#each draft.sections as sec, i (sec.id)}
						<li>
							<input type="checkbox" id="en-{sec.id}" name="enabled:{sec.id}" bind:checked={sec.enabled} />
							<label for="en-{sec.id}" class="type">{typeLabel[sec.type]}</label>
							<label class="visually-hidden" for="ti-{sec.id}">Heading for {typeLabel[sec.type]}</label>
							<input class="title" id="ti-{sec.id}" name="title:{sec.id}" bind:value={sec.title} />
							<span class="moves">
								<button class="icon-only" id="move-{sec.id}:up" name="move" value="{sec.id}:up" disabled={i === 0} aria-label="Move {typeLabel[sec.type]} up"><Icon name="chevron-up" size="sm" /></button>
								<button class="icon-only" id="move-{sec.id}:down" name="move" value="{sec.id}:down" disabled={i === draft.sections.length - 1} aria-label="Move {typeLabel[sec.type]} down"><Icon name="chevron-down" size="sm" /></button>
							</span>
						</li>
					{/each}
				</ol>
			</section>
			<section class="panel" aria-labelledby="db-cal-h">
				<h2 id="db-cal-h">Dashboard calendars</h2>
				<p class="hint">Which calendars the dashboard shows side by side. Leave all unticked to show every calendar.</p>
				{#each data.calendars as c (c.id)}
					<label class="check"><input type="checkbox" name="calendar" value={c.id} checked={s.calendarIds?.includes(c.id) ?? false} /> {c.name}</label>
				{:else}
					<p class="empty">No calendars yet.</p>
				{/each}
			</section>
		{:else}
			<section class="panel" aria-labelledby="nav-h">
				<h2 id="nav-h">Navigation groups</h2>
				<p class="hint">Groups only appear when they have entries this viewer can open.</p>
				{#each data.groups as g (g.id)}
					<label class="check"><input type="checkbox" name="nav" value={g.id} bind:group={draft.navGroups} /> {g.label}</label>
				{/each}
			</section>
		{/if}

		<div class="actions">
			<button class="btn primary"><Icon name="save" size="sm" /> {t.save}</button>
			{#if failed}
				<p class="form-error" role="alert">{form?.message}</p>
			{:else}
				<p class="saved" role="status">{#if form?.saved}<Icon name="check" size="sm" /> Saved.{/if}</p>
			{/if}
		</div>
		{#if changes.length}
			<p class="save-note">{changes.length} unsaved {changes.length === 1 ? 'change' : 'changes'}. Save to update the campaign for everyone.</p>
		{/if}
	</form>

	<aside class="preview-rail" aria-label="Dashboard preview">
		<DashboardPreview campaign={{ name: data.settings.name, tagline: data.settings.tagline, slug: data.campaign.slug }} {saved} {draft} covers={previewCovers} groups={data.groups} onReset={resetDraft} />
	</aside>
	</div>
</div>

<style>
	.page {
		max-width: 80rem;
	}
	.lede {
		max-width: 46rem;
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
		min-width: 0;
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
		}
	}
	.lede {
		color: var(--ink-2);
		margin: 0.5rem 0 1.25rem;
	}
	.ledger-form {
		gap: 1.25rem;
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		padding: 1rem 1.2rem;
	}
	h2 {
		font-size: 1.2rem;
	}
	.with-tip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.tip {
		display: inline-flex;
		color: var(--ink-3);
		cursor: help;
	}
	.moved {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		padding: 0.75rem 1rem;
		border: var(--border-w, 1px) solid var(--accent-rule);
		border-radius: var(--radius);
		background: var(--accent-soft);
		color: var(--ink-2);
		font-size: 0.9375rem;
	}
	.moved :global(svg) {
		flex: none;
		margin-top: 0.15rem;
		color: var(--accent);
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
		padding: var(--row-pad) 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.sections li:last-child {
		border-bottom: 0;
	}
	.moves {
		display: inline-flex;
		gap: 0.15rem;
	}
	.saved {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--tone-ally);
		font-weight: 700;
	}
	@media (max-width: 600px) {
		.panel {
			padding: 0.9rem 1rem;
		}
		.sections li {
			grid-template-columns: auto minmax(0, 1fr) auto;
		}
		.title {
			grid-column: 2 / -1;
		}
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		/* tick, name and arrows on one line; the heading under them */
		.sections li {
			grid-template-columns: auto minmax(0, 1fr) auto;
			padding: 0.75rem 0;
		}
		.type {
			grid-area: 1 / 2;
		}
		.moves {
			grid-area: 1 / 3;
		}
		.title {
			grid-area: 2 / 1 / auto / -1;
		}
	}
</style>
