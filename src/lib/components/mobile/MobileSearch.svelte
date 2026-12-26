<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { entryKey } from '#lib/entry-url';
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { KINDS } from '#lib/nav';
	import { phone } from '#lib/mobile/viewport';
	import type { EntryRef } from '#lib/types';

	// Search on a phone: results as you type, in the page itself, so Back from
	// an entry returns to them. The address keeps the words, and each rulebook
	// can be searched for the same words from here.
	interface Hit {
		ref: EntryRef;
		summary: string;
		player: string | null;
	}
	let { base, q, hits, rulebooks, bookmarks }: { base: string; q: string; hits: Hit[]; rulebooks: { id: string; title: string }[]; bookmarks: EntryRef[] } = $props();

	const first = () => ({ q, hits });
	let text = $state(first().q);
	let shown = $state.raw<Hit[]>(first().hits);
	let searched = $state(first().q.trim());
	let failed = $state(false);
	let input = $state<HTMLInputElement>();
	let timer: ReturnType<typeof setTimeout>;
	let ask: AbortController | null = null;

	// the page was opened again for other words (or for none)
	$effect(() => {
		text = q;
		shown = hits;
		searched = q.trim();
	});
	onMount(() => {
		if (phone.current && !q) input?.focus();
		return () => {
			clearTimeout(timer);
			ask?.abort();
		};
	});

	function type() {
		clearTimeout(timer);
		timer = setTimeout(run, 160);
	}
	async function run() {
		clearTimeout(timer);
		ask?.abort();
		const words = text.trim();
		const url = new URL(page.url.href);
		if (words) url.searchParams.set('q', words);
		else url.searchParams.delete('q');
		replaceState(url, page.state);
		failed = false;
		if (!words) {
			shown = [];
			searched = '';
			return;
		}
		const mine = (ask = new AbortController());
		try {
			const r = await fetch(`${base}/search.json?q=${encodeURIComponent(words)}`, { signal: mine.signal });
			if (!r.ok) throw new Error();
			shown = (await r.json()).hits;
			searched = words;
		} catch {
			if (!mine.signal.aborted) failed = true;
		}
	}
</script>

{#snippet row(ref: EntryRef, note: string)}
	<li>
		<a href="{base}/e/{entryKey(ref)}">
			<Art art={ref.image} picture={ref.picture} crop="face" class="face" fallback={ref.name} />
			<span class="text">
				<strong>{ref.name}</strong>
				<small>{KINDS[ref.kind].singular}{note ? ` · ${note}` : ''}</small>
			</span>
			{#if ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
		</a>
	</li>
{/snippet}

<div class="search">
	<form role="search" action="{base}/search" onsubmit={(e) => (e.preventDefault(), run(), input?.blur())}>
		<Icon name="search" size="nav" />
		<input bind:this={input} name="q" type="search" bind:value={text} oninput={type} aria-label="Search this campaign" placeholder="Name, place, player or words" autocomplete="off" autocapitalize="off" enterkeyhint="search" />
	</form>

	<p class="visually-hidden" role="status">{searched ? `${shown.length} result${shown.length === 1 ? '' : 's'}` : ''}</p>
	{#if failed}<p class="none" role="alert">Search didn’t answer. Check your connection and try again.</p>{/if}

	{#if searched}
		{#if shown.length}
			<ul>{#each shown as h (h.ref.id)}{@render row(h.ref, h.player ? `Played by ${h.player}` : h.summary)}{/each}</ul>
		{:else if !failed}
			<p class="none">No entry matches “{searched}”.</p>
		{/if}
		{#if rulebooks.length}
			<h2>In the rulebooks</h2>
			<ul>
				{#each rulebooks as r (r.id)}
					<li><a href="{base}/rules/{r.id}?find={encodeURIComponent(searched)}"><span class="icon"><Icon name="library" size="nav" /></span><span class="text"><strong>{r.title}</strong><small>Find “{searched}” in this book</small></span></a></li>
				{/each}
			</ul>
		{/if}
	{:else if bookmarks.length}
		<h2>Bookmarks</h2>
		<ul>{#each bookmarks as b (b.id)}{@render row(b, '')}{/each}</ul>
	{/if}
</div>

<style>
	.search {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.search {
			display: block;
		}
		form {
			display: flex;
			align-items: center;
			gap: 0.6rem;
			margin-bottom: 0.75rem;
			padding: 0 0.9rem;
			border: 1px solid var(--rule-strong);
			border-radius: 12px;
			background: var(--field);
			color: var(--ink-3);
		}
		form:focus-within {
			border-color: var(--focus);
			outline: 1px solid var(--focus);
		}
		input {
			flex: 1;
			min-width: 0;
			min-height: 3.25rem;
			padding: 0;
			border: 0;
			background: none;
			color: var(--ink);
			font-size: 1.125rem;
		}
		input:focus-visible {
			outline: none;
		}
		h2 {
			margin: 1.5rem 0 0.4rem;
			color: var(--ink-3);
			font: 600 0.875rem/1.3 var(--font-ui);
			letter-spacing: 0;
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}
		li a {
			display: flex;
			align-items: center;
			gap: 0.85rem;
			min-height: 4rem;
			padding: 0.5rem 0;
			border-bottom: 1px solid var(--rule);
			color: var(--ink);
			text-decoration: none;
		}
		.text {
			display: grid;
			flex: 1;
			min-width: 0;
		}
		strong {
			font-size: 1.0625rem;
			font-weight: 600;
			line-height: 1.3;
		}
		small {
			color: var(--ink-3);
			font-size: 0.875rem;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		li :global(.face),
		.icon {
			flex: none;
			width: 2.75rem;
			height: 2.75rem;
			border-radius: 8px;
		}
		.icon {
			display: grid;
			place-items: center;
			background: var(--surface);
			color: var(--accent);
		}
		.none {
			padding: 0.75rem 0;
			color: var(--ink-2);
		}
	}
</style>
