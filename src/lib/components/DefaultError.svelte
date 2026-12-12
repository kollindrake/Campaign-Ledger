<script lang="ts">
	// The app's own error page (unknown addresses outside a campaign, unknown
	// campaigns, and errors other than 404).
	import SiteBranding from './SiteBranding.svelte';
	import { APP_NAME } from '#lib/branding';
	let { status, message }: { status: number; message: string | undefined } = $props();
</script>

<svelte:head><title>{status} · {APP_NAME}</title></svelte:head>

<!-- a column as tall as the window: the card centred, the signature at its foot -->
<div class="err-page">
	<main class="err-shell">
		<div class="err panel">
			<p class="kicker">Error {status}</p>
			<h1>{status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
			<p class="lead">
				{#if status === 404}
					This page doesn’t exist, the link may be outdated, or you don’t have access to view it.
				{:else}
					{message ?? 'An unexpected error occurred while loading this page.'}
				{/if}
			</p>
			<div class="actions">
				<a class="btn primary" href="/">Back to your campaigns</a>
				<button type="button" class="btn" onclick={() => history.back()}>Go back</button>
			</div>
		</div>
	</main>
	<SiteBranding />
</div>

<style>
	.err-page {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	.err-shell {
		flex: 1 0 auto;
		display: grid;
		place-items: center;
		padding: clamp(1.25rem, 4vw, 2.5rem) 1rem;
	}
	.err {
		width: min(34rem, 100%);
		padding: clamp(1.5rem, 4vw, 2.25rem);
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	h1 {
		font-size: clamp(1.85rem, 4vw, 2.4rem);
	}
	.lead {
		color: var(--ink-2);
		line-height: 1.6;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.65rem;
		margin-top: 0.5rem;
	}
	@media (max-width: 440px) {
		.actions {
			flex-direction: column;
		}
		.actions .btn {
			justify-content: center;
			width: 100%;
		}
	}
</style>
