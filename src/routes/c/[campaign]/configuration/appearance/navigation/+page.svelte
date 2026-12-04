<script lang="ts">
	import CampaignSettingsForm from '#lib/components/config/CampaignSettingsForm.svelte';
	let { data, form } = $props();
</script>

<CampaignSettingsForm {data} {form} part="navigation" />
