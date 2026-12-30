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
	const boxed = $derived(body.some((b) => b.t === 'infobox' || ((b.t === 'img' || b.t === 'media') && (b.align === 'left' || b.align === 'right'))));
	/** A word too long for an infobox column (an address, say) may break anywhere; other words stay whole. */
	const longWord = (cell: Segment[]) => cell.some((s) => (s.t === 'text' ? s.text : s.t === 'br' || s.t === 'fn' ? '' : (s.label ?? '')).split(/\s+/).some((w) => w.length > 16));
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

{#snippet toggle()}<span class="rt-ib-toggle" aria-hidden="true">[<span class="when-open">hide</span><span class="when-closed">show</span>]</span>{/snippet}

<!-- Inside an infobox, rows read as label and value, and headings and folds are its sections. -->
{#snippet boxBlocks(list: RichBlock[], path: string)}
	{#each list as b, i}
		{@const key = `${path}.${i}`}
		{#if b.t === 'table'}
			{@const columns = Math.max(...b.rows.map((r) => r.cells.length))}
			<table class="rt-ib-rows" class:wide={columns > 2}>
				<tbody>
					{#each b.rows as r}
						<tr>
							{#each r.cells as c, j}
								<!-- a row with fewer cells than the others uses the rest of the width -->
								{@const span = j === r.cells.length - 1 && j < columns - 1 ? columns - j : undefined}
								{#if r.header}<th scope="col" colspan={span} class:long={longWord(c)}>{@render segs(c)}</th>
								{:else if j === 0 && r.cells.length > 1}<th scope="row" class:long={longWord(c)}>{@render segs(c)}</th>
								{:else}<td colspan={span} class:long={longWord(c)}>{@render segs(c)}</td>{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		{:else if b.t === 'h'}
			<p id={b.anchor} class={b.level === 4 ? 'rt-ib-band' : 'rt-ib-section'} role={b.level === 4 ? undefined : 'heading'} aria-level={b.level === 4 ? undefined : 3} style:text-align={b.align}>{@render segs(b.segs)}</p>
		{:else if b.t === 'details'}
			<details class="rt-ib-fold" open={b.open}>
				<summary class="rt-ib-section"><span class="rt-ib-name">{b.summary}</span> {@render toggle()}</summary>
				{@render boxBlocks(b.blocks, key)}
			</details>
		{:else if b.t === 'secret'}
			<div class="rt-secret rt-ib-secret" role="group" aria-label="GM secret">
				<p class="rt-secret-title">GM secret · players never see this</p>
				{@render boxBlocks(b.blocks, key)}
			</div>
		{:else if b.t === 'p'}
			<p class="rt-ib-line" style:text-align={b.align}>{@render segs(b.segs)}</p>
		{:else}
			<div class="rt-ib-other">{@render blocks([b], key)}</div>
		{/if}
	{/each}
{/snippet}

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
		{:else if b.t === 'media'}
			<figure class="rt-img rt-media kind-{b.kind} align-{b.align}">
				{#if b.kind === 'video'}
					<!-- #t makes iPhones show the first frame instead of an empty box -->
					<!-- svelte-ignore a11y_media_has_caption (uploads come without a captions file) -->
					<video src="{b.url}#t=0.001" controls playsinline preload="metadata" aria-label={b.title}></video>
				{:else}
					<p class="rt-media-title">{b.title}</p>
					<audio src={b.url} controls preload="metadata" aria-label={b.title}></audio>
				{/if}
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
		{:else if b.t === 'infobox'}
			<aside class="ledger-infobox rt-infobox side-{b.side}" aria-label={b.title || 'Infobox'}>
				{#if b.fold === 'none'}
					{#if b.title}<p class="rt-ib-title">{b.title}</p>{/if}
					{@render boxBlocks(b.blocks, key)}
				{:else}
					<details open={b.fold === 'open'}>
						<summary class="rt-ib-title"><span class="rt-ib-name">{b.title || 'Infobox'}</span> {@render toggle()}</summary>
						{@render boxBlocks(b.blocks, key)}
					</details>
				{/if}
			</aside>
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

<div class="rich-text" class:boxed>{@render blocks(body, 'r')}</div>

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
	/* Text with an infobox or a picture beside it flows around it, so it is laid out as blocks, not a flex column. */
	.rich-text.boxed {
		display: flow-root;
		container: rich-text / inline-size;
	}
	.rich-text.boxed > :global(* + *) {
		margin-top: 0.9em;
	}
	.rich-text.boxed > :global(.rt-infobox + *) {
		margin-top: 0;
	}
	/* boxes sit beside the infobox instead of running underneath it */
	.rich-text.boxed > :global(:is(.rt-quote, .rt-spoiler, .rt-details, .rt-embed, .rt-toc, .rt-notes)) {
		display: flow-root;
	}
	.rich-text.boxed > :global(.rt-hr) {
		width: auto;
		overflow: hidden;
	}
	.rt-infobox {
		box-sizing: border-box;
		width: 100%;
		padding: 0.35rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		font-family: var(--font-ui);
		font-size: 0.875rem;
		line-height: 1.45;
		overflow-wrap: anywhere;
	}
	.rich-text.boxed > .rt-infobox.side-right,
	.rich-text.boxed > .rt-infobox.side-left {
		width: 19rem;
		margin: 0.2rem 0 1rem 1.5rem;
		float: right;
		clear: right;
	}
	.rich-text.boxed > .rt-infobox.side-left {
		margin: 0.2rem 1.5rem 1rem 0;
		float: left;
		clear: left;
	}
	.rich-text.boxed > .rt-infobox.side-full {
		clear: both;
		margin-bottom: 1rem;
	}
	.rich-text.boxed > .rt-infobox:not(.side-full):not(:first-child) {
		margin-top: 0.9rem;
	}
	/* too narrow for text beside it: a phone, a column, a small panel */
	@container rich-text (max-width: 34rem) {
		.rich-text.boxed > .rt-infobox.side-right,
		.rich-text.boxed > .rt-infobox.side-left {
			float: none;
			width: 100%;
			margin: 0.6rem 0 1rem;
		}
	}
	.rt-infobox p {
		margin: 0;
	}
	.rt-ib-title {
		padding: 0.35rem 0.5rem;
		font-family: var(--font-display);
		font-size: 1.1rem;
		font-weight: 700;
		line-height: 1.25;
		text-align: center;
	}
	.rt-ib-section {
		margin-top: 0.35rem !important;
		padding: 0.25rem 0.5rem;
		background: color-mix(in srgb, var(--accent) 16%, var(--surface));
		font-weight: 700;
		text-align: center;
	}
	.rt-ib-band {
		margin-top: 0.35rem !important;
		padding: 0.25rem 0.5rem;
		background: var(--surface-2);
		text-align: center;
	}
	.rt-infobox summary {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		cursor: pointer;
		list-style: none;
	}
	.rt-infobox summary::-webkit-details-marker {
		display: none;
	}
	.rt-infobox summary:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.rt-ib-name {
		flex: 1;
		min-width: 0;
	}
	.rt-ib-toggle {
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		font-weight: 400;
		color: var(--link, var(--accent));
	}
	details[open] > summary > .rt-ib-toggle .when-closed,
	details:not([open]) > summary > .rt-ib-toggle .when-open {
		display: none;
	}
	.rt-ib-line {
		padding: 0.15rem 0.5rem;
		text-align: center;
	}
	.rt-ib-rows {
		width: 100%;
		border-collapse: collapse;
	}
	.rt-ib-rows th,
	.rt-ib-rows td {
		padding: 0.25rem 0.5rem;
		text-align: left;
		vertical-align: top;
		overflow-wrap: break-word;
	}
	.rt-ib-rows .long {
		overflow-wrap: anywhere;
	}
	.rt-ib-rows th[scope='row'] {
		width: 38%;
		font-weight: 700;
	}
	.rt-ib-rows.wide th[scope='row'] {
		width: auto;
	}
	.rt-ib-other {
		padding: 0.3rem 0.5rem;
	}
	.rt-infobox .rt-ib-other :global(.rt-img) {
		width: auto;
		padding: 0;
		border: 0;
	}
	.rt-ib-secret {
		gap: 0.2em;
		margin: 0.35rem 0;
		padding: 0.4rem 0.2rem;
	}
	.rt-ib-secret .rt-secret-title {
		padding: 0 0.5rem;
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
	/* a picture beside the text: a small frame, its caption underneath */
	.rt-img.align-left,
	.rt-img.align-right {
		box-sizing: border-box;
		width: 15rem;
		max-width: 100%;
		padding: 0.3rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.rt-img.align-left {
		align-self: flex-start;
	}
	.rt-img.align-right {
		align-self: flex-end;
	}
	.rt-img:is(.align-left, .align-right) figcaption {
		padding: 0 0.2rem 0.1rem;
		line-height: 1.4;
		text-align: left;
		color: var(--ink-2);
	}
	/* the text runs beside it, also inside a secret, callout, fold or spoiler */
	:is(.rt-secret, .rt-callout, .rt-details-body, .rt-spoiler-body):has(> .rt-img:is(.align-left, .align-right)) {
		display: flow-root;
	}
	:is(.rt-secret, .rt-callout, .rt-details-body, .rt-spoiler-body):has(> .rt-img:is(.align-left, .align-right)) > :global(* + *) {
		margin-top: 0.8em;
	}
	:is(.rich-text.boxed, .rt-secret, .rt-callout, .rt-details-body, .rt-spoiler-body) > .rt-img.align-left {
		float: left;
		clear: left;
		margin: 1.15em 1.25rem 0.75rem 0;
	}
	:is(.rich-text.boxed, .rt-secret, .rt-callout, .rt-details-body, .rt-spoiler-body) > .rt-img.align-right {
		float: right;
		clear: right;
		margin: 1.15em 0 0.75rem 1.25rem;
	}
	/* its top lines up with the text beside it, also when it comes first */
	.rich-text.boxed > .rt-img:is(.align-left, .align-right):first-child {
		margin-top: 0.3em;
	}
	.rich-text.boxed > .rt-img:is(.align-left, .align-right):first-child + :global(*) {
		margin-top: 0;
	}
	/* too narrow for text beside it */
	@container rich-text (max-width: 34rem) {
		:is(.rich-text.boxed, .rt-secret, .rt-callout, .rt-details-body, .rt-spoiler-body) > .rt-img:is(.align-left, .align-right):is(*, :first-child) {
			float: none;
			width: 100%;
			margin: 0.6rem 0 1rem;
		}
	}
	/* players: the frame is wide enough for the controls, and holds its place until the file's size is known */
	.rt-media:is(.align-left, .align-right) {
		width: 20rem;
	}
	.rt-media video,
	.rt-media audio {
		display: block;
		width: 100%;
		border-radius: var(--radius-sm);
	}
	.rt-media video {
		aspect-ratio: auto 16 / 9;
		max-height: 80vh;
		background: #000;
	}
	.rt-media.align-center {
		align-self: center;
		width: 100%;
		max-width: 40rem;
	}
	.rich-text.boxed .rt-media.align-center {
		margin-inline: auto;
	}
	.rt-media-title {
		margin: 0;
		font-family: var(--font-ui);
		font-size: 0.875rem;
		font-weight: 700;
		overflow-wrap: anywhere;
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
