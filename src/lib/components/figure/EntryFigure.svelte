<script lang="ts">
	import { figureWidth, sizedSources, uploadUrl } from '#lib/entry-figure';
	import type { EntryFigure } from '#lib/types';
	import Lightbox from './Lightbox.svelte';

	// An entry's featured picture as the entry page shows it: the framed image
	// (a WebP copy sized for the layout), its caption and artist, and a larger
	// view on click. Colours, borders, radius and type come from the campaign
	// theme's variables; no background is painted behind the image so
	// transparent PNG and WebP pictures keep their transparency.
	let {
		slug,
		file,
		figure,
		name,
		/** a local preview (object URL) shown instead of the stored file */
		previewSrc = null,
		eager = false,
		/** used inside the editor's preview: no lightbox */
		inert = false
	}: { slug: string; file: string; figure: EntryFigure; name: string; previewSrc?: string | null; eager?: boolean; inert?: boolean } = $props();

	const sources = $derived(previewSrc ? { src: previewSrc, srcset: '' } : sizedSources(slug, file, figureWidth(figure)));
	const alt = $derived(figure.alt || `Picture of ${name}`);
	const caption = $derived(figure.showCaption ? figure.caption : '');
	const credit = $derived(figure.showCredit ? figure.credit : '');
	const source = $derived(figure.showCredit ? figure.sourceUrl : '');
	let open = $state(false);
	let broken = $state(false);
</script>

<figure
	class="ledger-entry-figure ef size-{figure.size} aspect-{figure.aspect} fit-{figure.fit} focus-{figure.focus} radius-{figure.radius} layout-{figure.layout}"
	class:bordered={figure.border}
>
	{#if broken}
		<div class="frame missing" role="img" aria-label="{alt} (the image could not be loaded)">Image unavailable</div>
	{:else if inert}
		<div class="frame"><img src={sources.src} {alt} decoding="async" /></div>
	{:else}
		<button type="button" class="frame" aria-label="View larger: {alt}" onclick={() => (open = true)}>
			<img src={sources.src} srcset={sources.srcset || undefined} {alt} loading={eager ? 'eager' : 'lazy'} fetchpriority={eager ? 'high' : undefined} decoding="async" onerror={() => (broken = true)} />
		</button>
	{/if}
	{#if caption || credit || source}
		<figcaption>
			{#if caption}<span class="caption">{caption}</span>{/if}
			{#if credit || source}
				<span class="credit">
					{#if credit}Art by {#if source}<a href={source} target="_blank" rel="noopener noreferrer nofollow">{credit}</a>{:else}{credit}{/if}{:else}<a href={source} target="_blank" rel="noopener noreferrer nofollow">Image source</a>{/if}
				</span>
			{/if}
		</figcaption>
	{/if}
</figure>

{#if !inert && !previewSrc}
	<Lightbox {open} src={uploadUrl(slug, file)} {alt} {caption} {credit} {source} onClose={() => (open = false)} />
{/if}

<style>
	.ef {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
		--ef-radius: var(--radius);
	}
	.radius-none {
		--ef-radius: 0px;
	}
	.radius-round {
		--ef-radius: max(1.25rem, calc(var(--radius) * 2));
	}
	.frame {
		display: block;
		width: 100%;
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		border-radius: var(--ef-radius);
		overflow: hidden;
		cursor: zoom-in;
		color: inherit;
		font: inherit;
	}
	div.frame {
		cursor: default;
	}
	.bordered .frame {
		border: var(--border-w, 1px) solid var(--rule-strong, var(--rule));
		box-shadow: var(--shadow);
	}
	.frame:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 3px;
	}
	img {
		display: block;
		width: 100%;
		height: auto;
		object-position: center center;
	}
	.aspect-square img {
		aspect-ratio: 1;
	}
	.aspect-portrait img {
		aspect-ratio: 3 / 4;
	}
	.aspect-landscape img {
		aspect-ratio: 16 / 9;
	}
	.layout-full.aspect-landscape img {
		aspect-ratio: 21 / 8;
	}
	.aspect-original img {
		max-height: 80vh;
		object-fit: contain;
	}
	.fit-cover:not(.aspect-original) img {
		object-fit: cover;
	}
	.fit-contain:not(.aspect-original) img {
		object-fit: contain;
	}
	.focus-top img {
		object-position: center top;
	}
	.focus-bottom img {
		object-position: center bottom;
	}
	.missing {
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		color: var(--ink-3);
		font-size: 0.875rem;
		border: var(--border-w, 1px) dashed var(--rule-strong, var(--rule));
	}
	figcaption {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.875rem;
		color: var(--ink-2);
		line-height: 1.4;
	}
	.caption {
		font-family: var(--font-lore);
		font-style: italic;
	}
	.credit {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.credit a {
		color: var(--link, var(--accent));
	}
	.layout-center figcaption,
	.layout-full figcaption {
		text-align: center;
		align-items: center;
	}
</style>
