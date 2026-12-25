<script lang="ts">
	import { uploadUrl } from '#lib/entry-figure';
	import { linkBase, uploadSlug } from '#lib/site-links';
	import { page } from '$app/state';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import LeftOpenLine from '#lib/components/session/LeftOpenLine.svelte';
	import { formatDate } from '#lib/time';
	import { getThemeContext } from '#lib/theme-context';
	import type { ResolvedBlock } from '#lib/home/view';
	import type { SceneArt } from '#lib/types';
	import CalendarWidget from './CalendarWidget.svelte';
	import CardGrid from './CardGrid.svelte';
	import DirectoryTree from './DirectoryTree.svelte';
	import EntryCard from './EntryCard.svelte';
	import HomeBanner from './HomeBanner.svelte';
	import MapWidget from './MapWidget.svelte';
	import TimelineWidget from './TimelineWidget.svelte';

	// One homepage block, by type. Each type's data was resolved on the server
	// for this viewer (see #lib/server/homepage).
	let { block, cover, bleed = false }: { block: ResolvedBlock; cover: SceneArt; bleed?: boolean } = $props();

	const v = $derived(block.view);
	const theme = getThemeContext();
	const slug = $derived(uploadSlug(page) ?? '');
	const base = $derived(linkBase(page) ?? '');
	const logoUrl = $derived(theme.banner.logo ? uploadUrl(slug, theme.banner.logo) : null);
	const label = $derived(block.title || block.type);

	let playing = $state(false);
	let lightbox = $state<HTMLDialogElement>();
	let shown = $state(0);
</script>

