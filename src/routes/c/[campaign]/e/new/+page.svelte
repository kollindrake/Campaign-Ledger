<script lang="ts">
	import EntryEditor from '#lib/components/EntryEditor.svelte';
	import { KINDS } from '#lib/nav';

	let { data, form } = $props();
	const current = $derived(form?.values ?? data.initial);
	const kindInfo = $derived(KINDS[current.kind]);
</script>

<svelte:head><title>New {kindInfo.singular.toLowerCase()} · {data.campaign.name}</title></svelte:head>

<EntryEditor
	mode="create"
	campaignSlug={data.campaign.slug}
	campaignName={data.campaign.name}
	action="?/create"
	cancelHref={data.cancelHref}
	initial={current}
	errorMessage={form?.message ?? ''}
/>
