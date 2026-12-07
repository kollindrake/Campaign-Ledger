<script lang="ts">
	import Art from '../Art.svelte';
	import Icon from '../Icon.svelte';
	import SyncBadge from './SyncBadge.svelte';
	import type { Art as ArtT, SyncStatus } from '#lib/types';
	import { exactTime, timeAgo } from '#lib/time';

	let {
		slug,
		character
	}: {
		slug: string;
		character: {
			name: string;
			art: ArtT | undefined;
			facts: { label: string; value: string }[];
			stats: { label: string; value: number | null; max?: number | null }[];
			itemCount: number;
			equippedCount: number;
			status: SyncStatus;
			lastSuccessAt: string | null;
		} | null;
	} = $props();
</script>

<section class="summary ledger-card ledger-character" aria-labelledby="my-char-h">
	{#if character}
		<Art art={character.art} crop="face" class="face" fallback={character.name} />
		<div class="body">
			<p class="kicker">My character</p>
			<h2 id="my-char-h"><a href="/c/{slug}/character">{character.name}</a></h2>
			<p class="facts">{character.facts.map((f) => (f.label === 'Level' ? `Level ${f.value}` : f.value)).join(' · ')}</p>
			<dl class="stats">
				{#each character.stats as s (s.label)}
					<div>
						<dt>{s.label}</dt>
						<dd>{s.value ?? '—'}{#if s.max != null}<span class="max"> / {s.max}</span>{/if}</dd>
					</div>
				{/each}
				<div>
					<dt>Inventory</dt>
					<dd>{character.itemCount} <span class="max">items, {character.equippedCount} equipped</span></dd>
				</div>
			</dl>
		</div>
		<div class="side">
			<SyncBadge status={character.status} />
			<p class="refreshed" title={character.lastSuccessAt ? exactTime(character.lastSuccessAt) : undefined}>
				{character.lastSuccessAt ? `Refreshed ${timeAgo(character.lastSuccessAt)}` : 'Not fetched yet'}
			</p>
			<a class="btn" href="/c/{slug}/character#inventory"><Icon name="backpack" size="md" /> Inventory</a>
		</div>
	{:else}
		<div class="body">
			<p class="kicker">My character</p>
			<h2 id="my-char-h">Link your Foundry character</h2>
			<p class="facts">Ask your GM for an invitation code, then link your character to see its sheet and inventory here.</p>
		</div>
		<div class="side">
			<a class="btn primary" href="/c/{slug}/character/change">Link a character</a>
		</div>
	{/if}
</section>

<style>
	.summary {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 1rem;
		align-items: center;
		padding: 0.9rem 1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.summary :global(.face) {
		width: 4.5rem;
		height: 4.5rem;
		border-radius: var(--radius-sm);
		overflow: hidden;
	}
	.body {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
	h2 {
		font-size: calc(1.35rem * var(--heading-scale, 1));
	}
	h2 a {
		color: var(--heading, var(--ink));
		text-decoration: none;
	}
	h2 a:hover {
		text-decoration: underline;
	}
	.facts {
		color: var(--ink-2);
		font-size: 0.9375rem;
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		margin: 0.35rem 0 0;
	}
	.stats div {
		display: flex;
		gap: 0.35rem;
		align-items: baseline;
	}
	dt {
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
	}
	dd {
		margin: 0;
		font-weight: 700;
	}
	.max {
		font-weight: 400;
		color: var(--ink-3);
	}
	.side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.4rem;
	}
	.refreshed {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	@media (max-width: 640px) {
		.summary {
			grid-template-columns: auto minmax(0, 1fr);
			align-items: start;
		}
		.summary :global(.face) {
			width: 3.5rem;
			height: 3.5rem;
		}
		.side {
			grid-column: 1 / -1;
			flex-direction: row;
			align-items: center;
			flex-wrap: wrap;
		}
		.side .btn {
			margin-left: auto;
		}
	}
</style>
