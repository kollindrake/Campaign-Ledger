<script lang="ts">
	import type { EntryRef } from '#lib/types';
	import EntryLink from './EntryLink.svelte';

	/** A list of published entries: a thumbnail, the name, and the summary. */
	let { rows, label }: { rows: { ref: EntryRef; summary: string; title?: string | null }[]; label: string } = $props();
</script>

<ul class="panel" aria-label={label}>
	{#each rows as r (r.ref.id)}
		<li>
			<EntryLink ref={r.ref} thumb thumbSize="md" />
			{#if r.title || r.summary}<p>{#if r.title}<strong>{r.title}.</strong> {/if}{r.summary}</p>{/if}
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		padding: 0.85rem clamp(0.9rem, 2vw, 1.25rem);
		border-bottom: 1px solid var(--rule);
	}
	li:last-child {
		border-bottom: 0;
	}
	li:hover {
		background: var(--accent-soft);
	}
	li :global(.name) {
		font-weight: 700;
	}
	p {
		margin: 0.25rem 0 0 3.1rem;
		color: var(--ink-2);
		overflow-wrap: anywhere;
	}
	@media (max-width: 520px) {
		p {
			margin-left: 0;
		}
	}
</style>
