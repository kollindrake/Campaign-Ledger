<script lang="ts">
	import { accentVars } from '#lib/color';
	import { LAYOUT_LABELS } from '#lib/nav';
	import { diffSettings, safeAccent, type SettingsDraft } from '#lib/preview';
	import type { NavGroupId, SceneArt } from '#lib/types';
	import SidebarCover from '#lib/components/SidebarCover.svelte';
	import { getThemeContext } from '#lib/theme-context';

	let {
		campaign,
		saved,
		draft,
		covers,
		groups,
		onReset
	}: {
		campaign: { name: string; tagline: string; slug: string };
		saved: SettingsDraft;
		draft: SettingsDraft;
		covers: { key: string; label: string; art: SceneArt }[];
		groups: { id: NavGroupId; label: string }[];
		onReset: () => void;
	} = $props();

	const theme = getThemeContext();
	let view = $state<'draft' | 'saved'>('draft');

	const coverLabels = $derived(Object.fromEntries(covers.map((c) => [c.key, c.label])));
	const changes = $derived(diffSettings(saved, draft, { layouts: LAYOUT_LABELS, covers: coverLabels }));
	const hasChanges = $derived(changes.length > 0);
	const effectiveView = $derived(hasChanges ? view : 'saved');
	const active = $derived(effectiveView === 'draft' ? draft : saved);
	const activeName = $derived((active.name ?? campaign.name).trim() || campaign.name);
	const activeTagline = $derived((active.tagline ?? campaign.tagline).trim());
	const activeAccent = $derived(safeAccent(active.accent, saved.accent));
	const activeCover = $derived(covers.find((c) => c.key === active.coverPreset) ?? covers[0]);
	const enabledSections = $derived(active.sections.filter((sec) => sec.enabled));
	const firstDirectoryId = $derived(enabledSections.find((sec) => sec.type.startsWith('directory'))?.id);
	const activeNavGroups = $derived(groups.filter((g) => active.navGroups.includes(g.id)));
	// '' = no accent of its own: the preview inherits the page's (theme) accent
	const accentStyle = $derived(activeAccent ? accentVars(activeAccent) : '');

	const span: Record<string, string> = {
		intro: 'full',
		feature: 'main',
		activity: 'side',
		roster: 'full',
		calendars: 'full',
		'directory-characters': 'full',
		'directory-sessions': 'full',
		'last-session': 'full'
	};

	function handleReset() {
		view = 'draft';
		onReset();
	}
</script>

