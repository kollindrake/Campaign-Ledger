<script lang="ts">
	import type { Paragraph } from '#lib/types';
	import EntryLink from './EntryLink.svelte';

	let { body }: { body: Paragraph[] } = $props();
</script>

{#each body as para}
	<p>
		{#each para as seg}
			{#if seg.t === 'text'}
				{#if seg.bold}<strong>{seg.text}</strong>{:else if seg.italic}<em>{seg.text}</em>{:else}{seg.text}{/if}
			{:else if seg.t === 'link'}
				<EntryLink ref={seg.ref} label={seg.label} showGm={false} />
			{:else}
				<span class="hidden-ref" title="This entry is hidden from you">{seg.label ?? 'Unknown'}</span>
			{/if}
		{/each}
	</p>
{/each}

<style>
	.hidden-ref {
		font-style: italic;
		color: var(--ink-3);
	}
</style>
