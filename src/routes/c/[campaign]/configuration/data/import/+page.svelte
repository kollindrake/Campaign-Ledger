<script lang="ts">
	import ImportWizard from '#lib/components/import/ImportWizard.svelte';

	let { data } = $props();
</script>

<svelte:head><title>Import Data · Campaign Settings · {data.campaign.name}</title></svelte:head>

<ImportWizard slug={data.campaign.slug} destinations={data.destinations} directories={data.directories} presets={data.presets} limits={data.limits} reuse={data.reuse} />
