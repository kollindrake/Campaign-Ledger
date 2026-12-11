<script lang="ts">
	import EntryEditor from '#lib/components/EntryEditor.svelte';

	let { data, form } = $props();
	const current = $derived(form?.values ?? data.initial);
</script>

<svelte:head><title>Edit {data.initial.name} · {data.campaign.name}</title></svelte:head>

<EntryEditor
	mode="edit"
	campaignSlug={data.campaign.slug}
	campaignName={data.campaign.name}
	action="?/save"
	cancelHref={data.cancelHref}
	initial={current}
	errorMessage={form?.message ?? ''}
/>
