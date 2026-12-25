<script lang="ts">
	import { linkBase } from '#lib/site-links';
	import { entryKey } from '#lib/entry-url';
	import { page } from '$app/state';
	import Art from '#lib/components/Art.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import { KINDS } from '#lib/nav';
	import { formatDate } from '#lib/time';
	import type { CardData } from '#lib/home/view';
	import type { CardVariant, RichBlock } from '#lib/types';

	// Reusable entry card. The title is the one link (keyboard users tab to it);
	// a stretched pseudo-element makes the whole card clickable for pointers.
	let {
		card,
		variant = 'standard',
		excerpt = [],
		headingLevel = 3,
		eager = false
	}: { card: CardData; variant?: CardVariant; excerpt?: RichBlock[]; headingLevel?: 2 | 3 | 4; eager?: boolean } = $props();

	const href = $derived(`${linkBase(page) ?? ''}/e/${entryKey(card.ref)}`);
	const kind = $derived(KINDS[card.ref.kind]);
	const crop = $derived(variant === 'compact' || (card.ref.kind === 'character' && variant !== 'overlay' && variant !== 'featured') ? 'face' : 'full');
	const hasImage = $derived(variant !== 'text');
</script>

<article class="ledger-entry-card card v-{variant}" data-variant={variant} data-kind={card.ref.kind}>
	{#if hasImage}
		<div class="media" aria-hidden="true">
			<Art art={card.ref.image} picture={card.ref.picture} width={variant === 'compact' ? 64 : variant === 'featured' || variant === 'overlay' ? 720 : 360} crop={variant === 'portrait' ? 'full' : crop} class="art" fallback={card.ref.name} />
			{#if variant === 'overlay' || variant === 'featured'}<span class="shade"></span>{/if}
		</div>
	{/if}
	<div class="body">
		<p class="meta">
			<span class="kind">{card.subtitle ?? kind.singular}</span>
			{#if card.ref.visibility === 'gm'}<span class="chip gm gm-marker" title="Players can't see this entry">GM only</span>{/if}
		</p>
		<svelte:element this={`h${headingLevel}`} class="title ledger-entry-card-title">
			<a {href} class="stretched">{card.ref.name}</a>
		</svelte:element>
		{#if variant !== 'compact' && card.summary}<p class="summary">{card.summary}</p>{/if}
		{#if excerpt.length}<div class="excerpt lore"><RichText body={excerpt} /></div>{/if}
		{#if variant !== 'compact' && variant !== 'text' && (card.tags.length || variant === 'standard' || variant === 'horizontal' || variant === 'featured')}
			<p class="foot">
				{#each card.tags.slice(0, 3) as t (t)}<span class="tag">#{t}</span>{/each}
				<span class="updated">Updated <time datetime={card.updatedAt}>{formatDate(card.updatedAt.slice(0, 10))}</time></span>
			</p>
		{/if}
	</div>
</article>

<style>
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		background: color-mix(in srgb, var(--surface) var(--card-opacity, 100%), transparent);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		overflow: hidden;
		transition:
			transform 0.18s ease,
			box-shadow 0.18s ease,
			border-color 0.18s ease;
	}
	.card:hover {
		transform: translateY(-2px);
		border-color: var(--accent-rule);
		box-shadow: var(--shadow);
	}
	.card:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.media {
		position: relative;
		overflow: hidden;
		aspect-ratio: 16 / 10;
		background: var(--surface-2);
	}
	.media :global(.art) {
		width: 100%;
		height: 100%;
		transition: transform 0.4s ease;
	}
	.card:hover .media :global(.art) {
		transform: scale(1.04);
	}
	.shade {
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(8 6 4 / 0.88), rgb(8 6 4 / 0.25) 55%, transparent);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: 0.85rem 1rem 1rem;
		min-width: 0;
		flex: 1;
	}
	.meta {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--secondary, var(--ink-3));
	}
	.meta .chip {
		text-transform: none;
		letter-spacing: 0;
	}
	.title {
		font-size: calc(1.15rem * var(--heading-scale, 1));
	}
	.title a {
		color: var(--heading, var(--ink));
		text-decoration: none;
	}
	.title a:hover {
		text-decoration: underline;
	}
	.title a:focus-visible {
		outline: none;
	}
	.stretched::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
	}
	.summary {
		color: var(--ink-2);
		font-size: 0.9375rem;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.excerpt {
		font-size: 0.98rem;
	}
	.foot {
		margin-top: auto;
		padding-top: 0.35rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.6rem;
		align-items: center;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.tag {
		color: var(--secondary, var(--ink-3));
		font-weight: 700;
	}
	.updated {
		margin-left: auto;
	}

	/* featured: big image, prominent title */
	.v-featured .media {
		aspect-ratio: 21 / 9;
	}
	.v-featured .body {
		padding: 1.1rem 1.3rem 1.3rem;
		gap: 0.5rem;
	}
	.v-featured .title {
		font-size: calc(clamp(1.5rem, 2.6vw, 2.1rem) * var(--heading-scale, 1));
	}
	.v-featured .summary {
		font-size: 1.05rem;
		-webkit-line-clamp: 4;
		line-clamp: 4;
	}

	/* overlay: text sits on the image */
	.v-overlay {
		min-height: 15rem;
		justify-content: flex-end;
		border-color: transparent;
	}
	.v-overlay .media {
		position: absolute;
		inset: 0;
		aspect-ratio: auto;
	}
	.v-overlay .body {
		position: relative;
		flex: none;
		color: #fff;
	}
	.v-overlay .meta,
	.v-overlay .foot,
	.v-overlay .tag {
		color: rgb(255 255 255 / 0.85);
	}
	.v-overlay .title a {
		color: #fff;
	}
	.v-overlay .summary {
		color: rgb(255 255 255 / 0.92);
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	/* compact: thumbnail and title */
	.v-compact {
		flex-direction: row;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.65rem;
		box-shadow: none;
	}
	.v-compact .media {
		width: 3rem;
		height: 3rem;
		flex: none;
		aspect-ratio: 1;
		border-radius: 50%;
	}
	.v-compact .body {
		padding: 0;
		gap: 0.1rem;
	}
	.v-compact .title {
		font-size: 1rem;
		font-family: var(--font-ui);
		font-weight: 700;
	}
	.v-compact .meta {
		font-size: 0.6875rem;
	}

	/* portrait: tall, for characters */
	.v-portrait .media {
		aspect-ratio: 3 / 4;
	}
	.v-portrait .body {
		text-align: center;
		align-items: center;
		padding: 0.7rem 0.8rem 0.9rem;
	}
	.v-portrait .summary {
		font-size: 0.875rem;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.v-portrait .foot {
		display: none;
	}

	/* horizontal: image beside text */
	.v-horizontal {
		flex-direction: row;
	}
	.v-horizontal .media {
		width: 38%;
		max-width: 14rem;
		aspect-ratio: auto;
		flex: none;
	}

	/* text only */
	.v-text {
		box-shadow: none;
		border-width: 0 0 var(--border-w, 1px) 0;
		border-radius: 0;
		background: transparent;
	}
	.v-text:hover {
		transform: none;
		box-shadow: none;
	}
	.v-text .body {
		padding: 0.55rem 0.1rem;
	}

	@media (max-width: 520px) {
		.v-horizontal {
			flex-direction: column;
		}
		.v-horizontal .media {
			width: 100%;
			max-width: none;
			aspect-ratio: 16 / 9;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.card,
		.card:hover,
		.card:hover .media :global(.art) {
			transform: none;
		}
	}
</style>
