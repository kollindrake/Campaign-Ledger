<script lang="ts">
	import type { RichBlock, Segment } from '#lib/types';
	import EntryLink from './EntryLink.svelte';

	// Renders a structured rich-text document (see renderRich in #lib/render-doc).
	// There is no {@html}: every node maps to a Svelte template, so stored text can
	// never become markup or script.
	let { body, headingOffset = 0 }: { body: RichBlock[]; headingOffset?: number } = $props();

	const uid = $props.id();
	const tag = (level: number) => `h${Math.min(6, level + headingOffset)}`;
	let revealed = $state<Record<string, boolean>>({});
	type TextSeg = Extract<Segment, { t: 'text' }>;
	const external = (href: string) => /^(https?:|mailto:)/i.test(href);
</script>

<!-- Each style wraps the next, so any combination of marks renders correctly. -->
{#snippet t0(s: TextSeg)}{#if s.code}<code>{s.text}</code>{:else}{s.text}{/if}{/snippet}
{#snippet t1(s: TextSeg)}{#if s.sup}<sup>{@render t0(s)}</sup>{:else if s.sub}<sub>{@render t0(s)}</sub>{:else}{@render t0(s)}{/if}{/snippet}
{#snippet t2(s: TextSeg)}{#if s.highlight}<mark>{@render t1(s)}</mark>{:else}{@render t1(s)}{/if}{/snippet}
{#snippet t3(s: TextSeg)}{#if s.strike}<s>{@render t2(s)}</s>{:else}{@render t2(s)}{/if}{/snippet}
{#snippet t4(s: TextSeg)}{#if s.underline}<u>{@render t3(s)}</u>{:else}{@render t3(s)}{/if}{/snippet}
{#snippet t5(s: TextSeg)}{#if s.italic}<em>{@render t4(s)}</em>{:else}{@render t4(s)}{/if}{/snippet}
{#snippet t6(s: TextSeg)}{#if s.bold}<strong>{@render t5(s)}</strong>{:else}{@render t5(s)}{/if}{/snippet}
{#snippet styled(s: TextSeg)}{#if s.href}<a class="rt-a" href={s.href} target={external(s.href) ? '_blank' : undefined} rel={external(s.href) ? 'noopener noreferrer nofollow' : undefined}>{@render t6(s)}</a>{:else}{@render t6(s)}{/if}{/snippet}

{#snippet segs(list: Segment[])}{#each list as seg}{#if seg.t === 'text'}{@render styled(seg)}{:else if seg.t === 'link'}<EntryLink ref={seg.ref} label={seg.label} showGm={false} />{:else if seg.t === 'br'}<br />{:else if seg.t === 'fn'}<sup class="rt-fn"><a href="#{uid}-fn-{seg.n}" id="{uid}-fnref-{seg.n}" aria-label="Footnote {seg.n}">{seg.n}</a></sup>{:else}<span class="hidden-ref" title="This entry is hidden from you">{seg.label ?? 'Unknown'}</span>{/if}{/each}{/snippet}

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
		{:else if b.t === 'tasks'}
			<ul class="rt-list rt-tasks">
				{#each b.items as it, j}
					<li class:done={it.checked}>
						<span class="rt-check" role="img" aria-label={it.checked ? 'Done' : 'Not done'}>{it.checked ? '✓' : ''}</span>
						<div class="rt-task-body">{@render blocks(it.blocks, `${key}.${j}`)}</div>
					</li>
				{/each}
			</ul>
		{:else if b.t === 'quote'}
			<figure class="rt-quote">
				<blockquote>{@render blocks(b.blocks, key)}</blockquote>
				{#if b.cite}<figcaption>— {b.cite}</figcaption>{/if}
			</figure>
		{:else if b.t === 'code'}
			<pre class="rt-code" data-lang={b.lang}><code>{b.text}</code></pre>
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
		{:else if b.t === 'secret'}
			<aside class="rt-secret" aria-label="GM secret">
				<p class="rt-secret-title">GM secret · players never see this</p>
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
		{:else if b.t === 'embed'}
			<aside class="rt-embed" aria-label="Embedded page: {b.ref.name}">
				<p class="rt-embed-name"><EntryLink ref={b.ref} thumb showGm={false} /></p>
				{#if b.summary}<p class="rt-embed-summary">{b.summary}</p>{/if}
			</aside>
		{:else if b.t === 'toc'}
			{#if b.items.length}
				<nav class="rt-toc" aria-label="Contents">
					<p class="rt-toc-title">Contents</p>
					<ol>{#each b.items as h, j (j)}<li class="lvl-{h.level}"><a href="#{h.anchor}">{h.text}</a></li>{/each}</ol>
				</nav>
			{/if}
		{:else if b.t === 'cols'}
			<div class="rt-cols" style="--cols:{b.cols.length}">
				{#each b.cols as col, j}<div class="rt-col">{@render blocks(col, `${key}.${j}`)}</div>{/each}
			</div>
		{:else if b.t === 'notes'}
			<section class="rt-notes" aria-label="Footnotes">
				<ol>
					{#each b.items as note, j}
						<li id="{uid}-fn-{j + 1}">{@render segs(note)} <a class="rt-back" href="#{uid}-fnref-{j + 1}" aria-label="Back to the text">↩</a></li>
					{/each}
				</ol>
			</section>
		{/if}
	{/each}
{/snippet}

<div class="rich-text">{@render blocks(body, 'r')}</div>

<style>
	.rt-embed {
		margin: 0.4rem 0 1rem;
		padding: 0.7rem 0.9rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-left: 4px solid var(--accent);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.rt-embed p {
		margin: 0;
	}
	.rt-embed-name {
		font-weight: 700;
	}
	.rt-embed-summary {
		margin-top: 0.3rem !important;
		color: var(--ink-2);
	}
	.rt-toc {
		margin: 0.4rem 0 1rem;
		padding: 0.6rem 0.9rem;
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		max-width: 28rem;
	}
	.rt-toc-title {
		margin: 0 0 0.3rem;
		font-weight: 700;
		font-size: 0.875rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--ink-3);
	}
	.rt-toc ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.rt-toc .lvl-3 {
		padding-left: 1rem;
	}
	.rt-toc .lvl-4 {
		padding-left: 2rem;
	}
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
		--tone: var(--secondary, var(--info));
	}
	.tone-warning {
		--tone: var(--warn);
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
	.rt-tasks {
		list-style: none;
		padding-left: 0.2em;
	}
	.rt-tasks > li {
		display: flex;
		gap: 0.55em;
		align-items: flex-start;
	}
	.rt-check {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 1.05em;
		height: 1.05em;
		margin-top: 0.22em;
		border: 1.5px solid var(--rule-strong);
		border-radius: 4px;
		font-size: 0.85em;
		line-height: 1;
		font-family: var(--font-ui);
	}
	.rt-tasks > li.done > .rt-check {
		background: var(--accent-fill);
		border-color: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.rt-tasks > li.done > .rt-task-body {
		color: var(--ink-3);
		text-decoration: line-through;
	}
	.rt-task-body {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3em;
	}
	.rt-code {
		margin: 0;
		padding: 0.75rem 0.9rem;
		overflow-x: auto;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 0.875rem;
		line-height: 1.5;
	}
	.rt-code code {
		padding: 0;
		background: none;
	}
	.rt-secret {
		display: flex;
		flex-direction: column;
		gap: 0.5em;
		padding: 0.7rem 0.9rem;
		border: var(--border-w, 1px) dashed var(--tone-rival, #a33);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--tone-rival, #a33) 6%, var(--surface));
	}
	.rt-secret-title {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--tone-rival, #a33);
	}
	mark {
		background: color-mix(in srgb, var(--highlight, #f2d257) 32%, transparent);
		color: inherit;
		padding: 0 0.1em;
		border-radius: 2px;
	}
	.rt-a {
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.rt-fn a {
		text-decoration: none;
		font-family: var(--font-ui);
		padding: 0 0.1em;
	}
	.rt-notes {
		margin-top: 0.6em;
		padding-top: 0.6em;
		border-top: var(--border-w, 1px) solid var(--rule);
		font-size: 0.875em;
		color: var(--ink-2);
	}
	.rt-notes ol {
		margin: 0;
		padding-left: 1.4em;
		display: flex;
		flex-direction: column;
		gap: 0.25em;
	}
	.rt-back {
		text-decoration: none;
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
