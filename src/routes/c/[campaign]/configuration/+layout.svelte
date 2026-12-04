<script lang="ts">
	import ConfigWorkspace from '#lib/components/config/ConfigWorkspace.svelte';
	let { data, children } = $props();
</script>

<ConfigWorkspace nav={data.configNav}>
	{@render children()}
</ConfigWorkspace>
