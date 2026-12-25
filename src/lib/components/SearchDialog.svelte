<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { goto } from '$app/navigation';
	import { KINDS } from '#lib/nav';
	import type { EntryRef } from '#lib/types';
	import Art from './Art.svelte';
	import Icon from './Icon.svelte';

	interface Hit {
		ref: EntryRef;
		summary: string;
		player: string | null;
		matched: 'name' | 'player' | 'text';
	}

	let { slug, campaignName, shortcut }: { slug: string; campaignName: string; shortcut: string } = $props();

	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let q = $state('');
	let hits = $state<Hit[]>([]);
	let active = $state(0);
	let loading = $state(false);
	let searched = $state('');
	let controller: AbortController | null = null;
	let timer: ReturnType<typeof setTimeout>;
	let returnFocus: HTMLElement | null = null;

	export function open() {
		returnFocus = document.activeElement as HTMLElement;
		q = '';
		hits = [];
		searched = '';
		active = 0;
		dialog.showModal();
		input.focus();
	}

	function close() {
		dialog.close();
	}

	function onClose() {
		returnFocus?.focus?.();
	}

	function run() {
		clearTimeout(timer);
		const query = q.trim();
		if (!query) {
			hits = [];
			searched = '';
			return;
		}
		timer = setTimeout(async () => {
			controller?.abort();
			controller = new AbortController();
			loading = true;
			try {
				const res = await fetch(`/c/${slug}/search.json?q=${encodeURIComponent(query)}`, { signal: controller.signal });
				const body = await res.json();
				hits = body.hits;
				searched = query;
				active = 0;
			} catch {
				/* aborted */
			} finally {
				loading = false;
			}
		}, 110);
	}

	function choose(h: Hit) {
		close();
		goto(`/c/${slug}/e/${entryKey(h.ref)}`);
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (hits.length) active = (active + 1) % hits.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (hits.length) active = (active - 1 + hits.length) % hits.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (hits[active]) choose(hits[active]);
			else if (q.trim()) {
				close();
				goto(`/c/${slug}/search?q=${encodeURIComponent(q.trim())}`);
			}
		}
	}

	$effect(() => {
		document.getElementById(`hit-${active}`)?.scrollIntoView({ block: 'nearest' });
	});
</script>

<dialog
	bind:this={dialog}
	class="search panel"
	aria-labelledby="search-title"
	onclose={onClose}
	onclick={(e) => e.target === dialog && close()}
>
	<div class="inner">
		<h2 id="search-title" class="visually-hidden">Search {campaignName}</h2>
		<div class="field">
			<Icon name="search" size="nav" />
			<input
				bind:this={input}
				bind:value={q}
				oninput={run}
				onkeydown={onKeydown}
				type="search"
				role="combobox"
				aria-expanded={hits.length > 0}
				aria-controls="search-results"
				aria-activedescendant={hits.length ? `hit-${active}` : undefined}
				aria-autocomplete="list"
				aria-label="Search {campaignName}"
				aria-describedby="search-scope"
				placeholder="Search characters, places, players…"
				autocomplete="off"
				spellcheck="false"
			/>
			<button type="button" class="btn ghost close" onclick={close} aria-label="Close search"><kbd>Esc</kbd></button>
		</div>
		<p id="search-scope" class="scope">
			Searching only <strong>{campaignName}</strong>. Shortcut: <kbd>{shortcut}</kbd> or <kbd>/</kbd>
		</p>
		<ul id="search-results" role="listbox" aria-label="Results">
			{#each hits as h, i (h.ref.id)}
				<li
					id="hit-{i}"
					role="option"
					aria-selected={i === active}
					class:active={i === active}
					onclick={() => choose(h)}
					onmousemove={() => (active = i)}
					onkeydown={() => {}}
				>
					<Art art={h.ref.image} picture={h.ref.picture} crop="face" class="thumb" fallback={h.ref.name} />
					<span class="text">
						<span class="name">{h.ref.name}</span>
						<span class="meta">
							<span>{KINDS[h.ref.kind].singular}</span>
							{#if h.player}<span class="sep" aria-hidden="true">·</span><span class:hl={h.matched === 'player'}>Player: {h.player}</span>{/if}
							{#if h.ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
						</span>
					</span>
				</li>
			{/each}
		</ul>
		<div class="status" aria-live="polite">
			{#if loading}
				Searching…
			{:else if searched && !hits.length}
				No entries in {campaignName} match “{searched}”.
			{:else if searched}
				{hits.length} result{hits.length === 1 ? '' : 's'}. Use arrow keys, then Enter.
			{:else}
				Type a name, place, or player to search this campaign.
			{/if}
		</div>
	</div>
</dialog>

<style>
	.search {
		width: min(40rem, calc(100vw - 2rem));
		max-height: min(34rem, calc(100dvh - 4rem));
		margin: 8vh auto auto;
		padding: 0;
		color: var(--ink);
		overflow: hidden;
	}
	.search::backdrop {
		background: rgb(20 16 10 / 0.48);
	}
	.inner {
		display: flex;
		flex-direction: column;
		max-height: inherit;
	}
	.field {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.5rem 0.5rem 1rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		color: var(--ink-3);
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		font-size: 1.0625rem;
		padding: 0.6rem 0;
		color: var(--ink);
	}
	input:focus-visible {
		outline: none;
	}
	.field:focus-within {
		box-shadow: inset 0 -2px 0 var(--focus);
	}
	.scope {
		font-size: 0.8125rem;
		color: var(--ink-3);
		padding: 0.5rem 1rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		background: color-mix(in srgb, var(--paper) 65%, var(--surface));
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0.35rem 0.45rem;
		overflow-y: auto;
	}
	ul:empty {
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.5rem 0.6rem;
		border-radius: var(--radius-sm);
		cursor: pointer;
		min-width: 0;
	}
	li.active {
		background: var(--accent-soft);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	li :global(.thumb) {
		flex: none;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 50%;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
		flex: 1;
	}
	.name {
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.35rem;
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.sep {
		opacity: 0.6;
	}
	.hl {
		color: var(--ink);
		font-weight: 700;
	}
	.status {
		padding: 0.65rem 1rem 0.8rem;
		font-size: 0.8125rem;
		color: var(--ink-3);
		min-height: 2.4rem;
		border-top: var(--border-w, 1px) solid var(--rule);
	}
	@media (max-width: 480px) {
		.search {
			width: calc(100vw - 1.25rem);
			max-height: calc(100dvh - 2rem);
			margin: 1rem auto auto;
		}
	}
</style>
