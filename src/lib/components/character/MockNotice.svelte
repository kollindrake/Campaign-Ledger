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
		border-radius: var(--radius-sm);
		border: 1px dashed var(--warn);
		background: color-mix(in srgb, var(--warn) 12%, var(--surface));
		color: var(--ink);
		font: 400 0.8125rem/1.45 'Atkinson Hyperlegible', system-ui, sans-serif;
	}
	.mock strong {
		text-transform: uppercase;
		letter-spacing: 0.06em;
		font-size: 0.7rem;
	}
	.mock :global(a) {
		color: inherit;
	}
</style>
