<script lang="ts">
	import { enhance } from '$app/forms';
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { SceneArt } from '#lib/types';

	// The campaign's cover image, picked in Appearance → Theme → Branding (it used
	// to live in Campaign Details). The cover is campaign artwork rather than a
	// theme setting, so it saves straight away through the theme page's ?/cover
	// action instead of waiting for Preview or Publish.
	let {
		preset,
		options,
		onsaved
	}: {
		preset: string;
		options: { key: string; label: string; art: SceneArt }[];
		onsaved?: () => void;
	} = $props();

	const initial = () => preset;
	let picked = $state(initial());
	let status = $state('');
	let busy = $state(false);
	const changed = $derived(picked !== preset);
</script>

<form
	class="cover-picker"
	method="POST"
	action="?/cover"
	use:enhance={() => {
		busy = true;
		status = '';
		return async ({ result, update }) => {
			await update({ reset: false });
			busy = false;
			if (result.type === 'success') {
				status = 'Cover image saved.';
				onsaved?.();
			} else status = result.type === 'failure' ? String(result.data?.message ?? 'That did not work.') : 'Something went wrong. Try again.';
		};
	}}
>
	<fieldset>
		<legend>
			Cover image
			<span class="tip" data-tip="Campaign artwork, saved straight away (not part of the theme draft). Used by the sidebar when it has no cover image of its own, the “Cover art” banner and the sign-in page banner."><Icon name="info" size="sm" label="About the cover image" /></span>
		</legend>
		<p class="hint">Shown at the top of the sidebar (unless a sidebar cover image is set) and as the banner when Banner is set to Cover art.</p>
		<div class="covers">
			{#each options as c (c.key)}
				<label class="cover">
					<input type="radio" name="cover" value={c.key} bind:group={picked} />
					<Art art={c.art} class="cover-art" />
					<span class="name">{c.label}</span>
				</label>
			{/each}
		</div>
		<div class="actions">
			<button class="btn small" disabled={!changed || busy}><Icon name="save" size="sm" /> Save cover image</button>
			<p class="hint" role="status" aria-live="polite">{status}</p>
		</div>
	</fieldset>
</form>

<style>
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	legend {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0;
		margin-bottom: 0.25rem;
		font-weight: 700;
	}
	.tip {
		display: inline-flex;
		color: var(--ink-3);
		cursor: help;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.covers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
		gap: 0.6rem;
	}
	.cover {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		font-size: 0.8125rem;
		position: relative;
		cursor: pointer;
	}
	/* the radio stays focusable and readable by screen readers; the artwork shows the choice */
	.cover input {
		position: absolute;
		top: 0.4rem;
		left: 0.4rem;
		margin: 0;
		accent-color: var(--accent);
	}
	.cover :global(.cover-art) {
		display: block;
		aspect-ratio: 16 / 9;
		border-radius: var(--radius-sm);
		box-shadow: 0 0 0 var(--border-w, 1px) var(--rule);
		transition: box-shadow 0.12s ease;
	}
	.cover:hover :global(.cover-art) {
		box-shadow: 0 0 0 2px var(--rule-strong);
	}
	.cover:has(input:checked) :global(.cover-art) {
		box-shadow: 0 0 0 3px var(--accent);
	}
	.cover:has(input:focus-visible) :global(.cover-art) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.cover:has(input:checked) .name {
		font-weight: 700;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
</style>
