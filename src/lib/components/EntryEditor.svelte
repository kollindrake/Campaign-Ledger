<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { KINDS } from '#lib/nav';
	import type { EntryKind, Visibility } from '#lib/types';

	export interface EditorValues {
		kind: EntryKind;
		name: string;
		summary: string;
		body: string;
		visibility: Visibility;
		gmNote: string;
		characterRole: 'pc' | 'ally' | 'npc';
		characterTitle: string;
	}

	let {
		mode,
		campaignSlug,
		campaignName,
		action,
		cancelHref,
		initial,
		errorMessage = ''
	}: {
		mode: 'create' | 'edit';
		campaignSlug: string;
		campaignName: string;
		action: string;
		cancelHref: string;
		initial: EditorValues;
		errorMessage?: string;
	} = $props();

	const getInitial = () => ({ ...initial });
	let values = $state<EditorValues>(getInitial());
	let submitting = $state(false);

	const kindInfo = $derived(KINDS[values.kind]);
	const kindOptions = Object.values(KINDS);
</script>

<div class="editor-page">
	<nav class="crumbs" aria-label="Breadcrumb">
		<a href="/c/{campaignSlug}">Dashboard</a>
		<span aria-hidden="true">/</span>
		<a href="/c/{campaignSlug}/k/{values.kind}">{kindInfo.label}</a>
		<span aria-hidden="true">/</span>
		<span>{mode === 'create' ? `New ${kindInfo.singular.toLowerCase()}` : 'Edit'}</span>
	</nav>

	<header class="page-head">
		<p class="kicker">{campaignName} <span aria-hidden="true">/</span> GM tools</p>
		<h1>{mode === 'create' ? `Create ${kindInfo.singular.toLowerCase()}` : `Edit ${initial.name}`}</h1>
		<p class="intro">
			{#if mode === 'create'}
				Add a new entry to this campaign. Choose whether players can see it right away or keep it GM-only.
			{:else}
				Update this entry’s details, visibility, or private GM notes.
			{/if}
		</p>
	</header>

	{#if errorMessage}
		<p class="error-banner" role="alert">{errorMessage}</p>
	{/if}

	<form
		class="editor-form"
		method="POST"
		{action}
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update({ reset: false });
				submitting = false;
			};
		}}
	>
		<fieldset class="card">
			<legend>Details</legend>

			{#if mode === 'create'}
				<div class="field">
					<label for="entry-kind">Collection</label>
					<select id="entry-kind" name="kind" bind:value={values.kind}>
						{#each kindOptions as k (k.kind)}
							<option value={k.kind}>{k.singular}</option>
						{/each}
					</select>
				</div>
			{:else}
				<input type="hidden" name="kind" value={values.kind} />
			{/if}

			<div class="field">
				<label for="entry-name">Name</label>
				<input
					id="entry-name"
					type="text"
					name="name"
					maxlength="120"
					required
					placeholder="e.g. Harbor Master’s Ledger"
					bind:value={values.name}
				/>
			</div>

			<div class="field">
				<label for="entry-summary">Summary</label>
				<input
					id="entry-summary"
					type="text"
					name="summary"
					maxlength="280"
					placeholder="One-line overview shown in lists and search"
					bind:value={values.summary}
				/>
			</div>

			{#if values.kind === 'character'}
				<div class="char-grid">
					<div class="field">
						<label for="entry-char-role">Character role</label>
						<select id="entry-char-role" name="characterRole" bind:value={values.characterRole}>
							<option value="npc">NPC</option>
							<option value="ally">Ally</option>
							<option value="pc">Player character</option>
						</select>
					</div>
					<div class="field">
						<label for="entry-char-title">Title or occupation</label>
						<input
							id="entry-char-title"
							type="text"
							name="characterTitle"
							maxlength="80"
							placeholder="e.g. Cartographer"
							bind:value={values.characterTitle}
						/>
					</div>
				</div>
			{/if}

			<div class="field">
				<label for="entry-body">Body</label>
				<textarea
					id="entry-body"
					name="body"
					rows="9"
					placeholder="Write the lore or notes for this entry…"
					bind:value={values.body}
				></textarea>
				<p class="hint">Separate paragraphs with a blank line. Supports **bold**, _italic_, and [[entry-id]] links.</p>
			</div>
		</fieldset>

		<fieldset class="card">
			<legend>Who can see this entry</legend>
			<p class="hint">Visibility applies everywhere: lists, search, recent activity, and direct links.</p>
			<div class="vis-grid">
				<label class="vis-option">
					<input type="radio" name="visibility" value="members" bind:group={values.visibility} />
					<span class="vis-copy">
						<strong>All campaign members</strong>
						<small>Players and GMs can read, bookmark, and find this entry in search.</small>
					</span>
				</label>
				<label class="vis-option gm-opt">
					<input type="radio" name="visibility" value="gm" bind:group={values.visibility} />
					<span class="vis-copy">
						<strong>GM only</strong>
						<small>Hidden from players in lists, search, activity, and direct links.</small>
					</span>
				</label>
			</div>
		</fieldset>

		<fieldset class="card gm-card">
			<legend><Icon name="eye-off" size={16} /> Private GM note</legend>
			<p class="hint">Optional secret notes for yourself. Players never see this, even when the entry is shared.</p>
			<textarea
				id="entry-gm-note"
				name="gmNote"
				rows="4"
				aria-label="Private GM note"
				placeholder="Secrets, plot hooks, or reminders…"
				bind:value={values.gmNote}
			></textarea>
		</fieldset>

		<div class="actions-bar panel">
			<a class="btn" href={cancelHref}>Cancel</a>
			<button class="btn primary" disabled={submitting}>
				{#if submitting}
					Saving…
				{:else}
					{mode === 'create' ? 'Create entry' : 'Save changes'}
				{/if}
			</button>
		</div>
	</form>
</div>

<style>
	.editor-page {
		max-width: 50rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.page-head {
		padding-bottom: 0.25rem;
	}
	.kicker span {
		color: var(--accent);
		padding: 0 0.2rem;
	}
	h1 {
		font-size: clamp(1.9rem, 3.6vw, 2.5rem);
		margin: 0.3rem 0 0.35rem;
		overflow-wrap: anywhere;
	}
	.intro,
	.hint {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.error-banner {
		padding: 0.8rem 1rem;
		border: 1px solid var(--hidden);
		border-left: 4px solid var(--hidden);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
		color: var(--hidden);
		font-weight: 700;
	}
	.editor-form {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.card {
		min-width: 0;
		border: 1px solid var(--rule);
		border-radius: calc(var(--radius) + 2px);
		background: var(--surface);
		box-shadow: var(--shadow);
		padding: 1.1rem clamp(1rem, 2.5vw, 1.4rem) 1.25rem;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}
	.gm-card {
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 5%, var(--surface));
	}
	legend {
		float: left;
		width: 100%;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.25rem;
		padding: 0;
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}
	.gm-card legend {
		color: var(--hidden);
	}
	legend + * {
		clear: both;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	label {
		font-size: 0.875rem;
		font-weight: 700;
	}
	input[type='text'],
	select,
	textarea {
		width: 100%;
		padding: 0.55rem 0.75rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		font: inherit;
		color: var(--ink);
		min-width: 0;
	}
	textarea {
		resize: vertical;
		line-height: 1.6;
	}
	input[type='text']:focus,
	select:focus,
	textarea:focus {
		background: var(--surface);
	}
	.char-grid {
		display: grid;
		grid-template-columns: minmax(0, 12rem) minmax(0, 1fr);
		gap: 0.75rem;
	}
	.vis-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
		gap: 0.65rem;
	}
	.vis-option {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		padding: 0.8rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
		cursor: pointer;
	}
	.vis-option:has(input:checked) {
		border-color: var(--accent-rule);
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 1px var(--accent-rule);
	}
	.vis-option.gm-opt:has(input:checked) {
		border-color: var(--hidden);
		background: color-mix(in srgb, var(--hidden) 10%, var(--surface));
		box-shadow: inset 0 0 0 1px var(--hidden);
	}
	.vis-option input {
		accent-color: var(--accent);
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.15rem;
		flex: none;
	}
	.vis-copy {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		line-height: 1.35;
	}
	.vis-copy small {
		font-weight: 400;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.actions-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
	}
	@media (max-width: 560px) {
		.char-grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.actions-bar {
			flex-direction: column-reverse;
			align-items: stretch;
		}
		.actions-bar .btn {
			justify-content: center;
		}
	}
</style>
