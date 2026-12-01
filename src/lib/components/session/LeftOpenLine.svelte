<script lang="ts">
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { LeftOpenLink, LeftOpenView } from '#lib/types';

	// The one thread the party left unresolved: shown on the session page and
	// in the dashboard's "Previously on" section.
	let { lo, compact = false }: { lo: LeftOpenView; compact?: boolean } = $props();
	const rows = $derived(
		[
			{ label: 'Who knows', link: lo.knownBy },
			{ label: 'Follow up at', link: lo.followUpAt }
		].filter((r): r is { label: string; link: Exclude<LeftOpenLink, null> } => r.link !== null)
	);
</script>

<div class="left-open" class:gm={lo.gmOnly} class:compact>
	<p class="kicker">
		<Icon name="flag" size={16} /> Left open
		{#if lo.gmOnly}<span class="chip gm" title="Players don’t see this line">GM only</span>{/if}
	</p>
	<p class="clue">{lo.clue}</p>
	{#if rows.length}
		<dl>
			{#each rows as r (r.label)}
				<div>
					<dt>{r.label}</dt>
					<dd>{#if r.link === 'unknown'}<span class="unknown">Unknown</span>{:else}<EntryLink ref={r.link} thumb />{/if}</dd>
				</div>
			{/each}
		</dl>
	{/if}
</div>

<style>
	.left-open {
		max-width: var(--measure);
		padding: 0.9rem 1rem;
		border-left: 4px solid var(--accent);
		background: color-mix(in srgb, var(--accent) 8%, var(--surface));
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.left-open.gm {
		border-left-color: var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
	}
	.kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-2);
	}
	.clue {
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--heading, var(--ink));
	}
	.compact .clue {
		font-size: 1.05rem;
	}
	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 2rem;
		margin: 0.2rem 0 0;
	}
	dt {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	dd {
		margin: 0.15rem 0 0;
		font-weight: 700;
	}
	.unknown {
		color: var(--ink-3);
		font-style: italic;
		font-weight: 400;
	}
</style>
