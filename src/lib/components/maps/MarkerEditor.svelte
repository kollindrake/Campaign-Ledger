<script lang="ts">
	import EntrySelect, { type PickEntry } from '#lib/components/builder/EntrySelect.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { iconSvg, MARKER_ICON_GROUPS } from '#lib/map/icons';
	import type { MarkerCategoryView } from '#lib/map/types';
	import { uploadMarkerImage } from '#lib/map/upload';
	import type { MapMarkerProperty } from '#lib/types';

	export interface MarkerDraft {
		id: string | null;
		x: number;
		y: number;
		name: string;
		description: string;
		icon: string | null;
		color: string | null;
		image: string | null;
		imageUrl: string | null;
		entryId: string | null;
		categoryId: string | null;
		tags: string[];
		properties: MapMarkerProperty[];
		gmOnly: boolean;
	}

	let {
		draft,
		categories,
		entries,
		error = null,
		busy = false,
		onsave,
		ondelete,
		oncancel
	}: {
		draft: MarkerDraft;
		categories: MarkerCategoryView[];
		entries: PickEntry[];
		error?: string | null;
		busy?: boolean;
		onsave: (d: MarkerDraft) => void;
		ondelete: (id: string) => void;
		oncancel: () => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let d = $state(structuredClone($state.snapshot(draft)) as MarkerDraft);
	let tagText = $state(d.tags.join(', '));
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);
	let confirmDelete = $state(false);
	const cat = $derived(categories.find((c) => c.id === d.categoryId) ?? null);
	const shownIcon = $derived(d.icon ?? cat?.icon ?? 'pin');
	const shownColor = $derived(d.color ?? cat?.color ?? '#8a3a2a');
	const linked = $derived(entries.find((e) => e.id === d.entryId) ?? null);

	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		uploading = true;
		uploadError = null;
		const r = await uploadMarkerImage(file);
		uploading = false;
		input.value = '';
		if ('error' in r) uploadError = r.error;
		else {
			d.image = r.file;
			d.imageUrl = URL.createObjectURL(file);
		}
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		onsave({ ...$state.snapshot(d), tags: tagText.split(',').map((t) => t.trim()).filter(Boolean) } as MarkerDraft);
	}
</script>