<section class="preview-panel" id="dashboard-preview" aria-labelledby="preview-heading">
	<div class="preview-head">
		<div class="preview-title-row">
			<h2 id="preview-heading">Dashboard preview</h2>
			<span class="chip" class:accent={hasChanges && effectiveView === 'draft'}>
				{#if !hasChanges}
					Matches saved
				{:else if effectiveView === 'draft'}
					Unsaved draft
				{:else}
					Saved version
				{/if}
			</span>
		</div>
		<p class="preview-note" role="status" aria-live="polite">
			{#if !hasChanges}
				Change the fields on this page to compare a draft with the saved dashboard before saving.
			{:else if effectiveView === 'draft'}
				Showing your local draft ({LAYOUT_LABELS[active.layout]}, {activeCover?.label ?? active.coverPreset}{activeAccent ? `, ${activeAccent}` : ''}). Nothing is saved yet.
			{:else}
				Comparing against the currently saved campaign dashboard.
			{/if}
		</p>
		<div class="preview-controls">
			<div class="segmented" role="group" aria-label="Compare preview version">
				<button
					type="button"
					class="seg-btn"
					aria-pressed={effectiveView === 'draft'}
					disabled={!hasChanges}
					onclick={() => (view = 'draft')}
				>
					Draft
				</button>
				<button
					type="button"
					class="seg-btn"
					aria-pressed={effectiveView === 'saved'}
					disabled={!hasChanges}
					onclick={() => (view = 'saved')}
				>
					Saved
				</button>
			</div>
			<button type="button" class="btn ghost reset-btn" disabled={!hasChanges} onclick={handleReset}>
				Reset changes
			</button>
		</div>
	</div>

	{#if hasChanges}
		<ul class="change-list" aria-label="Unsaved changes">
			{#each changes as change (change.field)}
				<li class="change-chip">{change.label}</li>
			{/each}
		</ul>
	{/if}

	<div class="stage themed" style={accentStyle} aria-hidden="true">
		<div class="mini-shell">
			<div class="mini-sidebar">
				<div class="mini-identity">
					{#if activeCover}
						<SidebarCover art={activeCover.art} cover={theme.sidebar} slug={campaign.slug} />
					{/if}
					<div class="mini-identity-text">
						<span class="mini-campaign-name">{activeName}</span>
						{#if activeTagline}<span class="mini-updated">{activeTagline}</span>{/if}
					</div>
				</div>

				<div class="mini-nav">
					<span class="mini-nav-item active">Dashboard</span>
					<span class="mini-nav-item">Bookmarks</span>
					{#if activeNavGroups.length}
						<div class="mini-nav-groups">
							{#each activeNavGroups as g (g.id)}
								<span class="mini-nav-group">{g.label}</span>
							{/each}
						</div>
					{:else}
						<span class="mini-nav-empty">No menu collections</span>
					{/if}
				</div>
			</div>

			<div class="mini-main">
				{#if active.layout === 'world'}
					<div class="mini-empty">World presentation shows the page built in Appearance → Homepage Builder. The sections below are kept for the other layouts.</div>
				{:else if enabledSections.length === 0}
					<div class="mini-empty">All dashboard sections are currently hidden.</div>
				{:else}
					<div class="mini-dash layout-{active.layout}">
						{#each enabledSections as sec (sec.id)}
							<div class="mini-slot span-{span[sec.type]}">
								{#if sec.type === 'intro'}
									<div class="mini-intro" class:compact={active.layout !== 'explore'}>
										<span class="mini-kicker">{sec.title || 'Overview'}</span>
										<span class="mini-title">{activeName}</span>
										{#if activeTagline}
											<span class="mini-tagline">{activeTagline}</span>
										{/if}
										<span class="mini-lines">
											<span class="mini-line w-full"></span>
											<span class="mini-line w-3q"></span>
										</span>
									</div>
								{:else if sec.type === 'feature'}
									<div class="mini-card">
										<span class="mini-kicker">{sec.title || 'Featured entry'}</span>
										<span class="mini-accent-link">Featured chronicle entry</span>
										<span class="mini-lines">
											<span class="mini-line w-full"></span>
											<span class="mini-line w-2t"></span>
										</span>
									</div>
								{:else if sec.type === 'activity'}
									<div class="mini-card mini-activity">
										<span class="mini-kicker">{sec.title || 'Recently edited'}</span>
										<div class="mini-rows">
											<div class="mini-row"><span class="mini-accent-link">Harbor chart</span><span class="mini-meta">2h ago</span></div>
											<div class="mini-row"><span class="mini-accent-link">Council ledger</span><span class="mini-meta">1d ago</span></div>
										</div>
									</div>
								{:else if sec.type === 'roster'}
									<div class="mini-block">
										<span class="mini-kicker">{sec.title || 'Character portraits'}</span>
										<div class="mini-roster">
											<div class="mini-portrait"><span class="mini-avatar"></span><span class="mini-accent-link">PC</span></div>
											<div class="mini-portrait"><span class="mini-avatar"></span><span class="mini-accent-link">Ally</span></div>
											<div class="mini-portrait"><span class="mini-avatar"></span><span class="mini-accent-link">NPC</span></div>
										</div>
									</div>
								{:else if sec.type === 'calendars'}
									<div class="mini-card mini-cal">
										<span class="mini-kicker">{sec.title || 'Calendars'}</span>
										<div class="mini-cal-row">
											<span class="mini-cal-pill">Current day</span>
											<span class="mini-accent-link">Upcoming event</span>
										</div>
									</div>
								{:else if sec.type === 'last-session'}
									<div class="mini-card">
										<span class="mini-kicker">{sec.title || 'Previously on'}</span>
										<span class="mini-accent-link">Last session played</span>
										<span class="mini-lines">
											<span class="mini-line w-full"></span>
											<span class="mini-line w-3q"></span>
										</span>
									</div>
								{:else if sec.type === 'directory-characters' || sec.type === 'directory-sessions'}
									{#if sec.id === firstDirectoryId}
										<div class="mini-filter">
											<span class="mini-filter-bar">Filter directory…</span>
										</div>
									{/if}
									<div class="mini-card mini-dir">
										<span class="mini-kicker">{sec.title || (sec.type === 'directory-characters' ? 'Characters' : 'Sessions')}</span>
										<div class="mini-rows">
											<div class="mini-row"><span class="mini-accent-link">{sec.type === 'directory-characters' ? 'Character entry' : 'Session log'}</span><span class="mini-meta">Open</span></div>
											<div class="mini-row"><span class="mini-accent-link">{sec.type === 'directory-characters' ? 'Second entry' : 'Previous session'}</span><span class="mini-meta">Open</span></div>
										</div>
									</div>
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>

		<div class="stage-meta">
			<span>{LAYOUT_LABELS[active.layout]} layout</span>
			<span aria-hidden="true">·</span>
			<span>{activeCover?.label ?? active.coverPreset}</span>
			{#if activeAccent}
				<span aria-hidden="true">·</span>
				<span class="swatch-readout"><span class="swatch"></span><code>{activeAccent}</code></span>
			{/if}
		</div>
	</div>

	<div class="preview-foot">
		<a class="back-link" href="#settings-form">Back to settings</a>
	</div>
</section>

<style>
	.preview-panel {
		min-width: 0;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: calc(var(--radius) + 2px);
		background: var(--surface);
		box-shadow: var(--shadow);
		padding: 1.05rem 1.15rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.preview-head {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.preview-title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	h2 {
		font-size: 1.25rem;
	}
	.preview-note {
		font-size: 0.84rem;
		color: var(--ink-3);
		line-height: 1.4;
	}
	.preview-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin-top: 0.1rem;
	}
	.segmented {
		display: inline-flex;
		padding: 0.18rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		gap: 0.18rem;
	}
	.seg-btn {
		min-height: 2rem;
		padding: 0.25rem 0.7rem;
		border: 0;
		border-radius: calc(var(--radius-sm) - 2px);
		background: transparent;
		color: var(--ink-2);
		font-size: 0.84rem;
		font-weight: 700;
		cursor: pointer;
	}
	.seg-btn[aria-pressed='true'] {
		background: var(--surface);
		color: var(--accent);
		box-shadow: var(--shadow);
	}
	.seg-btn:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}
	.reset-btn {
		min-height: 2.1rem;
		padding: 0.25rem 0.65rem;
		font-size: 0.84rem;
	}
	.reset-btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.change-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.change-chip {
		font-size: 0.75rem;
		font-weight: 700;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		border: var(--border-w, 1px) solid var(--accent-rule);
	}

	/* Scoped themed preview stage */
	.stage {
		container-type: inline-size;
		container-name: preview;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius);
		background: var(--paper);
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	.mini-shell {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
	}
	.mini-sidebar {
		padding: 0.6rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		background: color-mix(in srgb, var(--surface-2) 55%, var(--paper));
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
	}
	.mini-identity {
		position: relative;
		border-radius: var(--radius-sm);
		overflow: hidden;
		min-height: 4.5rem;
		display: flex;
		align-items: flex-end;
	}
	.mini-identity::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(10 8 6 / 0.85), rgb(10 8 6 / 0.08) 75%);
	}
	.mini-identity-text {
		position: relative;
		z-index: 1;
		padding: 0.45rem 0.55rem;
		display: flex;
		flex-direction: column;
		color: #fff;
		min-width: 0;
	}
	.mini-campaign-name {
		font-family: var(--font-display);
		font-size: 0.92rem;
		font-weight: 600;
		line-height: 1.15;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.mini-updated {
		font-size: 0.65rem;
		opacity: 0.88;
	}
	.mini-nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
	}
	.mini-nav-item {
		font-size: 0.7rem;
		font-weight: 700;
		padding: 0.2rem 0.45rem;
		border-radius: 4px;
		color: var(--ink-2);
	}
	.mini-nav-item.active {
		background: var(--accent-soft);
		color: var(--accent);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.mini-nav-groups {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-left: auto;
	}
	.mini-nav-group {
		font-size: 0.64rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		padding: 0.14rem 0.38rem;
		border-radius: 999px;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		color: var(--ink-3);
	}
	.mini-nav-empty {
		font-size: 0.66rem;
		font-style: italic;
		color: var(--ink-3);
		margin-left: auto;
	}

	.mini-main {
		padding: 0.7rem;
		min-width: 0;
	}
	.mini-empty {
		padding: 1.25rem 0.75rem;
		text-align: center;
		font-size: 0.8rem;
		font-style: italic;
		color: var(--ink-3);
		border: 1px dashed var(--rule-strong);
		border-radius: var(--radius-sm);
	}
	.mini-dash {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.55rem;
		min-width: 0;
	}
	.mini-slot {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	@container preview (min-width: 320px) {
		.mini-dash.layout-explore,
		.mini-dash.layout-session {
			grid-template-columns: repeat(12, minmax(0, 1fr));
		}
		.mini-dash.layout-explore .span-full,
		.mini-dash.layout-session .span-full {
			grid-column: 1 / -1;
		}
		.mini-dash.layout-explore .span-main,
		.mini-dash.layout-session .span-main {
			grid-column: span 7;
		}
		.mini-dash.layout-explore .span-side,
		.mini-dash.layout-session .span-side {
			grid-column: span 5;
		}
	}

	/* Session layout: spacious rhythm and quiet activity surface */
	.mini-dash.layout-session {
		gap: 0.8rem;
	}
	.mini-dash.layout-session .mini-activity {
		background: transparent;
		border-color: transparent;
		box-shadow: none;
		padding-inline: 0.1rem;
	}

	/* Directory layout: compact narrow single column */
	.mini-dash.layout-directory {
		gap: 0.45rem;
		max-width: 78%;
	}
	.mini-dash.layout-directory .mini-slot {
		grid-column: 1 / -1;
	}

	.mini-intro {
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
		padding-bottom: 0.45rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.mini-intro.compact {
		padding-bottom: 0.32rem;
	}
	.mini-kicker {
		font-size: 0.6rem;
		font-weight: 700;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		color: var(--ink-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.mini-title {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.05rem;
		line-height: 1.15;
		color: var(--ink);
	}
	.mini-intro.compact .mini-title {
		font-size: 0.88rem;
	}
	.mini-tagline {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 0.74rem;
		color: var(--accent);
	}
	.mini-lines {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin-top: 0.18rem;
	}
	.mini-line {
		display: block;
		height: 0.3rem;
		border-radius: 999px;
		background: var(--rule);
	}
	.mini-line.w-full {
		width: 100%;
	}
	.mini-line.w-3q {
		width: 74%;
	}
	.mini-line.w-2t {
		width: 64%;
	}

	.mini-card {
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.45rem 0.55rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}
	.mini-block {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
	}
	.mini-accent-link {
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--accent);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.mini-rows {
		display: flex;
		flex-direction: column;
	}
	.mini-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0.18rem 0;
		border-top: var(--border-w, 1px) solid var(--rule);
	}
	.mini-row:first-child {
		border-top: 0;
		padding-top: 0.05rem;
	}
	.mini-meta {
		font-size: 0.62rem;
		color: var(--ink-3);
		flex-shrink: 0;
	}
	.mini-roster {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.35rem;
	}
	.mini-portrait {
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.3rem;
		display: flex;
		align-items: center;
		gap: 0.3rem;
		min-width: 0;
	}
	.mini-avatar {
		width: 1.1rem;
		height: 1.1rem;
		border-radius: 50%;
		background: var(--accent-soft);
		border: var(--border-w, 1px) solid var(--accent-rule);
		flex-shrink: 0;
	}
	.mini-cal-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.mini-cal-pill {
		font-size: 0.66rem;
		font-weight: 700;
		padding: 0.1rem 0.42rem;
		border-radius: 999px;
		background: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.mini-filter {
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.3rem 0.45rem;
	}
	.mini-filter-bar {
		display: block;
		font-size: 0.66rem;
		color: var(--ink-3);
		background: var(--paper);
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: 4px;
		padding: 0.14rem 0.35rem;
	}

	.stage-meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
		padding: 0.45rem 0.65rem;
		border-top: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
		font-size: 0.74rem;
		color: var(--ink-2);
	}
	.swatch-readout {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.swatch {
		width: 0.72rem;
		height: 0.72rem;
		border-radius: 50%;
		background: var(--accent);
		border: var(--border-w, 1px) solid var(--rule-strong);
	}
	.stage-meta code {
		font-family: var(--font-ui);
		font-size: 0.72rem;
		color: var(--ink-2);
	}

	.preview-foot {
		display: none;
	}
	.back-link {
		font-size: 0.84rem;
		font-weight: 700;
	}
	@media (max-width: 1079px) {
		.preview-foot {
			display: flex;
			justify-content: flex-end;
		}
	}
</style>
