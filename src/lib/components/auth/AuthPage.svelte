<script lang="ts">
	import type { Snippet } from 'svelte';
	import SiteBranding from '../SiteBranding.svelte';

	// Shell for the pages outside every campaign (sign in, Game Master setup,
	// invitations): plain Ledger styling, never a campaign theme. `front` is the
	// sign-in page: LoginScene draws the whole page (background, branded card),
	// so the shell leaves out the campaign name and the Campaign Ledger
	// signature (the scene draws its own) and only keeps the shared form styles.
	let { title, campaign, children, front = false }: { title: string; campaign: string; children: Snippet; front?: boolean } = $props();
</script>

<svelte:head><title>{title} · {campaign}</title></svelte:head>

<div class="auth-page" class:front>
<main class="auth-wrap" class:front>
	{#if !front}<p class="brand">{campaign}</p>{/if}
	{@render children()}
</main>
{#if !front}<SiteBranding />{/if}
</div>

<style>
	/* a column as tall as the window, so the signature sits at its foot */
	.auth-page:not(.front) {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	.auth-page:not(.front) > .auth-wrap {
		flex: 1 0 auto;
		width: 100%;
	}
	.auth-wrap {
		max-width: 28rem;
		margin: 0 auto;
		padding: clamp(2rem, 10vh, 6rem) 1rem 2.5rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		--accent: var(--accent-l);
	}
	.auth-wrap.front {
		display: block;
		max-width: none;
		padding: 0;
	}
	.brand {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.1rem;
		color: var(--accent-l);
	}
	@media (prefers-color-scheme: dark) {
		.auth-wrap {
			--accent: var(--accent-d);
			--on-accent: #10161a;
		}
		.brand {
			color: var(--accent-d);
		}
	}
	.auth-wrap :global(h1) {
		font-family: var(--font-display);
		font-size: clamp(1.7rem, 5vw, 2.1rem);
		line-height: 1.15;
	}
	.auth-wrap :global(.lead) {
		color: var(--ink-2);
	}
	.auth-wrap :global(.card) {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.2rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.auth-wrap :global(.field) {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.auth-wrap :global(label) {
		font-weight: 700;
	}
	.auth-wrap :global(input) {
		padding: 0.55rem 0.65rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
	}
	.auth-wrap :global(input[aria-invalid='true']) {
		border-color: var(--hidden);
		box-shadow: 0 0 0 1px var(--hidden);
	}
	.auth-wrap :global(input:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.auth-wrap :global(.hint) {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.auth-wrap :global(.error) {
		font-size: 0.875rem;
		color: var(--hidden);
		font-weight: 700;
	}
	.auth-wrap :global(.notice) {
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--surface);
		border: 1px solid var(--rule);
		border-left: 4px solid var(--tone-ally);
	}
	.auth-wrap :global(.notice.bad) {
		border-left-color: var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	.auth-wrap :global(.facts) {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.3rem 1rem;
		margin: 0;
	}
	.auth-wrap :global(.facts dt) {
		color: var(--ink-3);
	}
	.auth-wrap :global(.facts dd) {
		margin: 0;
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.auth-wrap :global(.btn.primary) {
		justify-content: center;
	}
	.auth-wrap :global(.alt) {
		font-size: 0.9375rem;
	}
	.auth-wrap :global(.alt a) {
		color: var(--accent);
		font-weight: 700;
	}
</style>
