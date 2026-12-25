<script lang="ts">
	import { linkBase } from '#lib/site-links';
	import { entryKey } from '#lib/entry-url';
	import { page } from '$app/state';
	import type { TimelineItem } from '#lib/home/view';

	let { era, calendarName, items, orientation, href }: { era: string; calendarName: string | null; items: TimelineItem[]; orientation: string; href: string } = $props();
	const base = $derived(linkBase(page) ?? '');
	// The era often shares the calendar's name; say it once.
	const kicker = $derived([era, calendarName && calendarName !== era ? `Dates in ${calendarName}` : ''].filter(Boolean).join(' · '));
</script>

<div class="ledger-widget timeline" class:horizontal={orientation === 'horizontal'}>
	{#if kicker}<p class="kicker">{kicker}</p>{/if}
	{#if items.length}
		<ol>
			{#each items as it (it.key)}
				{#if it.era}<li class="era-head"><p>{it.era}</p></li>{/if}
				<li class:past={it.past !== false}>
					<span class="dot" aria-hidden="true"></span>
					{#if it.date || it.past === false}<p class="when">{it.date}{#if it.past === false}<span class="chip accent">To come</span>{/if}</p>{/if}
					<p class="what">{#if it.ref}<a href="{base}/e/{entryKey(it.ref)}">{it.name}</a>{:else}{it.name}{/if}{#if it.gmOnly || it.ref?.visibility === 'gm'}<span class="chip gm gm-marker">GM only</span>{/if}</p>
					{#if it.summary}<p class="sum">{it.summary}</p>{/if}
				</li>
			{/each}
		</ol>
		<a class="full" {href}>{items.some((i) => i.past === null) ? 'Open the full timeline' : 'See every event'} →</a>
	{:else}
		<p class="empty">No events on this timeline yet.</p>
	{/if}
</div>

<style>
	.timeline {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0 0 0 1.1rem;
		border-left: 2px solid var(--accent-rule);
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}
	li {
		position: relative;
	}
	.era-head p {
		margin: 0.4rem 0 -0.3rem;
		font: 700 0.75rem/1.3 var(--font-ui, inherit);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.dot {
		position: absolute;
		left: calc(-1.1rem - 7px);
		top: 0.3rem;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--surface);
		border: 2px solid var(--accent);
	}
	.past .dot {
		background: var(--accent);
	}
	.when {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--secondary, var(--ink-3));
		display: flex;
		gap: 0.4rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.what {
		font-family: var(--font-display);
		font-size: calc(1.05rem * var(--heading-scale, 1));
	}
	.what .chip {
		margin-left: 0.4rem;
	}
	.sum {
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.horizontal ol {
		flex-direction: row;
		overflow-x: auto;
		border-left: 0;
		border-top: 2px solid var(--accent-rule);
		padding: 1rem 0 0.5rem;
		gap: 1.25rem;
		scroll-snap-type: x proximity;
	}
	.horizontal li {
		flex: 0 0 13rem;
		scroll-snap-align: start;
	}
	.horizontal .dot {
		left: 0;
		top: calc(-1rem - 7px);
	}
	.full {
		font-weight: 700;
		font-size: 0.875rem;
	}
</style>
