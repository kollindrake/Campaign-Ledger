<script lang="ts">
	import type { Snippet } from 'svelte';
	import PageScene from '#lib/components/scene/PageScene.svelte';
	import type { LoginLook } from '#lib/login-look';
	import { APP_NAME } from '#lib/branding';

	// The sign-in page: the shared page scene (background artwork cropped
	// around the focal point, the overlay, the card) with the campaign branding
	// and the "Sign in" heading. /login and the Login Page Builder's previews both draw
	// it, so what the Game Master sees is what visitors get. `children` is the
	// form: the real one on /login, an inert copy in the previews.
	let { look, children, preview = false }: { look: LoginLook; children: Snippet; preview?: boolean } = $props();

	const a = $derived(look.appearance);
	const branded = $derived(a.showName || a.showLogo);
</script>

<PageScene class="login-scene" settings={a} imageUrl={look.imageUrl} surface={a.surface} labelledby="signin-h" {preview}>
	{#if branded}
		<header class="door-head">
			{#if a.showLogo}
				<img class="mark" class:logo={!!look.logoUrl} src={look.logoUrl ?? '/apple-touch-icon.png'} alt="" width="44" height="44" />
			{/if}
			{#if a.showName}
				<div class="names">
					<p class="product">{APP_NAME}</p>
					<p class="campaign">{look.name}</p>
				</div>
			{/if}
		</header>
	{/if}
	<h1 id="signin-h">Sign in</h1>
	{@render children()}
</PageScene>

<style>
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
	:global(.login-scene) :global(.signin) {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	:global(.login-scene) :global(.field input),
	:global(.login-scene) :global(.field .pw input) {
		min-height: 2.75rem;
	}
	/* a focus ring that reads on the cream and the dark panels alike */
	:global(.login-scene) :global(input:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	:global(.login-scene) :global(.error) {
		margin: 0;
		padding: 0.6rem 0.75rem;
		border-radius: var(--radius-sm);
		border: 1px solid color-mix(in srgb, var(--hidden) 35%, var(--rule));
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	:global(.login-scene) :global(.submit) {
		width: 100%;
		min-height: 2.875rem;
		margin-top: 0.25rem;
		font-size: 1rem;
	}
	:global(.login-scene) :global(.submit:focus-visible) {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	:global(.login-scene) :global(.submit:disabled) {
		opacity: 0.75;
		cursor: progress;
	}
	:global(.login-scene) :global(.setup) {
		margin: 0;
		padding-top: 1rem;
		border-top: 1px solid var(--rule);
		text-align: center;
		font-size: 0.9375rem;
	}
	:global(.login-scene) :global(.setup a) {
		color: var(--accent);
		font-weight: 700;
	}
</style>
