<script lang="ts">
	import Art from './Art.svelte';
	import type { SceneArt, ThemeBanner } from '#lib/types';

	// Campaign banner. Height, crop, focal point and overlay come from the
	// campaign theme; the title sits on top so a GM can see whether it hides
	// the artwork.
	let {
		banner,
		name,
		tagline,
		cover,
		imageUrl
	}: { banner: ThemeBanner; name: string; tagline: string; cover: SceneArt; imageUrl: string | null } = $props();

	const pos = $derived(`${banner.focusX}% ${banner.focusY}%`);
	const imgStyle = $derived(`object-position:${pos};transform:scale(${banner.zoom});transform-origin:${pos}`);
</script>

<header
	class="ledger-banner banner"
	class:center={banner.titleAlign === 'center'}
	style="--banner-h:{banner.heightDesktop}px;--banner-h-m:{banner.heightMobile}px"
>
	<div class="frame" aria-hidden="true">
		{#if banner.source === 'upload' && imageUrl}
			<img class="ledger-banner-image" src={imageUrl} alt="" style={imgStyle} />
		{:else}
			<span class="art-wrap" style="transform:scale({banner.zoom});transform-origin:{pos}">
				<Art art={cover} class="ledger-banner-image" />
			</span>
		{/if}
		<span class="overlay" style="background:{banner.overlayColor};opacity:{banner.overlayOpacity / 100}"></span>
	</div>
	<div class="text">
		<h1 id="campaign-title" class="ledger-banner-title">{name}</h1>
		{#if tagline}<p class="ledger-banner-tagline">{tagline}</p>{/if}
	</div>
</header>

<style>
	.banner {
		position: relative;
		height: var(--banner-h);
		border-radius: var(--radius);
		overflow: hidden;
		display: flex;
		align-items: flex-end;
		box-shadow: var(--shadow);
		background: #211e2e;
		isolation: isolate;
	}
	.frame,
	.frame > :global(*) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.frame img {
		object-fit: cover;
		display: block;
	}
	.art-wrap :global(.ledger-banner-image),
	.art-wrap :global(svg) {
		width: 100%;
		height: 100%;
	}
	.text {
		position: relative;
		z-index: 1;
		padding: clamp(1rem, 3vw, 2rem);
		color: #fff;
		max-width: 48rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.center {
		justify-content: center;
		text-align: center;
	}
	.center .text {
		margin: 0 auto;
	}
	h1 {
		color: #fff;
		font-size: calc(clamp(2rem, 4.5vw, 3.1rem) * var(--heading-scale, 1));
		text-shadow: 0 2px 18px rgb(0 0 0 / 0.45);
	}
	p {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.15rem;
		text-shadow: 0 1px 10px rgb(0 0 0 / 0.5);
	}
	@media (max-width: 860px) {
		.banner {
			height: var(--banner-h-m);
		}
		p {
			font-size: 1rem;
		}
	}
</style>