<form class="ledger-form marker-editor" onsubmit={submit}>
	<div class="editor-head">
		<span class="swatch" style="background:{shownColor}">{@html iconSvg(shownIcon, 18, 2.2)}</span>
		<h2>{d.id ? 'Edit marker' : 'New marker'}</h2>
	</div>
	{#if error}<p class="form-error" role="alert">{error}</p>{/if}

	<div class="field">
		<label for="mk-name">Name</label>
		<input id="mk-name" bind:value={d.name} maxlength="120" placeholder={linked ? linked.name : 'e.g. Saltmarsh'} />
		{#if linked && !d.name}<span class="hint">Shows the linked entry’s name to everyone who can see that entry. Players who can’t see it see “Unnamed place”.</span>{/if}
	</div>

	<div class="field">
		<label for="mk-entry">Linked entry</label>
		<EntrySelect id="mk-entry" {entries} value={d.entryId ?? ''} onchange={(v) => (d.entryId = v || null)} />
		{#if linked?.gmOnly}<span class="hint">This entry is GM only. Players who can see the marker won’t see the link or the entry.</span>{/if}
	</div>

	<div class="row">
		<div class="field">
			<label for="mk-cat">Category</label>
			<select id="mk-cat" bind:value={d.categoryId}>
				<option value={null}>Uncategorised</option>
				{#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="mk-vis">Who can see it</label>
			<select id="mk-vis" value={d.gmOnly ? 'gm' : 'members'} onchange={(e) => (d.gmOnly = e.currentTarget.value === 'gm')}>
				<option value="members">Everyone who can see the map</option>
				<option value="gm">Game Masters only</option>
			</select>
		</div>
	</div>

	<div class="field">
		<label for="mk-desc">Description</label>
		<textarea id="mk-desc" bind:value={d.description} rows="3" maxlength="4000"></textarea>
	</div>

	<fieldset>
		<legend>Icon</legend>
		<div class="icon-groups" role="radiogroup" aria-label="Marker icon">
			<div class="icons">
				<button type="button" class="icon-choice default" role="radio" aria-checked={d.icon === null} class:on={d.icon === null} onclick={() => (d.icon = null)} title="Use the category's icon">
					<span>{@html iconSvg(cat?.icon ?? 'pin', 18)}</span><span class="tiny">Category</span>
				</button>
			</div>
			{#each MARKER_ICON_GROUPS as g (g.label)}
				<p class="group-label">{g.label}</p>
				<div class="icons">
					{#each g.icons as i (i.name)}
						<button type="button" class="icon-choice" role="radio" aria-checked={d.icon === i.name} class:on={d.icon === i.name} onclick={() => (d.icon = i.name)} aria-label={i.label} title={i.label}>
							{@html iconSvg(i.name, 18)}
						</button>
					{/each}
				</div>
			{/each}
		</div>
		<label class="check">
			<input type="checkbox" checked={d.color !== null} onchange={(e) => (d.color = e.currentTarget.checked ? (cat?.color ?? '#8a3a2a') : null)} /> Own colour
			{#if d.color !== null}<input type="color" bind:value={d.color} aria-label="Marker colour" />{/if}
		</label>
	</fieldset>

	<div class="field">
		<span class="label">Image</span>
		<div class="image-row">
			{#if d.imageUrl}<img src={d.imageUrl} alt="" />{/if}
			<label class="btn small">
				<Icon name="image" size="sm" /> {d.image ? 'Replace' : 'Upload'}
				<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="visually-hidden" onchange={upload} />
			</label>
			{#if d.image}<button type="button" class="btn small ghost" onclick={() => ((d.image = null), (d.imageUrl = null))}>Remove</button>{/if}
			{#if uploading}<span class="hint">Uploading…</span>{/if}
		</div>
		{#if uploadError}<p class="form-error">{uploadError}</p>{/if}
	</div>

	<div class="field">
		<label for="mk-tags">Tags <span class="hint">(comma separated)</span></label>
		<input id="mk-tags" bind:value={tagText} placeholder="port, haunted" />
	</div>

	<fieldset>
		<legend>Custom properties</legend>
		{#each d.properties as p, i (i)}
			<div class="prop-row">
				<input aria-label="Property name" bind:value={p.name} placeholder="Name" maxlength="60" />
				<input aria-label="Property value" bind:value={p.value} placeholder="Value" maxlength="500" />
				<button type="button" class="icon-only" aria-label="Remove property" onclick={() => d.properties.splice(i, 1)}><Icon name="x" size="sm" /></button>
			</div>
		{/each}
		<div><button type="button" class="btn small ghost" onclick={() => d.properties.push({ name: '', value: '' })}><Icon name="plus" size="sm" /> Add property</button></div>
	</fieldset>

	<div class="actions">
		<button class="btn primary" disabled={busy || uploading}><Icon name="check" size="md" /> {busy ? 'Saving…' : 'Save marker'}</button>
		<button type="button" class="btn ghost" onclick={oncancel}>Cancel</button>
		{#if d.id}
			{#if confirmDelete}
				<button type="button" class="btn danger" onclick={() => ondelete(d.id!)}>Delete for good</button>
			{:else}
				<button type="button" class="btn ghost danger" onclick={() => (confirmDelete = true)}><Icon name="trash-2" size="sm" /> Delete</button>
			{/if}
		{/if}
	</div>
	<p class="hint">Drag the marker on the map to move it.</p>
</form>

<style>
	.marker-editor {
		gap: 0.7rem;
	}
	.editor-head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	.editor-head h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.swatch {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		color: #fff;
		flex: none;
	}
	.icon-groups {
		display: grid;
		gap: 0.25rem;
		max-height: 20rem;
		overflow-y: auto;
		padding-right: 0.15rem;
	}
	/* phones: the panel is a bottom sheet that scrolls already, so no scroll inside it */
	@media (max-width: 640px) {
		.icon-groups {
			max-height: none;
			overflow: visible;
		}
	}
	.group-label {
		margin: 0.4rem 0 0;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.icons {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(2.4rem, 1fr));
		gap: 0.25rem;
	}
	.icon-choice {
		display: grid;
		place-items: center;
		height: 2.4rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink-2);
		cursor: pointer;
	}
	.icon-choice.default {
		grid-column: span 2;
		grid-template-columns: auto auto;
		gap: 0.3rem;
	}
	.icon-choice.on {
		border-color: var(--accent);
		background: var(--accent-soft, var(--surface-2));
		color: var(--accent);
	}
	.tiny {
		font-size: 0.7rem;
		font-weight: 700;
	}
	.label {
		font-weight: 700;
	}
	.image-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.image-row img {
		width: 4rem;
		height: 4rem;
		object-fit: cover;
		border-radius: var(--radius-sm);
	}
	.prop-row {
		display: grid;
		grid-template-columns: 1fr 1.4fr auto;
		gap: 0.35rem;
		align-items: center;
	}
	.hint {
		margin: 0;
	}
</style>
