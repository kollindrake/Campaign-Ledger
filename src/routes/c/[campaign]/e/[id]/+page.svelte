<script lang="ts">
	import { enhance } from '$app/forms';
	import Art from '#lib/components/Art.svelte';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import { KINDS } from '#lib/nav';

	let { data, form } = $props();
	const e = $derived(data.entry);
	const kind = $derived(KINDS[e.ref.kind]);
	const big = $derived(e.ref.kind === 'character' || e.ref.kind === 'location');
	const isPortrait = $derived(e.ref.image?.type === 'portrait');
	let status = $state('');
	let pending = $state(false);
</script>

<svelte:head><title>{e.ref.name} · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/c/{data.campaign.slug}">Dashboard</a>
	<span aria-hidden="true">/</span>
	<a href="/c/{data.campaign.slug}/k/{e.ref.kind}">{kind.label}</a>
</nav>

<article class="entry" class:big class:portrait={isPortrait}>
	<header class="head">
		{#if e.ref.image}
			<Art art={e.ref.image} label={isPortrait ? `Portrait of ${e.ref.name}` : ''} class="hero {isPortrait ? 'hero-portrait' : big ? 'hero-scene' : 'hero-emblem'}" />
		{/if}
		<div class="head-text">
			<p class="kicker">
				{kind.singular}
				{#if e.ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
			</p>
			<h1>{e.ref.name}</h1>
			<p class="summary">{e.summary}</p>
			<div class="tools">
				<form
					method="POST"
					action="?/bookmark"
					use:enhance={() => {
						pending = true;
						return async ({ result, update }) => {
							await update({ reset: false });
							pending = false;
							if (result.type === 'success') status = result.data?.bookmarked ? 'Bookmarked. Find it under Bookmarks.' : 'Bookmark removed.';
							else status = 'Could not save the bookmark. Try again.';
						};
					}}
				>
					<button class="btn" class:primary={e.bookmarked} aria-pressed={e.bookmarked} disabled={pending}>
						<Icon name={e.bookmarked ? 'bookmark-fill' : 'bookmark'} size={18} />
						{e.bookmarked ? 'Bookmarked' : 'Bookmark'}
					</button>
				</form>
				{#if e.isGm}
					<a class="btn" href="/c/{data.campaign.slug}/e/{e.ref.id}/edit">Edit entry</a>
					{#if e.hasMaps}
						<a class="btn" href="/c/{data.campaign.slug}/maps?pinEntry={encodeURIComponent(e.ref.id)}">
							<Icon name="pin" size={18} />
							Pin on map
						</a>
					{/if}
				{/if}
				<span class="edited">Edited {e.updatedLabel}{e.editor ? ` by ${e.editor}` : ''}</span>
			</div>
			<p class="status" role="status">{status || (form?.bookmarked !== undefined && !status ? (form.bookmarked ? 'Bookmarked.' : 'Bookmark removed.') : '')}</p>
		</div>
	</header>

	<div class="cols">
		<div class="main">
			{#if e.facts.length || e.eventDates.length}
				<dl class="facts">
					{#each e.facts as f}
						<div>
							<dt>{f.label}</dt>
							<dd>{#if f.ref}<EntryLink ref={f.ref} thumb />{:else}{f.value}{/if}</dd>
						</div>
					{/each}
					{#each e.eventDates as d}
						<div>
							<dt><EntryLink ref={d.calendar} /></dt>
							<dd>{d.date} · {d.weekday}</dd>
						</div>
					{/each}
				</dl>
			{/if}

			<div class="lore body">
				<RichText body={e.body} />
			</div>

			{#if e.gmNote}
				<aside class="gm-note" aria-label="GM note">
					<p class="kicker"><Icon name="eye-off" size={16} /> GM note · players never see this</p>
					<p>{e.gmNote}</p>
				</aside>
			{/if}
		</div>

		<div class="side">
			{#if e.mapPins.length}
				<section aria-labelledby="map-h">
					<SectionHeading id="map-h" level={3} title="On the map" count={e.mapPins.length} />
					<ul class="mini">
						{#each e.mapPins as pin (`${pin.mapId}:${pin.pinId}`)}
							<li>
								<a class="map-link" href="/c/{data.campaign.slug}/maps?map={encodeURIComponent(pin.mapId)}&pin={encodeURIComponent(pin.pinId)}">
									<Icon name="pin" size={16} />
									<span class="map-link-text">
										<span class="map-name">{pin.mapName}</span>
										{#if pin.label && pin.label !== e.ref.name}
											<span class="pin-sub">{pin.label}</span>
										{/if}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if e.people.length}
				<section aria-labelledby="people-h">
					<SectionHeading id="people-h" level={3} title={e.ref.kind === 'faction' ? 'Members' : 'People here'} count={e.people.length} />
					<ul class="mini">
						{#each e.people as p (p.id)}<li><EntryLink ref={p} thumb thumbSize="md" /></li>{/each}
					</ul>
				</section>
			{/if}
			<section aria-labelledby="back-h">
				<SectionHeading id="back-h" level={3} title="Mentioned in" count={e.backlinks.length} />
				{#if e.backlinks.length}
					<ul class="mini">
						{#each e.backlinks as b (b.id)}<li><EntryLink ref={b} thumb /></li>{/each}
					</ul>
				{:else}
					<p class="empty">No other entry mentions this yet.</p>
				{/if}
			</section>
		</div>
	</div>
</article>

<style>
	.crumbs {
		display: flex;
		gap: 0.5rem;
		font-size: 0.875rem;
		color: var(--ink-3);
		margin-bottom: 1rem;
	}
	.entry {
		max-width: 72rem;
	}
	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 1.5rem;
		align-items: end;
		padding-bottom: 1.25rem;
		border-bottom: 1px solid var(--rule);
	}
	.head :global(.hero) {
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.head :global(.hero-emblem) {
		width: 6rem;
		height: 6rem;
	}
	.head :global(.hero-portrait) {
		width: clamp(9rem, 22vw, 15rem);
		aspect-ratio: 1;
	}
	.big:not(.portrait) .head {
		grid-template-columns: minmax(0, 1fr);
	}
	.head :global(.hero-scene) {
		width: 100%;
		aspect-ratio: 16 / 6;
	}
	.head-text {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
	}
	.kicker {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	h1 {
		font-size: clamp(2rem, 4vw, 3rem);
	}
	.summary {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.15rem;
		color: var(--ink-2);
		max-width: var(--measure);
	}
	.tools {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.35rem;
	}
	.edited {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.status {
		font-size: 0.875rem;
		color: var(--ink-2);
		min-height: 1.3em;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: 2.5rem;
		margin-top: 1.5rem;
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		min-width: 0;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 0.25rem 1.5rem;
		margin: 0;
		padding: 0.9rem 1rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		max-width: var(--measure);
	}
	.facts div {
		padding: 0.3rem 0;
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
	.gm-note {
		max-width: var(--measure);
		padding: 0.9rem 1rem;
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
	}
	.gm-note .kicker {
		color: var(--hidden);
		margin-bottom: 0.3rem;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}
	.mini {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.mini li {
		padding: 0.35rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.map-link {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 100%;
	}
	.map-link :global(svg) {
		flex: none;
		color: var(--accent);
	}
	.map-link-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.map-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pin-sub {
		font-size: 0.8125rem;
		color: var(--ink-3);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@media (max-width: 900px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 600px) {
		.head {
			grid-template-columns: minmax(0, 1fr);
		}
		.head :global(.hero-portrait) {
			width: 9rem;
		}
	}
</style>
