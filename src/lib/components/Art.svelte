<script lang="ts">
	import { page } from '$app/state';
	import { artSvg, ownIds } from '#lib/art';
	import { sizedSources } from '#lib/entry-figure';
	import { uploadSlug } from '#lib/site-links';
	import type { Art } from '#lib/types';

	let {
		art,
		label = '',
		crop = 'full',
		class: cls = '',
		fallback = '',
		picture = undefined,
		width = undefined
	}: {
		art?: Art;
		label?: string;
		crop?: 'full' | 'face';
		class?: string;
		fallback?: string;
		/** an uploaded picture (file name in the campaign's uploads); shown instead of the art */
		picture?: string | null;
		/** about how wide the picture is shown, in CSS pixels: a WebP copy that size (and one twice it for sharp screens) loads instead of the original */
		width?: number;
	} = $props();

	// Uploads are served per campaign, and to visitors on the public site; anywhere else the art is shown.
	const slug = $derived(uploadSlug(page));
	const sources = $derived(picture && slug !== null ? sizedSources(slug, picture, width ?? (crop === 'face' ? 64 : 400)) : null);
	const src = $derived(sources?.src ?? '');
	let broken = $state<string | null>(null);
	const uid = $props.id();
	const svg = $derived(art ? ownIds(artSvg(art, label, crop), uid) : '');
	const initials = $derived(
		fallback
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((w) => w[0])
			.join('')
	);
</script>

{#if src && broken !== src}
	<span class="art art-picture crop-{crop} {cls}"><img {src} srcset={sources?.srcset || undefined} alt={label} loading="lazy" decoding="async" onerror={() => (broken = src)} /></span>
{:else if art}
	<span class="art {cls}">{@html svg}</span>
{:else}
	<span class="art art-fallback {cls}" aria-hidden="true">{initials}</span>
{/if}

<style>
	.art {
		display: block;
		overflow: hidden;
		background: var(--surface-2);
	}
	.art :global(svg) {
		width: 100%;
		height: 100%;
	}
	.art-picture img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: center 30%;
	}
	.art-picture.crop-face img {
		object-position: center 20%;
	}
	.art-fallback {
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--ink-3);
	}
</style>
