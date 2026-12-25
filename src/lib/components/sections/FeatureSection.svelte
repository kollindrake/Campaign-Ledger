<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import Art from '#lib/components/Art.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import { page } from '$app/state';
	import type { EntryRef, RichBlock } from '#lib/types';

	let { id, title, feature }: { id: string; title: string; feature: { ref: EntryRef; summary: string; body: RichBlock[] } | null } = $props();

	let expanded = $state(false);
	const PREVIEW = 2;
	const href = $derived(feature ? `/c/${page.params.campaign}/e/${entryKey(feature.ref)}` : '');
</script>

<section class="feature panel ledger-card" aria-labelledby="{id}-h">
	{#if feature}
		<a class="image-link" {href} tabindex="-1" aria-hidden="true">
			<Art art={feature.ref.image} picture={feature.ref.picture} width={720} class="feature-art" />
		</a>
		<div class="content">
			<p class="kicker">{title}</p>
			<h2 id="{id}-h"><a {href}>{feature.ref.name}</a></h2>
			<p class="summary">{feature.summary}</p>
			<div class="lore excerpt" class:collapsed={!expanded} id="{id}-excerpt">
				<RichText body={expanded ? feature.body : feature.body.slice(0, PREVIEW)} />
			</div>
			<div class="actions">
				{#if feature.body.length > PREVIEW}
					<button class="btn" aria-expanded={expanded} aria-controls="{id}-excerpt" onclick={() => (expanded = !expanded)}>
						{expanded ? 'Show less' : 'Keep reading'}
					</button>
				{/if}
				<a class="btn ghost" {href}>Open entry</a>
			</div>
		</div>
	{:else}
		<div class="content">
			<h2 id="{id}-h">{title}</h2>
			<p class="empty">No featured entry is set.</p>
		</div>
	{/if}
</section>

<style>
	.feature {
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	.image-link {
		display: block;
	}
	.feature :global(.feature-art) {
		aspect-ratio: 16 / 7;
		width: 100%;
	}
	.content {
		padding: 1.25rem clamp(1rem, 2.5vw, 1.75rem) 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}
	h2 {
		font-size: calc(clamp(1.5rem, 2.6vw, 2rem) * var(--heading-scale, 1));
	}
	h2 a {
		color: var(--heading, var(--ink));
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent);
	}
	.summary {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.1rem;
		color: var(--ink-2);
		max-width: var(--measure);
	}
	.excerpt {
		position: relative;
	}
	.excerpt.collapsed::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 3.5rem;
		background: linear-gradient(to bottom, transparent, var(--surface));
		pointer-events: none;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		margin-top: 0.4rem;
	}
</style>
