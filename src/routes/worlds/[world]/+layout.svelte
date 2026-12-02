<script lang="ts">
	import WorldShell from '#lib/components/world/WorldShell.svelte';
	let { data, children } = $props();
</script>

<WorldShell world={data.world} canAdmin={data.gm} viewer={data.viewer} viewers={data.viewers}>
	{@render children()}
</WorldShell>
