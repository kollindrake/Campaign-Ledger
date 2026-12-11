<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import MapWorkspace from '#lib/components/hexmap/MapWorkspace.svelte';
	import NewMapDialog from '#lib/components/hexmap/NewMapDialog.svelte';
	import '#lib/components/hexmap/map-ui.css';
	import { mapPinUrl } from '#lib/hexmap/url';

	let { data } = $props();
	const slug = $derived(data.campaign.slug);
	let newMap = $state<NewMapDialog>();
	let pendingPinUrl: URL | null = null;

	function syncPinUrl(pinId: string | null) {
		if (!data.map) return;
		const currentUrl = page.shallow?.url ?? page.url;
		const base = pendingPinUrl && pendingPinUrl.searchParams.get('map') === data.map.id ? pendingPinUrl : currentUrl;
		const next = mapPinUrl(base, data.map.id, pinId);
		if (!next) return;
		pendingPinUrl = next;
		void goto(next, { replace: true, shallow: true, state: page.state }).finally(() => {
			if (pendingPinUrl === next) pendingPinUrl = null;
		});
	}
</script>

<svelte:head>
	<title>{data.map ? `${data.map.name} · ` : ''}Maps · {data.campaign.name}</title>
</svelte:head>

{#if data.map}
	{#key data.map.id}
		<MapWorkspace
			{slug}
			map={data.map}
			maps={data.maps}
			tiles={data.tiles}
			groups={data.groups}
			entries={data.entries}
			canEdit={data.role === 'gm'}
			focusPin={data.focusPin}
			pinEntry={data.pinEntry}
			onPinChange={syncPinUrl}
		/>
	{/key}
{:else}
	<div class="no-maps">
		<Icon name="map" size={40} />
		<h1>Maps</h1>
		{#if data.role === 'gm'}
			<p>This campaign has no maps yet. Start one and paint your world hex by hex.</p>
			<button class="btn primary" onclick={() => newMap?.open()}><Icon name="plus" size={16} /> New map</button>
			<NewMapDialog bind:this={newMap} {slug} tiles={data.tiles} onCreated={(id) => goto(`?map=${id}`, { invalidateAll: true })} />
		{:else}
			<p>The GM hasn’t shared any maps yet.</p>
		{/if}
	</div>
{/if}

<style>
	.no-maps {
		display: grid;
		place-items: center;
		align-content: center;
		gap: 0.5rem;
		height: 100%;
		padding: 2rem;
		text-align: center;
		color: var(--ink-2);
	}
	.no-maps h1 {
		margin: 0;
		font: 600 1.8rem var(--font-display);
		color: var(--ink);
	}
</style>