{#if v.type === 'banner'}
	<HomeBanner banner={theme.banner} {cover} {slug} name={v.name} subtitle={v.subtitle} author={v.author} date={v.date} intro={v.intro} buttons={v.buttons} showLogo={v.showLogo} titleSize={v.titleSize} {bleed} />
{:else if v.type === 'campaignHeader'}
	<header class="ledger-home-header head-{v.align}">
		{#if v.showLogo && logoUrl}<img class="logo" src={logoUrl} alt="" />{/if}
		{#if v.date}<p class="kicker"><Icon name="calendar-days" size="sm" /> {v.date}</p>{/if}
		<h1 id="campaign-title">{v.name}</h1>
		{#if v.subtitle}<p class="subtitle">{v.subtitle}</p>{/if}
		{#if v.author}<p class="author">{v.author}</p>{/if}
	</header>
{:else if v.type === 'introduction'}
	<div class="lore intro" class:drop={v.dropCap} class:lead={v.lead}><RichText body={v.body} /></div>
{:else if v.type === 'richText'}
	<div class="lore" class:full={v.measure === 'full'}><RichText body={v.body} /></div>
{:else if v.type === 'heading'}
	<div class="heading-block h-{v.align} orn-{v.ornament}">
		<svelte:element this={v.level === 3 ? 'h3' : 'h2'} id="{block.id}-heading" class="hb-title">{v.text}</svelte:element>
		{#if v.subtitle}<p class="hb-sub">{v.subtitle}</p>{/if}
	</div>
{:else if v.type === 'quote'}
	<figure class="quote q-{v.style}">
		<blockquote><p>{v.text}</p></blockquote>
		{#if v.cite}<figcaption>— {v.cite}</figcaption>{/if}
	</figure>
{:else if v.type === 'callout'}
	<aside class="callout tone-{v.tone}" aria-label={v.heading || 'Note'}>
		{#if v.heading}<p class="callout-title">{v.heading}</p>{/if}
		<RichText body={v.body} />
	</aside>
{:else if v.type === 'divider'}
	{#if v.style === 'ornament'}
		<div class="divider ornament" role="separator"><span aria-hidden="true">❖</span></div>
	{:else}
		<hr class="divider d-{v.style}" />
	{/if}
{:else if v.type === 'spoiler'}
	<RichText body={[{ t: 'spoiler', label: v.label, blocks: v.body }]} />
{:else if v.type === 'collapsible'}
	<RichText body={[{ t: 'details', summary: v.summary, open: v.open, blocks: v.body }]} />
{:else if v.type === 'worldPrimer'}
	<div class="ledger-primer primer">
		{#if v.intro}<p class="primer-intro">{v.intro}</p>{/if}
		{#if v.lead}
			<EntryCard card={v.lead} variant="horizontal" excerpt={v.lead.excerpt} />
		{/if}
		{#if v.items.length}
			<ul class="primer-grid" style="--cols:{v.columns}" aria-label="Recommended reading">
				{#each v.items as c (c.ref.id)}<li><EntryCard card={c} variant={v.variant} /></li>{/each}
			</ul>
		{/if}
		{#if !v.lead && !v.items.length}<p class="empty">No recommended reading yet.</p>{/if}
	</div>
{:else if v.type === 'featuredEntry'}
	{#if v.card}
		<EntryCard card={v.card} variant={v.variant} excerpt={v.excerpt} headingLevel={2} />
	{:else}
		<p class="empty">Pick an entry to feature.</p>
	{/if}
{:else if v.type === 'entryGallery' || v.type === 'entryList' || v.type === 'characterPortraits' || v.type === 'recentUpdated' || v.type === 'recentCreated' || v.type === 'relatedEntries'}
	<CardGrid page={v.page} variant={v.variant} columns={v.type === 'entryList' || v.type === 'relatedEntries' ? 1 : v.columns} blockId={block.id} {label} />
{:else if v.type === 'entryDirectory'}
	<div class="entry-dir">
		{#each v.groups as g (g.kind)}
			<section aria-labelledby="{block.id}-{g.kind}">
				<h3 id="{block.id}-{g.kind}" class="group-title">{g.label} <span class="n">{g.page.total}</span></h3>
				<CardGrid page={g.page} variant="text" columns={2} blockId={block.id} kind={g.kind} label={g.label} />
			</section>
		{:else}
			<p class="empty">No entries yet.</p>
		{/each}
	</div>
{:else if v.type === 'worldDirectory'}
	{#if v.enabled && v.nodes.length}
		<DirectoryTree nodes={v.nodes} style={v.style} showCounts={v.showCounts} showDescriptions={v.showDescriptions} />
		<a class="all-link" href="{base}/w">{v.title.toLocaleLowerCase().startsWith('the ') ? `Browse ${v.title}` : `Browse the ${v.title.toLocaleLowerCase()}`} →</a>
	{:else}
		<p class="empty">The world directory is not set up yet.</p>
	{/if}
{:else if v.type === 'randomEntry'}
	<div class="random">
		{#if v.preview}<EntryCard card={v.preview} variant="compact" />{/if}
		{#if v.pool}
			<a class="btn primary" href={v.href} data-sveltekit-preload-data="off" data-sveltekit-reload><Icon name="dices" size="md" />{v.label}</a>
			<p class="hint">From {v.pool} entr{v.pool === 1 ? 'y' : 'ies'} you can see.</p>
		{:else}
			<p class="empty">No entries match yet.</p>
		{/if}
	</div>
{:else if v.type === 'image'}
	{#if v.url}
		<figure class="image">
			{#if v.href}
				<a href={v.href}><img src={v.url} alt={v.alt} loading="lazy" decoding="async" style:height={v.height ? `${v.height}px` : undefined} style:object-position={v.focus} class:cropped={v.height > 0} /></a>
			{:else}
				<img src={v.url} alt={v.alt} loading="lazy" decoding="async" style:height={v.height ? `${v.height}px` : undefined} style:object-position={v.focus} class:cropped={v.height > 0} />
			{/if}
			{#if v.caption}<figcaption>{v.caption}</figcaption>{/if}
		</figure>
	{:else}
		<p class="empty">No image uploaded yet.</p>
	{/if}
{:else if v.type === 'imageGallery'}
	{#if v.images.length}
		<ul class="gallery shape-{v.shape}" style="--cols:{v.columns}">
			{#each v.images as img, i (img.url + i)}
				<li>
					<button class="thumb" onclick={() => ((shown = i), lightbox?.showModal())} aria-label="Enlarge {img.alt || img.caption || `image ${i + 1}`}">
						<img src={img.url} alt={img.alt} loading="lazy" decoding="async" />
					</button>
					{#if img.caption}<p class="cap">{img.caption}</p>{/if}
				</li>
			{/each}
		</ul>
		<dialog bind:this={lightbox} class="lightbox" aria-label="Image viewer" onclick={(e) => e.target === lightbox && lightbox?.close()}>
			{#if v.images[shown]}
				<figure>
					<img src={v.images[shown].url} alt={v.images[shown].alt} />
					<figcaption>{v.images[shown].caption} <span class="n">{shown + 1} / {v.images.length}</span></figcaption>
				</figure>
			{/if}
			<div class="lb-bar">
				<button class="btn" onclick={() => (shown = (shown - 1 + v.images.length) % v.images.length)} aria-label="Previous image">←</button>
				<button class="btn" onclick={() => (shown = (shown + 1) % v.images.length)} aria-label="Next image">→</button>
				<button class="btn" onclick={() => lightbox?.close()}>Close</button>
			</div>
		</dialog>
	{:else}
		<p class="empty">No images yet.</p>
	{/if}
{:else if v.type === 'map'}
	<MapWidget url={v.url} alt={v.alt} mode={v.mode} height={v.height} href={v.href} markers={v.markers} title={label} />
{:else if v.type === 'audio'}
	{#if v.url}
		<div class="audio">
			{#if v.description}<p>{v.description}</p>{/if}
			<audio controls preload="none" loop={v.loop} src={v.url}><a href={v.url}>Download the audio</a></audio>
		</div>
	{:else}
		<p class="empty">Add an https link to an audio file.</p>
	{/if}
{:else if v.type === 'video'}
	{#if v.embed}
		<figure class="video" style="aspect-ratio:{v.aspect}">
			{#if playing}
				<iframe
					src={v.embed}
					title={label}
					loading="lazy"
					allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
					referrerpolicy="strict-origin-when-cross-origin"
					sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
				></iframe>
			{:else}
				<button class="play" onclick={() => (playing = true)}>
					<span class="play-icon" aria-hidden="true">▶</span>
					<span>Play video</span>
					<span class="small">Loads from {v.provider === 'vimeo' ? 'Vimeo' : 'YouTube (privacy-enhanced mode)'}</span>
				</button>
			{/if}
		</figure>
		{#if v.caption}<p class="hint">{v.caption}</p>{/if}
	{:else}
		<p class="empty">Add a YouTube or Vimeo link.</p>
	{/if}
{:else if v.type === 'logo'}
	<figure class="logo-block lb-{v.align} ls-{v.size}">
		{#if logoUrl}<img src={logoUrl} alt="{page.data.campaign?.name ?? page.data.site?.name ?? 'Campaign'} logo" />{:else}<p class="empty">Upload a logo in Theme → Branding.</p>{/if}
		{#if v.caption}<figcaption>{v.caption}</figcaption>{/if}
	</figure>
{:else if v.type === 'calendar'}
	{#if v.cal}
		<CalendarWidget cal={v.cal} showMonth={v.showMonth} id={block.id} />
	{:else}
		<p class="empty">No calendar yet.</p>
	{/if}
{:else if v.type === 'timeline'}
	<TimelineWidget era={v.era} calendarName={v.calendarName} items={v.items} orientation={v.orientation} href={v.href} />
{:else if v.type === 'upcomingEvents'}
	{#if v.rows.length}
		<ul class="rows">
			{#each v.rows as r (r.ref.id)}<li><EntryLink ref={r.ref} /><span class="when">{r.date}{r.date ? ' · ' : ''}{r.relative}</span></li>{/each}
		</ul>
	{:else}
		<p class="empty">Nothing scheduled.</p>
	{/if}
{:else if v.type === 'recentSessions'}
	{#if v.rows.length}
		<ul class="rows">
			{#each v.rows as r (r.ref.id)}
				<li>
					<span class="sess"><span class="num">#{r.number}</span><EntryLink ref={r.ref} /></span>
					{#if r.playedOn}<span class="when">Played {formatDate(r.playedOn)}</span>{/if}
					{#if v.showSummary && r.summary}<span class="sum">{r.summary}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No sessions logged yet.</p>
	{/if}
{:else if v.type === 'previouslyOn'}
	{#if v.session}
		<div class="prev">
			<p class="kicker">Session #{v.session.number} · {formatDate(v.session.playedOn)}</p>
			<p class="prev-title"><EntryLink ref={v.session.ref} /></p>
			<p>{v.session.summary}</p>
			{#if v.session.leftOpen}<LeftOpenLine lo={v.session.leftOpen} compact />{/if}
		</div>
	{:else}
		<p class="empty">No session has been played yet.</p>
	{/if}
{:else if v.type === 'statistics'}
	<ul class="ledger-widget stats s-{v.style}">
		{#each v.stats as st (st.label)}
			<li>
				{#if st.href && st.count}<a href={st.href} class="stretched-stat"><span class="num">{st.count}</span><span class="lab">{st.label}</span></a>
				{:else}<span class="num">{st.count}</span><span class="lab">{st.label}</span>{/if}
			</li>
		{/each}
	</ul>
{:else if v.type === 'quickLinks'}
	{#if v.links.length}
		<ul class="links l-{v.style}">
			{#each v.links as l (l.href + l.label)}
				<li>
					<a class={v.style === 'buttons' ? `btn ${l.style === 'primary' ? 'primary' : ''}` : 'ql'} href={l.href} rel={l.external ? 'noopener noreferrer' : undefined} target={l.external ? '_blank' : undefined}>
						<Icon name={l.icon} size="md" /><span>{l.label}</span>{#if l.external}<span class="visually-hidden"> (opens in a new tab)</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No links yet.</p>
	{/if}
{:else if v.type === 'tableOfContents'}
	{#if v.items.length}
		<nav aria-label={label}>
			<ul class="toc t-{v.style}">{#each v.items as it (it.id)}<li><a href="#{it.id}-h">{it.title}</a></li>{/each}</ul>
		</nav>
	{:else}
		<p class="empty">No titled sections yet.</p>
	{/if}
{/if}

<style>
	.ledger-home-header {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		padding: calc(1rem * var(--space, 1)) 0;
	}
	.head-center {
		align-items: center;
		text-align: center;
	}
	.ledger-home-header h1 {
		font-size: calc(clamp(2rem, 4.4vw, 3.2rem) * var(--heading-scale, 1));
	}
	.ledger-home-header .kicker {
		display: flex;
		gap: 0.3rem;
		align-items: center;
	}
	.subtitle {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.2rem;
		color: var(--ink-2);
	}
	.author {
		font-size: 0.875rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	.logo {
		max-height: 5rem;
		max-width: 12rem;
		object-fit: contain;
	}
	.intro.lead :global(.rt-p:first-child) {
		font-size: 1.15em;
	}
	.intro.drop :global(.rt-p:first-child::first-letter) {
		float: left;
		font-family: var(--font-display);
		font-size: 3.4em;
		line-height: 0.85;
		padding: 0.08em 0.1em 0 0;
		color: var(--primary, var(--accent));
		font-weight: 700;
	}
	.full {
		max-width: none;
	}
	.heading-block {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.h-center {
		align-items: center;
		text-align: center;
	}
	.hb-title {
		font-size: calc(clamp(1.5rem, 2.6vw, 2rem) * var(--heading-scale, 1));
	}
	h3.hb-title {
		font-size: calc(1.3rem * var(--heading-scale, 1));
	}
	.hb-sub {
		color: var(--ink-3);
	}
	.orn-rule {
		padding-bottom: 0.5rem;
		border-bottom: 2px solid var(--accent-rule);
	}
	.orn-flourish .hb-title {
		display: flex;
		align-items: center;
		gap: 0.8rem;
	}
	.orn-flourish .hb-title::before,
	.orn-flourish .hb-title::after {
		content: '';
		flex: 1;
		min-width: 1.5rem;
		height: 1px;
		background: linear-gradient(to right, transparent, var(--primary, var(--accent)), transparent);
	}
	.quote {
		margin: 0;
	}
	.quote blockquote {
		margin: 0;
		font-family: var(--font-lore);
		font-style: italic;
	}
	.q-large blockquote {
		font-family: var(--font-display);
		font-size: clamp(1.3rem, 2.4vw, 1.8rem);
		line-height: 1.35;
		text-align: center;
		color: var(--heading, var(--ink));
	}
	.q-large figcaption {
		text-align: center;
	}
	.q-framed {
		padding: 1rem 1.25rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-left: 4px solid var(--primary, var(--accent));
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.quote figcaption {
		margin-top: 0.5rem;
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.callout {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.9rem 1.1rem;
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
	.callout-title {
		font-weight: 700;
	}
	.divider {
		border: 0;
		margin: 0;
	}
	.d-line {
		border-top: var(--border-w, 1px) solid var(--rule-strong);
	}
	.d-double {
		border-top: 3px double var(--rule-strong);
	}
	.d-space {
		height: 1.5rem;
	}
	.ornament {
		display: flex;
		align-items: center;
		gap: 1rem;
		color: var(--primary, var(--accent));
	}
	.ornament::before,
	.ornament::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--rule-strong);
	}
	.primer {
		display: flex;
		flex-direction: column;
		gap: calc(1rem * var(--space, 1));
	}
	.primer-intro {
		color: var(--ink-2);
		font-family: var(--font-lore);
	}
	.primer-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		gap: calc(0.9rem * var(--space, 1));
	}
	.primer-grid > li {
		display: flex;
	}
	.primer-grid > li > :global(*) {
		flex: 1;
	}
	@container block (max-width: 640px) {
		.primer-grid {
			grid-template-columns: repeat(min(var(--cols), 2), minmax(0, 1fr));
		}
	}
	@container block (max-width: 400px) {
		.primer-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.entry-dir {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: 1.25rem 2rem;
	}
	.group-title {
		font-size: calc(1.05rem * var(--heading-scale, 1));
		margin-bottom: 0.3rem;
	}
	.n {
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.all-link {
		display: inline-block;
		margin-top: 0.75rem;
		font-weight: 700;
	}
	.random {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		align-items: flex-start;
	}
	.random > :global(.ledger-entry-card) {
		align-self: stretch;
	}
	.hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.image {
		margin: 0;
	}
	.image img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: var(--radius-sm);
	}
	.image img.cropped {
		object-fit: cover;
	}
	.image figcaption,
	.cap {
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin-top: 0.35rem;
	}
	.gallery {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		gap: 0.6rem;
	}
	@container block (max-width: 520px) {
		.gallery {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	.thumb {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: var(--surface-2);
		border-radius: var(--radius-sm);
		overflow: hidden;
		cursor: zoom-in;
	}
	.thumb img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.3s;
	}
	.thumb:hover img {
		transform: scale(1.04);
	}
	.shape-square .thumb {
		aspect-ratio: 1;
	}
	.shape-wide .thumb {
		aspect-ratio: 16 / 9;
	}
	.lightbox {
		max-width: min(92vw, 1400px);
		max-height: 92vh;
		padding: 0.75rem;
		border: 0;
		border-radius: var(--radius);
		background: #111;
		color: #eee;
	}
	.lightbox::backdrop {
		background: rgb(0 0 0 / 0.8);
	}
	.lightbox figure {
		margin: 0;
	}
	.lightbox img {
		max-width: 100%;
		max-height: 78vh;
		display: block;
		margin: 0 auto;
	}
	.lightbox figcaption {
		margin-top: 0.4rem;
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.lb-bar {
		display: flex;
		gap: 0.5rem;
		justify-content: flex-end;
		margin-top: 0.5rem;
	}
	.audio {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.audio audio {
		width: 100%;
	}
	.video {
		margin: 0;
		position: relative;
		border-radius: var(--radius-sm);
		overflow: hidden;
		background: #111;
	}
	.video iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
	}
	.play {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		width: 100%;
		border: 0;
		background: radial-gradient(circle, #2a2730, #0d0c10);
		color: #fff;
		font-weight: 700;
		cursor: pointer;
	}
	.play-icon {
		display: grid;
		place-items: center;
		width: 4rem;
		height: 4rem;
		border-radius: 50%;
		background: var(--button-bg, var(--accent));
		font-size: 1.5rem;
	}
	.play .small {
		font-size: 0.75rem;
		font-weight: 400;
		opacity: 0.8;
	}
	.logo-block {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.lb-center {
		align-items: center;
	}
	.lb-right {
		align-items: flex-end;
	}
	.logo-block img {
		object-fit: contain;
	}
	.ls-small img {
		max-height: 4rem;
	}
	.ls-medium img {
		max-height: 7rem;
	}
	.ls-large img {
		max-height: 11rem;
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.rows li {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: var(--row-pad, 0.6rem) 0;
		border-bottom: 1px solid var(--rule);
	}
	.rows li:last-child {
		border-bottom: 0;
	}
	.when {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.sess {
		display: flex;
		gap: 0.4rem;
		align-items: baseline;
	}
	.num {
		font-weight: 700;
		color: var(--ink-3);
	}
	.sum {
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.prev {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.prev-title {
		font-family: var(--font-display);
		font-size: calc(1.25rem * var(--heading-scale, 1));
	}
	.stats {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
		gap: 0.6rem;
	}
	.stats li {
		position: relative;
		display: flex;
		flex-direction: column;
		padding: 0.7rem 0.8rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.stats a {
		display: flex;
		flex-direction: column;
		text-decoration: none;
		color: inherit;
	}
	.stats a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.stats li:hover {
		background: var(--accent-soft);
	}
	.stats .num {
		font-family: var(--font-display);
		font-size: 1.7rem;
		line-height: 1.1;
		color: var(--primary, var(--accent));
	}
	.stats .lab {
		font-size: 0.8125rem;
		font-weight: 700;
		color: var(--ink-2);
	}
	.s-inline {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1.2rem;
	}
	.s-inline li {
		background: none;
		padding: 0;
	}
	.s-inline a,
	.s-inline li {
		flex-direction: row;
		align-items: baseline;
		gap: 0.35rem;
	}
	.s-inline .num {
		font-size: 1.15rem;
	}
	.links {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.l-tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
		gap: 0.5rem;
	}
	.l-tiles .ql {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.7rem 0.8rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule);
		background: var(--surface);
		text-decoration: none;
		font-weight: 700;
		color: var(--ink);
	}
	.l-tiles .ql:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	.l-buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.l-list li {
		border-bottom: 1px solid var(--rule);
	}
	.l-list .ql {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0;
	}
	.toc {
		margin: 0;
		padding-left: 1.2rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.t-inline {
		list-style: none;
		padding: 0;
		flex-direction: row;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
	}
</style>
