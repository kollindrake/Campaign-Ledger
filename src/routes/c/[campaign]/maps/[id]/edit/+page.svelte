<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import MapForm from '#lib/components/maps/MapForm.svelte';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);
	let confirm = $state('');
</script>

<svelte:head><title>{data.map.name} settings · {data.campaign.name}</title></svelte:head>

<div class="page map-settings">
	<p class="kicker"><a href="{base}/maps">Maps</a> / <a href="{base}/maps/{data.map.id}">{data.map.name}</a></p>
	<div class="head">
		<h1>Map settings</h1>
		<a class="btn" href="{base}/maps/{data.map.id}"><Icon name="external-link" size="md" /> Open map</a>
	</div>
	{#if page.url.searchParams.get('duplicated')}<p class="notice" role="status">Map duplicated with all its markers. This is the copy.</p>{/if}
	{#if form?.done}<p class="notice" role="status">{form.done}</p>{/if}
	{#if data.map.archived}<p class="chip gm">Archived: hidden from players</p>{/if}

	<MapForm values={data.values} folders={data.folders} kinds={data.kinds} action="?/save" submitLabel="Save settings" error={form && 'error' in form ? (form.error as string) : null} />

	<section class="panel more" aria-labelledby="more-h">
		<h2 id="more-h">More actions</h2>
		<div class="buttons">
			{#if !data.map.isDefault && !data.map.archived}
				<form method="POST" action="?/makeDefault" use:enhance><button class="btn"><Icon name="star" size="md" /> Make default map</button></form>
			{/if}
			<form method="POST" action="?/duplicate"><button class="btn"><Icon name="file-text" size="md" /> Duplicate with markers</button></form>
			{#if data.map.archived}
				<form method="POST" action="?/restore" use:enhance><button class="btn"><Icon name="refresh-cw" size="md" /> Restore</button></form>
			{:else}
				<form method="POST" action="?/archive" use:enhance><button class="btn"><Icon name="backpack" size="md" /> Archive</button></form>
			{/if}
		</div>
		<form class="ledger-form delete" method="POST" action="?/delete">
			<label for="confirm-delete">Delete this map and its {data.markerCount} marker{data.markerCount === 1 ? '' : 's'} for good. Type <strong>{data.map.name}</strong> to confirm.</label>
			<div class="del-row">
				<input id="confirm-delete" name="confirm" bind:value={confirm} autocomplete="off" />
				<button class="btn danger" disabled={confirm !== data.map.name}><Icon name="trash-2" size="md" /> Delete map</button>
			</div>
			{#if form && 'deleteError' in form}<p class="form-error" role="alert">{form.deleteError}</p>{/if}
		</form>
	</section>
</div>

<style>
	.map-settings {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
	}
	.notice {
		margin: 0;
		color: var(--tone-ally);
		font-weight: 700;
	}
	.more {
		max-width: 52rem;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	.more h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.delete {
		border-top: 1px solid var(--rule);
		padding-top: 0.9rem;
	}
	.delete label {
		font-weight: 400 !important;
	}
	.del-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.del-row input {
		flex: 1 1 14rem;
		width: auto !important;
	}
</style>
