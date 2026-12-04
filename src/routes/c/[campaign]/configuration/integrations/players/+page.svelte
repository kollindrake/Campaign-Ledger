<script lang="ts">
	import FoundryPanel from '#lib/components/config/FoundryPanel.svelte';
	let { data, form } = $props();
</script>

<FoundryPanel {data} {form} part="players" slug={data.campaign.slug} />
