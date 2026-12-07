<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import TooltipHost from '#lib/components/TooltipHost.svelte';
	let { children } = $props();
	// Lets automated checks wait until the page is interactive.
	onMount(() => (document.documentElement.dataset.hydrated = 'true'));
</script>

{@render children()}
<TooltipHost />
