<script lang="ts">
	import { sizedSources } from '#lib/entry-figure';
	import type { SceneArt, ThemeSidebar } from '#lib/types';
	import Art from './Art.svelte';

	// The picture behind the campaign name in the sidebar: the theme's sidebar
	// cover image cropped around its focal point, or the campaign's cover art
	// when there is none or it can't be loaded. Fills its positioned parent.
	let {
		art,
		cover,
		slug,
		failed = $bindable(false)
	}: { art: SceneArt; cover: ThemeSidebar; slug: string; /** the chosen image could not be loaded */ failed?: boolean } = $props();

	// wide pictures are scaled to the card's height, so ask for more than its width
	const sources = $derived(cover.image ? sizedSources(slug, cover.image, 640) : null);
	$effect(() => {
		void cover.image;
		failed = false;
	});
</script>

{#if sources && !failed}
	{#key sources.src}
		<img
			class="sidebar-cover"
			src={sources.src}
			srcset={sources.srcset || undefined}
			alt=""
			decoding="async"
			style="object-position:{cover.focusX}% {cover.focusY}%"
			onerror={() => (failed = true)}
		/>
	{/key}
{:else}
	<Art {art} class="sidebar-cover" />
{/if}

<style>
	img,
	:global(.art.sidebar-cover) {
		position: absolute;
		inset: 0;
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		/* behind transparent pictures */
		background: #14110d;
	}
</style>
