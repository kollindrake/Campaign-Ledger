<script lang="ts">
	import type { Snippet } from 'svelte';
	import { overlayCss, type LoginLook } from '#lib/login-look';

	// The sign-in page's layout: background artwork (cropped around the focal
	// point), the overlay, and the card with the campaign branding and the
	// "Sign in" heading. /login and the Login Page Builder's previews both draw
	// it, so what the Game Master sees is what visitors get. `children` is the
	// form: the real one on /login, an inert copy in the previews.
	let { look, children, preview = false }: { look: LoginLook; children: Snippet; preview?: boolean } = $props();

	const a = $derived(look.appearance);
	// an image that fails to load falls back to the theme background
	let failed = $state<string | null>(null);
	const showImage = $derived(!!look.imageUrl && failed !== look.imageUrl);
	const overlay = $derived(showImage ? overlayCss(a) : 'none');
	const position = $derived(`${a.focusX}% ${a.focusY}%`);
	const branded = $derived(a.showName || a.showLogo);
</script>

<div class="login-scene align-{a.cardAlign} surface-{a.surface}" class:has-image={showImage} data-preview={preview ? '' : undefined}>
	{#if showImage}
		<div class="backdrop" aria-hidden="true">
			<img class="art" src={look.imageUrl} alt="" style="object-position:{position}" fetchpriority="high" decoding="async" onerror={() => (failed = look.imageUrl)} />
			{#if overlay !== 'none'}<span class="overlay" style="background:{overlay}"></span>{/if}
		</div>
	{/if}
	<section class="door" aria-labelledby="signin-h">
		{#if branded}
			<header class="door-head">
				{#if a.showLogo}
					<img class="mark" class:logo={!!look.logoUrl} src={look.logoUrl ?? '/apple-touch-icon.png'} alt="" width="44" height="44" />
				{/if}
				{#if a.showName}
					<div class="names">
						<p class="product">Campaign Ledger</p>
						<p class="campaign">{look.name}</p>
					</div>
				{/if}
			</header>
		{/if}
		<h1 id="signin-h">Sign in</h1>
		{@render children()}
	</section>
</div>

<style>
	.login-scene {
		position: relative;
		isolation: isolate;
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: clamp(1rem, 6vh, 4rem) clamp(1rem, 6vw, 6rem);
		/* theme default: the quiet Ledger background */
		background:
			radial-gradient(60rem 30rem at 50% -10%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 70%),
			var(--paper);
	}
	.align-left {
		justify-content: flex-start;
	}
	.align-right {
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
	/* Phones: the card is always centred (and starts near the top, as before). */
	@media (max-width: 720px) {
		.login-scene {
			justify-content: center;
			padding-inline: 1rem;
		}
	}
	@media (max-width: 480px) {
		.login-scene {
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
	.door-head {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding-bottom: 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	.mark {
		flex: none;
		border-radius: var(--radius-sm);
		border: 1px solid var(--rule);
	}
	.mark.logo {
		width: auto;
		max-width: 8rem;
		object-fit: contain;
		border: 0;
		border-radius: 0;
	}
	.names {
		min-width: 0;
	}
	.product {
		margin: 0;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.campaign {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.15rem;
		line-height: 1.25;
		color: var(--accent);
		overflow-wrap: anywhere;
	}
	h1 {
		margin: 0;
	}
	/* the form (real or preview) */
	.door :global(.signin) {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.door :global(.field input),
	.door :global(.field .pw input) {
		min-height: 2.75rem;
	}
	/* a focus ring that reads on the cream and the dark panels alike */
	.door :global(input:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.door :global(.error) {
		margin: 0;
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius-sm);
		border: 1px solid color-mix(in srgb, var(--hidden) 35%, var(--rule));
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	.door :global(.submit) {
		width: 100%;
		min-height: 2.875rem;
		margin-top: 0.25rem;
		font-size: 1rem;
	}
	.door :global(.submit:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.door :global(.submit:disabled) {
		opacity: 0.75;
		cursor: progress;
	}
	.door :global(.setup) {
		margin: 0;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
		text-align: center;
		font-size: 0.9375rem;
	}
	.door :global(.setup a) {
		color: var(--accent);
		font-weight: 700;
	}
</style>
