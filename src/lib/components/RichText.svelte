<script lang="ts">
	import type { RichBlock, Segment } from '#lib/types';
	import EntryLink from './EntryLink.svelte';

	// Renders a structured rich-text document (see renderDoc in #lib/server/views).
	// There is no {@html}: every node maps to a Svelte template, so stored text can
	// never become markup or script.
	let { body, headingOffset = 0 }: { body: RichBlock[]; headingOffset?: number } = $props();

	const tag = (level: number) => `h${Math.min(6, level + headingOffset)}`;
	let revealed = $state<Record<string, boolean>>({});
</script>

{#snippet segs(list: Segment[])}{#each list as seg}{#if seg.t === 'text'}{@const t = seg.text}{#if seg.code}<code>{t}</code>{:else if seg.bold && seg.italic}<strong><em>{t}</em></strong>{:else if seg.bold}<strong>{t}</strong>{:else if seg.italic}<em>{t}</em>{:else if seg.underline}<u>{t}</u>{:else if seg.strike}<s>{t}</s>{:else}{t}{/if}{:else if seg.t === 'link'}<EntryLink ref={seg.ref} label={seg.label} showGm={false} />{:else}<span class="hidden-ref" title="This entry is hidden from you">{seg.label ?? 'Unknown'}</span>{/if}{/each}{/snippet}

{#snippet blocks(list: RichBlock[], path: string)}
	{#each list as b, i}
		{@const key = `${path}.${i}`}
		{#if b.t === 'p'}
			<p class="rt-p" style:text-align={b.align}>{@render segs(b.segs)}</p>
		{:else if b.t === 'h'}
			<svelte:element this={tag(b.level)} id={b.anchor} class="rt-h rt-h{b.level}" style:text-align={b.align}>{@render segs(b.segs)}</svelte:element>
		{:else if b.t === 'ul'}
			<ul class="rt-list">
				{#each b.items as it, j}<li>{@render blocks(it, `${key}.${j}`)}</li>{/each}
			</ul>
		{:else if b.t === 'ol'}
			<ol class="rt-list" start={b.start}>
				{#each b.items as it, j}<li>{@render blocks(it, `${key}.${j}`)}</li>{/each}
			</ol>
		{:else if b.t === 'quote'}
			<figure class="rt-quote">
				<blockquote>{@render blocks(b.blocks, key)}</blockquote>
				{#if b.cite}<figcaption>— {b.cite}</figcaption>{/if}
			</figure>
		{:else if b.t === 'img'}
			<figure class="rt-img align-{b.align}">
				<img src={b.url} alt={b.alt} loading="lazy" decoding="async" />
				{#if b.caption}<figcaption>{b.caption}</figcaption>{/if}
			</figure>
		{:else if b.t === 'table'}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrollable region must be reachable by keyboard) -->
			<div class="rt-table-wrap" role="region" aria-label="Table" tabindex="0">
				<table class="rt-table">
					<tbody>
					{#each b.rows as r}
						<tr>
							{#each r.cells as c}
								{#if r.header}<th scope="col">{@render segs(c)}</th>{:else}<td>{@render segs(c)}</td>{/if}
							{/each}
						</tr>
					{/each}
					</tbody>
				</table>
			</div>
		{:else if b.t === 'callout'}
			<aside class="rt-callout tone-{b.tone}" aria-label={b.title ?? b.tone}>
				{#if b.title}<p class="rt-callout-title">{b.title}</p>{/if}
				{@render blocks(b.blocks, key)}
			</aside>
		{:else if b.t === 'spoiler'}
			<div class="rt-spoiler" class:open={revealed[key]}>
				<button class="rt-spoiler-btn" aria-expanded={!!revealed[key]} onclick={() => (revealed = { ...revealed, [key]: !revealed[key] })}>
					{revealed[key] ? 'Hide' : 'Reveal'}: {b.label}
				</button>
				{#if revealed[key]}<div class="rt-spoiler-body">{@render blocks(b.blocks, key)}</div>{/if}
			</div>
		{:else if b.t === 'details'}
			<details class="rt-details" open={b.open}>
				<summary>{b.summary}</summary>
				<div class="rt-details-body">{@render blocks(b.blocks, key)}</div>
			</details>
		{:else if b.t === 'hr'}
			<hr class="rt-hr" />
		{:else if b.t === 'cols'}
			<div class="rt-cols" style="--cols:{b.cols.length}">
				{#each b.cols as col, j}<div class="rt-col">{@render blocks(col, `${key}.${j}`)}</div>{/each}
			</div>
		{/if}
	{/each}
{/snippet}

<div class="rich-text">{@render blocks(body, 'r')}</div>

<style>
	.rich-text {
		display: flex;
		flex-direction: column;
		gap: 0.9em;
	}
	.rich-text :global(.rt-h) {
		margin-top: 0.4em;
	}
	.rt-h2 {
		font-size: calc(1.5rem * var(--heading-scale, 1));
	}
	.rt-h3 {
		font-size: calc(1.25rem * var(--heading-scale, 1));
	}
	.rt-h4 {
		font-size: calc(1.08rem * var(--heading-scale, 1));
	}
	.rt-list {
		margin: 0;
		padding-left: 1.4em;
		display: flex;
		flex-direction: column;
		gap: 0.3em;
	}
	.rt-list li > :global(.rt-p),
	.rt-list li :global(p) {
		margin: 0;
	}
	.rt-quote {
		margin: 0;
		padding: 0.2em 0 0.2em 1em;
		border-left: 3px solid var(--accent-rule);
		font-style: italic;
		color: var(--ink-2);
	}
	.rt-quote blockquote {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6em;
	}
	.rt-quote figcaption {
		margin-top: 0.4em;
		font-style: normal;
		font-family: var(--font-ui);
		font-size: 0.875rem;
		color: var(--ink-3);
	}
	.rt-img {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.rt-img img {
		max-width: 100%;
		height: auto;
		border-radius: var(--radius-sm);
		align-self: center;
	}
	.rt-img.align-wide img {
		width: 100%;
	}
	.rt-img.align-left {
		float: left;
		max-width: 45%;
		margin: 0.2em 1em 0.5em 0;
	}
	.rt-img.align-right {
		float: right;
		max-width: 45%;
		margin: 0.2em 0 0.5em 1em;
	}
	.rt-img figcaption {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		color: var(--ink-3);
		text-align: center;
	}
	.rt-table-wrap {
		overflow-x: auto;
		max-width: 100%;
	}
	.rt-table {
		border-collapse: collapse;
		width: 100%;
		font-family: var(--font-ui);
		font-size: 0.9375rem;
	}
	.rt-table th,
	.rt-table td {
		text-align: left;
		vertical-align: top;
		padding: 0.45rem 0.7rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.rt-table th {
		border-bottom-width: 2px;
		border-bottom-color: var(--accent-rule);
	}
	.rt-callout {
		display: flex;
		flex-direction: column;
		gap: 0.5em;
		padding: 0.8rem 1rem;
		border-radius: var(--radius-sm);
		border-left: 4px solid var(--tone, var(--accent));
		background: color-mix(in srgb, var(--tone, var(--accent)) 9%, var(--surface));
	}
	.tone-lore {
		--tone: var(--secondary, #8a6d3b);
	}
	.tone-warning {
		--tone: #b7791f;
	}
	.tone-danger {
		--tone: var(--tone-rival);
	}
	.tone-success {
		--tone: var(--tone-ally);
	}
	.rt-callout-title {
		font-family: var(--font-ui);
		font-weight: 700;
	}
	.rt-spoiler {
		border: var(--border-w, 1px) dashed var(--rule-strong);
		border-radius: var(--radius-sm);
		padding: 0.5rem 0.75rem;
	}
	.rt-spoiler-btn {
		border: 0;
		background: none;
		padding: 0.2rem 0;
		font-family: var(--font-ui);
		font-weight: 700;
		color: var(--link, var(--accent));
		cursor: pointer;
	}
	.rt-spoiler-body {
		margin-top: 0.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.8em;
	}
	.rt-details {
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
		padding: 0.5rem 0.8rem;
		background: var(--surface);
	}
	.rt-details summary {
		cursor: pointer;
		font-family: var(--font-ui);
		font-weight: 700;
	}
	.rt-details-body {
		margin-top: 0.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.8em;
	}
	.rt-hr {
		border: 0;
		border-top: var(--border-w, 1px) solid var(--rule-strong);
		margin: 0.4em 0;
		width: 100%;
	}
	.rt-cols {
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		gap: 1.25rem;
	}
	.rt-col {
		display: flex;
		flex-direction: column;
		gap: 0.9em;
		min-width: 0;
	}
	@media (max-width: 700px) {
		.rt-cols {
			grid-template-columns: minmax(0, 1fr);
		}
		.rt-img.align-left,
		.rt-img.align-right {
			float: none;
			max-width: 100%;
			margin: 0;
		}
	}
	code {
		font-size: 0.9em;
		padding: 0.05em 0.3em;
		border-radius: 4px;
		background: var(--surface-2);
	}
	.hidden-ref {
		font-style: italic;
		color: var(--ink-3);
	}
</style>
