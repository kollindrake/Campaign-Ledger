<script lang="ts">
	import type { Snippet } from 'svelte';
	import { overlayCss, type LoginSurface, type SceneSettings } from '#lib/login-look';
	import SiteBranding from '../SiteBranding.svelte';

	// A full-page scene: background artwork cropped around the focal point, the
	// overlay, and one card placed left, centre or right (always centred on
	// phones). The sign-in page and the campaign 404 page both draw it, and so do
	// their builders' previews, so a preview is exactly the live page. The
	// Campaign Ledger signature at the foot keeps its space in a preview but is
	// not drawn (the builder page around the preview already carries it).
	let {
		settings,
		imageUrl,
		surface = 'solid',
		labelledby,
		preview = false,
		class: cls = '',
		children
	}: { settings: SceneSettings; imageUrl: string | null; surface?: LoginSurface; labelledby: string; preview?: boolean; class?: string; children: Snippet } = $props();

	// an image that fails to load falls back to the theme background
	let failed = $state<string | null>(null);
	const showImage = $derived(!!imageUrl && failed !== imageUrl);
	const overlay = $derived(showImage ? overlayCss(settings) : 'none');
	const position = $derived(`${settings.focusX}% ${settings.focusY}%`);
</script>

<div class="page-scene {cls} align-{settings.cardAlign} surface-{surface}" class:has-image={showImage} data-preview={preview ? '' : undefined}>
	{#if showImage}
		<div class="backdrop" aria-hidden="true">
			<img class="art" src={imageUrl} alt="" style="object-position:{position}" fetchpriority="high" decoding="async" onerror={() => (failed = imageUrl)} />
			{#if overlay !== 'none'}<span class="overlay" style="background:{overlay}"></span>{/if}
		</div>
	{/if}
	<div class="stage">
		<section class="door" aria-labelledby={labelledby}>
			{@render children()}
		</section>
	</div>
	<SiteBranding onImage={showImage} class={preview ? 'placeholder' : ''} />
</div>

<style>
	.page-scene {
		position: relative;
		isolation: isolate;
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		padding: clamp(1rem, 6vh, 4rem) clamp(1rem, 6vw, 6rem);
		/* theme default: the quiet Ledger background */
		background:
			radial-gradient(60rem 30rem at 50% -10%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 70%),
			var(--paper);
	}
	/* the signature's own padding takes the place of the bottom padding */
	.page-scene {
		padding-bottom: 0;
	}
	.page-scene > :global(.site-branding.placeholder) {
		visibility: hidden;
	}
	.stage {
		flex: 1 0 auto;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.align-left .stage {
		justify-content: flex-start;
	}
	.align-right .stage {
		justify-content: flex-end;
	}
	.backdrop,
	.backdrop > * {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.backdrop {
		z-index: -1;
		overflow: hidden;
	}
	.art {
		display: block;
		object-fit: cover;
	}
	/* Phones: the card is always centred (and starts near the top). */
	@media (max-width: 720px) {
		.page-scene {
			padding-inline: 1rem;
		}
		.page-scene .stage {
			justify-content: center;
		}
	}
	@media (max-width: 480px) {
		.stage {
			align-items: flex-start;
		}
	}
	.door {
		width: 100%;
		max-width: 26rem;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		padding: clamp(1.5rem, 5vw, 2.25rem);
		background: var(--surface);
		color: var(--ink);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.surface-paper .door {
		background: var(--paper);
		border-color: var(--rule-strong);
	}
	.surface-translucent .door {
		background: color-mix(in srgb, var(--surface) 80%, transparent);
		-webkit-backdrop-filter: blur(14px) saturate(1.2);
		backdrop-filter: blur(14px) saturate(1.2);
	}
	.has-image .door {
		box-shadow: 0 18px 50px rgb(0 0 0 / 0.35);
	}
</style>
