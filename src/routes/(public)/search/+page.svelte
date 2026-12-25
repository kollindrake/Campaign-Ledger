<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import PublicList from '#lib/components/PublicList.svelte';
	let { data } = $props();
</script>

<svelte:head><title>Search · {data.site.name}</title></svelte:head>

<div class="page">
	<h1>Search</h1>
	<form class="ledger-form" method="GET" role="search">
		<label for="q" class="visually-hidden">Search {data.site.name}</label>
		<input id="q" name="q" type="search" value={data.q} placeholder="A name or a word" autocomplete="off" maxlength="100" />
		<button class="btn primary"><Icon name="search" size="md" /> Search</button>
	</form>
	{#if data.q}
		<p role="status">{data.hits.length} result{data.hits.length === 1 ? '' : 's'} for “{data.q}”.</p>
		{#if data.hits.length}<PublicList rows={data.hits} label="Search results" />{:else}<p class="empty">Nothing published here matches. Try a shorter word.</p>{/if}
	{/if}
</div>

<style>
	.page {
		max-width: 56rem;
		display: grid;
		gap: 1.25rem;
	}
	form {
		display: flex;
		flex-direction: row;
		gap: 0.6rem;
	}
	input {
		flex: 1;
		min-width: 0;
	}
</style>
