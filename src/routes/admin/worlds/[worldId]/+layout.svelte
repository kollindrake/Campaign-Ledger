<script lang="ts">
	import WorldShell from '#lib/components/world/WorldShell.svelte';
	let { data, children } = $props();
</script>

<WorldShell world={data.world} admin viewer={data.viewer} viewers={data.viewers}>
	{@render children()}
</WorldShell>
