<script lang="ts">
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { ResolvedLink } from '#lib/home/view';
	import type { SceneArt, ThemeBanner } from '#lib/types';

	// The homepage hero. Artwork, crop, height, overlay, gradient and frame come
	// from the campaign theme (Appearance → Theme → Branding); the words and
	// buttons come from the block.
	let {
		banner,
		cover,
		slug,
		name,
		subtitle,
		author,
		date,
		intro,
		buttons,
		showLogo,
		titleSize,
		bleed
	}: {
		banner: ThemeBanner;
		cover: SceneArt;
		slug: string;
		name: string;
		subtitle: string;
		author: string;
		date: string | null;
		intro: string;
		buttons: ResolvedLink[];
		showLogo: boolean;
		titleSize: string;
		bleed: boolean;
	} = $props();

	const pos = $derived(`${banner.focusX}% ${banner.focusY}%`);
	const imageUrl = $derived(banner.source === 'upload' && banner.image ? `/c/${slug}/theme-assets/${banner.image}` : null);
	const logoUrl = $derived(showLogo && banner.logo ? `/c/${slug}/theme-assets/${banner.logo}` : null);
	const gradColor = $derived(banner.gradientColor ?? 'var(--paper)');
	const gradient = $derived.by(() => {
		const a = `color-mix(in srgb, ${gradColor} ${banner.gradientStrength}%, transparent)`;
		switch (banner.gradient) {
			case 'bottom':
				return `linear-gradient(to top, ${a}, transparent 65%)`;
			case 'top':
				return `linear-gradient(to bottom, ${a}, transparent 60%)`;
			case 'both':
				return `linear-gradient(to bottom, ${a}, transparent 35%, transparent 55%, ${a})`;
			case 'radial':
				return `radial-gradient(ellipse at center, transparent 35%, ${a})`;
			default:
				return 'none';
		}
	});
</script>

<header
	class="ledger-home-banner ledger-banner hero align-{banner.titleAlign} size-{titleSize} border-{banner.border}"
	class:bleed
	style="--banner-h:{Math.max(banner.heightDesktop, 260)}px;--banner-h-m:{Math.max(banner.heightMobile, 220)}px"
>
	<div class="frame" aria-hidden="true">
		{#if imageUrl}
			<img
				class="ledger-banner-image"
				src={imageUrl}
				alt=""
				fetchpriority="high"
				decoding="async"
				style="object-position:{pos};transform:scale({banner.zoom});transform-origin:{pos}"
			/>
		{:else}
			<span class="art-wrap" style="transform:scale({banner.zoom});transform-origin:{pos}"><Art art={cover} class="ledger-banner-image" /></span>
		{/if}
		<span class="overlay" style="background:{banner.overlayColor};opacity:{banner.overlayOpacity / 100}"></span>
		<span class="gradient" style="background:{gradient}"></span>
	</div>
	<div class="text">
		{#if logoUrl}<img class="logo" src={logoUrl} alt="" />{/if}
		{#if date}<p class="date"><Icon name="calendar-days" size="sm" /> {date}</p>{/if}
		<h1 id="campaign-title" class="ledger-banner-title">{name}</h1>
		{#if subtitle}<p class="ledger-banner-tagline subtitle">{subtitle}</p>{/if}
		{#if author}<p class="author">{author}</p>{/if}
		{#if intro}<p class="intro">{intro}</p>{/if}
		{#if buttons.length}
			<div class="buttons">
				{#each buttons as b (b.href + b.label)}
					<a class="btn {b.style === 'primary' ? 'primary' : 'on-image'}" href={b.href} rel={b.external ? 'noopener noreferrer' : undefined} target={b.external ? '_blank' : undefined}>
						<Icon name={b.icon} size="md" />{b.label}{#if b.external}<span class="visually-hidden"> (opens in a new tab)</span>{/if}
					</a>
				{/each}
			</div>
		{/if}
	</div>
</header>

<style>
	.hero {
		position: relative;
		min-height: var(--banner-h);
		display: flex;
		align-items: flex-end;
		overflow: hidden;
		isolation: isolate;
		border-radius: var(--radius);
		background: #1b1822;
		box-shadow: var(--shadow);
	}
	.hero.bleed {
		border-radius: 0;
		box-shadow: none;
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
	.art-wrap :global(svg),
	.art-wrap :global(.ledger-banner-image) {
		width: 100%;
		height: 100%;
	}
	.art-wrap :global(svg) {
		object-fit: cover;
	}
	.text {
		position: relative;
		z-index: 1;
		width: 100%;
		max-width: var(--content-w, 72rem);
		margin: 0 auto;
		padding: clamp(1.25rem, 4vw, 3rem);
		color: #fff;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		align-items: flex-start;
	}
	.align-center {
		align-items: center;
	}
	.align-center .text {
		align-items: center;
		text-align: center;
	}
	.align-end .text {
		align-items: flex-end;
		text-align: right;
	}
	h1 {
		color: #fff;
		font-size: calc(clamp(2.2rem, 5vw, 3.6rem) * var(--heading-scale, 1));
		text-shadow: 0 2px 22px rgb(0 0 0 / 0.5);
		max-width: 22ch;
	}
	.size-medium h1 {
		font-size: calc(clamp(1.8rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
	}
	.size-huge h1 {
		font-size: calc(clamp(2.6rem, 7vw, 5rem) * var(--heading-scale, 1));
	}
	.subtitle {
		font-family: var(--font-display);
		font-style: italic;
		font-size: clamp(1.05rem, 1.8vw, 1.35rem);
		text-shadow: 0 1px 12px rgb(0 0 0 / 0.55);
		max-width: 44rem;
	}
	.author,
	.date {
		font-size: 0.875rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		opacity: 0.92;
		text-shadow: 0 1px 8px rgb(0 0 0 / 0.6);
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.date {
		text-transform: uppercase;
		font-size: 0.75rem;
		letter-spacing: 0.1em;
	}
	.intro {
		max-width: 40rem;
		font-family: var(--font-lore);
		font-size: 1.02rem;
		text-shadow: 0 1px 10px rgb(0 0 0 / 0.6);
	}
	.logo {
		max-height: 5.5rem;
		max-width: 12rem;
		object-fit: contain;
		filter: drop-shadow(0 2px 10px rgb(0 0 0 / 0.5));
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}
	.on-image {
		background: rgb(255 255 255 / 0.12);
		border-color: rgb(255 255 255 / 0.55);
		color: #fff;
		backdrop-filter: blur(4px);
	}
	.on-image:hover {
		background: rgb(255 255 255 / 0.22);
	}
	.btn:focus-visible {
		outline-color: #fff;
	}
	/* decorative frames */
	.border-line {
		border: 2px solid var(--primary, var(--accent));
	}
	.border-double::after,
	.border-frame::after {
		content: '';
		position: absolute;
		inset: 10px;
		z-index: 1;
		pointer-events: none;
		border-radius: calc(var(--radius) * 0.6);
	}
	.border-double::after {
		border: 3px double color-mix(in srgb, var(--primary, #fff) 70%, #fff);
	}
	.border-frame::after {
		border: 1px solid rgb(255 255 255 / 0.6);
		box-shadow:
			inset 0 0 0 4px rgb(0 0 0 / 0.15),
			inset 0 0 0 5px color-mix(in srgb, var(--primary, var(--accent)) 80%, #fff);
	}
	@media (max-width: 860px) {
		.hero {
			min-height: var(--banner-h-m);
		}
		.intro {
			font-size: 0.95rem;
		}
	}
</style>
