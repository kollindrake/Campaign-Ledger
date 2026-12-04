<script lang="ts">
	import MapForm from '#lib/components/maps/MapForm.svelte';

	let { data, form } = $props();
</script>

<svelte:head><title>New map · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker"><a href="/c/{data.campaign.slug}/maps">Maps</a></p>
	<h1>New map</h1>
	<p class="lede">Upload a map image. You can place markers on it as soon as it is saved.</p>
	<MapForm values={data.values} folders={data.folders} kinds={data.kinds} action="" submitLabel="Create map" requireImage error={form?.error ?? null} />
</div>

<style>
	.lede {
		color: var(--ink-2);
		margin: 0.25rem 0 1.25rem;
	}
</style>
