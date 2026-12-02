<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>{data.name}</title></svelte:head>
<main style="max-width: 36rem; margin: 15vh auto; padding: 0 1rem">
	<h1>{data.name}</h1>
	<p style="margin-top: 1rem">You are not a member of this campaign. Ask its game master for an invitation.</p>
</main>
