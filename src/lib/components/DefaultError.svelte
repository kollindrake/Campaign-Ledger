<script lang="ts">
	// The app's own error page (unknown addresses outside a campaign, unknown
	// campaigns, and errors other than 404).
	import SiteBranding from './SiteBranding.svelte';
	import { APP_NAME } from '#lib/branding';
	let { status, message }: { status: number; message: string | undefined } = $props();
</script>

<svelte:head><title>{status} · {APP_NAME}</title></svelte:head>
<div class="err-page">
<main class="err">
	<p class="kicker">Error {status}</p>
	<h1>{status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
	<p>{status === 404 ? 'This page doesn’t exist, or you don’t have access to it.' : message}</p>
	<p><a href="/">Back to your campaigns</a></p>
</main>
<SiteBranding />
</div>

<style>
	/* a column as tall as the window, so the signature sits at its foot */
	.err-page {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	.err {
		flex: 1 0 auto;
		width: 100%;
		max-width: 36rem;
		margin: 15vh auto 2.5rem;
		padding: 0 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
