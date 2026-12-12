<script lang="ts">
	import SiteBranding from '#lib/components/SiteBranding.svelte';
	let { data } = $props();
</script>

<svelte:head><title>{data.name}</title></svelte:head>
<div class="front">
	<main>
		<h1>{data.name}</h1>
		<p style="margin-top: 1rem">You are not a member of this campaign. Ask its game master for an invitation.</p>
	</main>
	<SiteBranding />
</div>

<style>
	/* a column as tall as the window, so the signature sits at its foot */
	.front {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	main {
		flex: 1 0 auto;
		width: 100%;
		max-width: 36rem;
		margin: 15vh auto 2.5rem;
		padding: 0 1rem;
	}
</style>
