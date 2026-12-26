<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import Art from '#lib/components/Art.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LeftOpenLine from '#lib/components/session/LeftOpenLine.svelte';
	import { KINDS } from '#lib/nav';
	import { formatDate } from '#lib/time';
	import type { EntryRef, LeftOpenView } from '#lib/types';

	// The top of the dashboard on a phone: what someone reaches for at the
	// table, before the campaign's own homepage. Everything here was picked for
	// this viewer on the server.
	let {
		base,
		canCreate,
		hasCharacter,
		bookmarks,
		session,
		recent
	}: {
		base: string;
		canCreate: boolean;
		hasCharacter: boolean;
		bookmarks: EntryRef[];
		session: { ref: EntryRef; number: number; playedOn: string; summary: string; leftOpen: LeftOpenView | null } | null;
		recent: { ref: EntryRef; ago: string }[];
	} = $props();
	const href = (ref: EntryRef) => `${base}/e/${entryKey(ref)}`;
</script>

<div class="home">
	<ul class="actions">
		{#if canCreate}
			<li><a class="act main" href="{base}/new"><Icon name="pencil" size="nav" /><span>Write a note</span></a></li>
			<li><a class="act" href="{base}/new?kind=session"><Icon name="book-open" size="nav" /><span>Log a session</span></a></li>
		{:else if hasCharacter}
			<li><a class="act main" href="{base}/character"><Icon name="user" size="nav" /><span>My Character</span></a></li>
		{/if}
		<li><a class="act" href="{base}/maps"><Icon name="map" size="nav" /><span>Maps</span></a></li>
		{#if !canCreate}<li><a class="act" href="{base}/bookmarks"><Icon name="bookmark" size="nav" /><span>Bookmarks</span></a></li>{/if}
	</ul>

	{#if session}
		<section aria-labelledby="mh-session">
			<h2 id="mh-session">Last session</h2>
			<a class="session" href={href(session.ref)}>
				<strong>{session.ref.name}</strong>
				<small>#{session.number} · {formatDate(session.playedOn)}</small>
				{#if session.summary}<span>{session.summary}</span>{/if}
			</a>
			{#if session.leftOpen}<LeftOpenLine lo={session.leftOpen} compact />{/if}
		</section>
	{/if}

	{#if bookmarks.length}
		<section aria-labelledby="mh-marks">
			<h2 id="mh-marks">Bookmarks</h2>
			<ul class="marks">
				{#each bookmarks.slice(0, 12) as b (b.id)}
					<li><a href={href(b)}><Art art={b.image} picture={b.picture} crop="face" class="face" fallback={b.name} /><span>{b.name}</span></a></li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if recent.length}
		<section aria-labelledby="mh-recent">
			<h2 id="mh-recent">Recently changed</h2>
			<ul class="recent">
				{#each recent as r (r.ref.id)}
					<li>
						<a href={href(r.ref)}>
							<Icon name={KINDS[r.ref.kind].icon} size="md" />
							<span class="name">{r.ref.name}</span>
							{#if r.ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
							<small>{r.ago}</small>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.home {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.home {
			display: flex;
			flex-direction: column;
			gap: 1.4rem;
			margin-bottom: 1.75rem;
		}
		ul {
			list-style: none;
			margin: 0;
			padding: 0;
		}
		h2 {
			margin-bottom: 0.4rem;
			color: var(--ink-3);
			font: 600 0.875rem/1.3 var(--font-ui);
			letter-spacing: 0;
		}
		.actions {
			display: grid;
			grid-auto-flow: column;
			grid-auto-columns: minmax(0, 1fr);
			gap: 0.5rem;
		}
		.act {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 0.4rem;
			height: 4.25rem;
			border-radius: 12px;
			background: var(--surface);
			color: var(--ink);
			font-size: 0.875rem;
			font-weight: 600;
			line-height: 1.1;
			text-align: center;
			text-decoration: none;
		}
		.act :global(svg) {
			color: var(--accent);
		}
		.act.main {
			background: var(--button-bg, var(--accent-fill));
			color: var(--on-button, var(--on-accent));
		}
		.act.main :global(svg) {
			color: inherit;
		}
		.session + :global(*) {
			margin-top: 0.75rem;
		}
		.session {
			display: grid;
			gap: 0.15rem;
			padding: 0.1rem 0 0.1rem 0.9rem;
			border-left: 3px solid var(--accent);
			color: var(--ink);
			text-decoration: none;
		}
		.session strong {
			font: var(--heading-weight) calc(1.375rem * var(--heading-scale, 1)) / 1.2 var(--font-display);
		}
		.session span {
			color: var(--ink-2);
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow: hidden;
		}
		small {
			color: var(--ink-3);
			font-size: 0.8125rem;
		}
		.marks {
			display: flex;
			gap: 0.25rem;
			margin-inline: calc(-1 * var(--main-pad-x));
			padding-inline: calc(var(--main-pad-x) - 0.35rem);
			overflow-x: auto;
			scrollbar-width: none;
		}
		.marks a {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 0.35rem;
			width: 5rem;
			padding: 0.35rem 0.2rem;
			color: var(--ink);
			font-size: 0.8125rem;
			line-height: 1.2;
			text-align: center;
			text-decoration: none;
		}
		.marks span {
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow: hidden;
			max-width: 100%;
		}
		.marks :global(.face) {
			width: 3.5rem;
			height: 3.5rem;
			border-radius: 12px;
		}
		.recent {
			border-top: 1px solid var(--rule);
		}
		.recent a {
			display: flex;
			align-items: center;
			gap: 0.75rem;
			min-height: 3rem;
			border-bottom: 1px solid var(--rule);
			color: var(--ink);
			font-weight: 600;
			text-decoration: none;
		}
		.recent a > :global(svg) {
			flex: none;
			color: var(--accent);
		}
		.name {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.recent small {
			flex: none;
			margin-left: auto;
			font-weight: 400;
		}
	}
</style>
