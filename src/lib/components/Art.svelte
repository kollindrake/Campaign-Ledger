<script lang="ts">
	import { artSvg } from '$lib/art';
	import type { Art } from '$lib/types';

	let {
		art,
		label = '',
		crop = 'full',
		class: cls = '',
		fallback = ''
	}: { art?: Art; label?: string; crop?: 'full' | 'face'; class?: string; fallback?: string } = $props();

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

{#if art}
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
	.art-fallback {
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--ink-3);
	}
</style>
