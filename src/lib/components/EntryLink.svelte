<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { linkBase } from '#lib/site-links';
	import { page } from '$app/state';
	import type { EntryRef } from '#lib/types';
	import Art from './Art.svelte';

	// The one way to link to an entry: consistent href, optional thumbnail, and a
	// GM-only marker so the GM always knows what players can't see.
	let {
		ref,
		label,
		thumb = false,
		thumbSize = 'sm',
		class: cls = '',
		showGm = true
	}: { ref: EntryRef; label?: string; thumb?: boolean; thumbSize?: 'sm' | 'md'; class?: string; showGm?: boolean } = $props();

	// Inside a campaign the campaign app's entry page; on the public site its public page; on the world pages the page's world address.
	const base = $derived(linkBase(page));
	const href = $derived(
		base !== null ? `${base}/e/${entryKey(ref)}` : page.params.world ? `/worlds/${page.params.world}/pages/${ref.slug ?? ref.id}` : `#${ref.id}`
	);
</script>

<span class="entry-link {cls}" class:with-thumb={thumb}><a {href} class="el-a">{#if thumb}<Art art={ref.image} picture={ref.picture} crop="face" class="thumb thumb-{thumbSize}" fallback={ref.name} />{/if}<span class="name">{label ?? ref.name}</span></a>{#if showGm && ref.visibility === 'gm'}<span class="chip gm" title="Only the GM can see this entry">GM only</span>{/if}</span>

<style>
	.entry-link.with-thumb {
		display: inline-flex;
		align-items: center;
		min-width: 0;
		max-width: 100%;
	}
	.with-thumb .el-a {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
	}
	.entry-link :global(.thumb) {
		flex: none;
		border-radius: 50%;
		box-shadow: 0 0 0 var(--border-w, 1px) var(--rule);
	}
	.entry-link :global(.thumb-sm) {
		width: 2rem;
		height: 2rem;
	}
	.entry-link :global(.thumb-md) {
		width: 2.5rem;
		height: 2.5rem;
	}
	.name {
		min-width: 0;
	}
	.with-thumb .name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chip {
		margin-left: 0.4rem;
		vertical-align: middle;
	}
</style>
