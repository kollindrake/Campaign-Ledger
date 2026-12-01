<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Campaign Ledger</title></svelte:head>
<main class="err">
	<p class="kicker">Error {page.status}</p>
	<h1>{page.status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
	<p>{page.status === 404 ? 'This page doesn’t exist, or you don’t have access to it.' : page.error?.message}</p>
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
