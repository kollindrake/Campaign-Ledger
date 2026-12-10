<script lang="ts">
	// The app's own error page (unknown addresses outside a campaign, unknown
	// campaigns, and errors other than 404).
	let { status, message }: { status: number; message: string | undefined } = $props();
</script>

<svelte:head><title>{status} · Campaign Ledger</title></svelte:head>
<main class="err">
	<p class="kicker">Error {status}</p>
	<h1>{status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
	<p>{status === 404 ? 'This page doesn’t exist, or you don’t have access to it.' : message}</p>
	<p><a href="/">Back to your campaigns</a></p>
</main>

<style>
	.err {
		max-width: 36rem;
		margin: 15vh auto;
		padding: 0 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
</style>
