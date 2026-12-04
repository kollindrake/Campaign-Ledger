<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import { KINDS } from '#lib/nav';
	import type { EntryRef } from '#lib/types';

	let {
		id,
		title,
		rows,
		featureName
	}: {
		id: string;
		title: string;
		rows: { ref: EntryRef; editor: string; editorAvatar?: { id: string; name: string; src: string }; ago: string; updatedAt: string; relatesToFeature: boolean }[];
		featureName?: string;
	} = $props();
</script>

<section class="activity panel ledger-card" aria-labelledby="{id}-h">
	<SectionHeading id="{id}-h" {title} />
	{#if rows.length}
		<ol class="rows">
			{#each rows as r (r.ref.id)}
				<li>
					<EntryLink ref={r.ref} thumb thumbSize="md" class="title" />
					<span class="meta">
						{KINDS[r.ref.kind].singular} · edited by {#if r.editorAvatar}<UserAvatar user={r.editorAvatar} size={18} decorative />{/if} <span class="editor">{r.editor}</span>
						{#if r.relatesToFeature}
							<span class="chip accent">Linked to {featureName ?? 'the feature'}</span>
						{/if}
					</span>
					<time datetime={r.updatedAt}>{r.ago}</time>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="empty">Nothing edited yet.</p>
	{/if}
</section>

<style>
	.activity {
		padding: 1.1rem 1.1rem 0.6rem;
		align-self: start;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: 'title time' 'meta meta';
		column-gap: 0.75rem;
		padding: var(--row-pad, 0.55rem) 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	li:last-child {
		border-bottom: 0;
	}
	li :global(.title) {
		grid-area: title;
		font-weight: 700;
	}
	.meta {
		grid-area: meta;
		padding-left: 3.1rem;
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin-top: -0.55rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.4rem;
		align-items: center;
	}
	.editor {
		color: var(--ink-2);
		font-weight: 700;
	}
	time {
		grid-area: time;
		font-size: 0.8125rem;
		color: var(--ink-3);
		white-space: nowrap;
		align-self: center;
	}
</style>
