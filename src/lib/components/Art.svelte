<script lang="ts">
	import { page } from '$app/state';
	import { artSvg } from '#lib/art';
	import type { Art } from '#lib/types';

	let {
		art,
		label = '',
		crop = 'full',
		class: cls = '',
		fallback = '',
		picture = undefined
	}: {
		art?: Art;
		label?: string;
		crop?: 'full' | 'face';
		class?: string;
		fallback?: string;
		/** an uploaded picture (file name in the campaign's uploads); shown instead of the art */
		picture?: string | null;
	} = $props();

	// Uploads are served per campaign; outside a campaign page the art is shown.
	const src = $derived(picture && page.params.campaign ? `/c/${page.params.campaign}/theme-assets/${picture}` : '');
	let broken = $state<string | null>(null);
	const svg = $derived(art ? artSvg(art, label, crop) : '');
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
	<span class="art art-picture crop-{crop} {cls}"><img {src} alt={label} loading="lazy" decoding="async" onerror={() => (broken = src)} /></span>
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
