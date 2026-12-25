<script lang="ts">
	import PublicList from '#lib/components/PublicList.svelte';
	import { KINDS } from '#lib/nav';
	let { data } = $props();
	const info = $derived(KINDS[data.kind]);
</script>

<svelte:head><title>{info.label} · {data.site.name}</title></svelte:head>

<div class="page">
	<h1>{info.label} <span class="chip">{data.rows.length}</span></h1>
	<PublicList rows={data.rows} label={info.label} />
</div>

<style>
	.page {
		max-width: 56rem;
		display: grid;
		gap: 1.25rem;
	}
	h1 {
		font-size: calc(clamp(1.9rem, 3.6vw, 2.6rem) * var(--heading-scale, 1));
	}
	.chip {
		vertical-align: middle;
	}
</style>
