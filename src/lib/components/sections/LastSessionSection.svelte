<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import Icon from '#lib/components/Icon.svelte';
	import LeftOpenLine from '#lib/components/session/LeftOpenLine.svelte';
	import { page } from '$app/state';
	import { formatDate } from '#lib/time';
	import type { EntryRef, LeftOpenView } from '#lib/types';

	// "Previously on": the last session already played, for the opening recap.
	let {
		id,
		title,
		session
	}: {
		id: string;
		title: string;
		session: { ref: EntryRef; number: number; playedOn: string; summary: string; leftOpen: LeftOpenView | null } | null;
	} = $props();
	const href = $derived(session ? `/c/${page.params.campaign}/e/${entryKey(session.ref)}` : '');
</script>

<section class="last panel ledger-card" aria-labelledby="{id}-h">
	<p class="kicker"><Icon name="scroll" size="sm" /> {title}</p>
	{#if session}
		<h2 id="{id}-h"><a {href}>{session.ref.name}</a></h2>
		<p class="meta">Session #{session.number} · played {formatDate(session.playedOn)}</p>
		<p class="summary">{session.summary}</p>
		{#if session.leftOpen}<LeftOpenLine lo={session.leftOpen} compact />{/if}
		<p><a class="btn ghost" {href}>Open session notes</a></p>
	{:else}
		<h2 id="{id}-h" class="visually-hidden">{title}</h2>
		<p class="empty">No sessions played yet.</p>
	{/if}
</section>

<style>
	.last {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 1.25rem clamp(1rem, 2.5vw, 1.75rem) 1.4rem;
	}
	.kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	h2 {
		font-size: calc(clamp(1.4rem, 2.4vw, 1.8rem) * var(--heading-scale, 1));
	}
	h2 a {
		color: var(--heading, var(--ink));
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
		text-decoration-color: var(--accent);
	}
	.meta {
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.summary {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.1rem;
		color: var(--ink-2);
		max-width: var(--measure);
	}
</style>
