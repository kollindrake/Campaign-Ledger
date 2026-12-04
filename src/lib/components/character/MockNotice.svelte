<script lang="ts">
	import type { Snippet } from 'svelte';
	let { text, children }: { text: string; children?: Snippet } = $props();
</script>

<!-- Fixed styling, not themed: marks screens that show sample data. -->
<aside class="mock" aria-label="Sample data notice">
	<strong>Preview</strong>
	<span>{text}</span>
	{#if children}{@render children()}{/if}
</aside>

<style>
	.mock {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.6rem;
		align-items: baseline;
		padding: 0.5rem 0.8rem;
		border-radius: 8px;
		border: 1px dashed #8a6d1f;
		background: #fbf3d6;
		color: #3d3210;
		font: 400 0.8125rem/1.45 'Atkinson Hyperlegible', system-ui, sans-serif;
	}
	.mock strong {
		text-transform: uppercase;
		letter-spacing: 0.06em;
		font-size: 0.7rem;
	}
	.mock :global(a) {
		color: #5a3e00;
	}
</style>
