<script lang="ts">
	import EntryLink from '../EntryLink.svelte';
	import { RECURRENCE_LABEL, type Item } from './types';

	// One reminder or event chip. Inherited reminders (from a parent calendar)
	// are dashed and say where they come from.
	let { item, compact = false }: { item: Item; compact?: boolean } = $props();
	const title = $derived(
		[item.title, item.recurrence && item.recurrence !== 'none' ? RECURRENCE_LABEL[item.recurrence] : '', item.inheritedFrom ? `from ${item.inheritedFrom.name}` : '', item.gmOnly ? 'GM only' : ''].filter(Boolean).join(' · ')
	);
</script>

<span class="item {item.type}" class:inherited={!!item.inheritedFrom} class:compact style:--c={item.color ?? 'var(--accent)'} {title}>
	<span class="dot" aria-hidden="true"></span>
	{#if item.type === 'event' && item.ref && item.ref !== 'removed'}
		<EntryLink ref={item.ref} showGm={false} />
	{:else}
		<span class="t">{item.title}</span>
	{/if}
	{#if !compact}
		{#if item.inheritedFrom}<span class="from">from {item.inheritedFrom.name}</span>{/if}
		{#if item.gmOnly}<span class="chip gm">GM only</span>{/if}
	{:else}
		<span class="visually-hidden">{item.inheritedFrom ? `(from ${item.inheritedFrom.name})` : ''}{item.gmOnly ? ' (GM only)' : ''}</span>
	{/if}
</span>

<style>
	.item {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		max-width: 100%;
		min-width: 0;
		font-size: 0.85rem;
		font-weight: 700;
	}
	.compact {
		display: flex;
		font-size: 0.72rem;
		padding: 0.05rem 0.3rem;
		border-radius: 4px;
		background: color-mix(in srgb, var(--c) 14%, var(--surface));
		border-left: 3px solid var(--c);
	}
	.compact.inherited {
		border-left-style: dashed;
		background: transparent;
		outline: 1px dashed color-mix(in srgb, var(--c) 50%, var(--rule));
		outline-offset: -1px;
		font-style: italic;
	}
	.compact .dot {
		display: none;
	}
	.dot {
		flex: none;
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		background: var(--c);
	}
	.event .dot {
		border-radius: 2px;
		transform: rotate(45deg);
	}
	.inherited .dot {
		background: transparent;
		border: 2px dashed var(--c);
	}
	.t,
	.item :global(a) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.from {
		font-weight: 400;
		font-style: italic;
		color: var(--ink-3);
	}
</style>
