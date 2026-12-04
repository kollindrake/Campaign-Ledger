<script lang="ts">
	import FoundryPanel from '#lib/components/config/FoundryPanel.svelte';
	let { data, form } = $props();
</script>

<FoundryPanel {data} {form} part="foundry" slug={data.campaign.slug} />
