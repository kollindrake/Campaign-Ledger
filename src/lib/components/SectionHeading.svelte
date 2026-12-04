<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		id,
		title,
		count,
		level = 2,
		actions
	}: { id: string; title: string; count?: number; level?: 2 | 3; actions?: Snippet } = $props();
</script>

<div class="section-heading">
	<svelte:element this={`h${level}`} {id} class="title ledger-section-title">
		{title}
		{#if count !== undefined}<span class="count">{count}</span>{/if}
	</svelte:element>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	.section-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-bottom: 0.55rem;
		margin-bottom: 0.25rem;
		border-bottom: 2px solid var(--accent-rule);
	}
	.title {
		font-size: calc(1.25rem * var(--heading-scale, 1));
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.count {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-3);
	}
	.actions {
		display: flex;
		gap: 0.25rem;
	}
</style>
