<script lang="ts">
	import { page } from '$app/state';
	import MapViewer from '#lib/components/maps/MapViewer.svelte';

	let { data } = $props();
</script>

<svelte:head><title>{data.map.name} · Maps · {data.campaign.name}</title></svelte:head>

{#key data.map.id}
	<MapViewer
		map={data.map}
		markers={data.markers}
		categories={data.categories}
		canManage={data.canManage}
		entries={data.entries}
		base="/c/{data.campaign.slug}"
		focus={page.url.searchParams.get('marker')}
	/>
{/key}
