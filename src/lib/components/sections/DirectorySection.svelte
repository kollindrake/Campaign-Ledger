<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import { formatDate } from '#lib/time';
	import type { EntryRef } from '#lib/types';

	interface CharRow {
		ref: EntryRef;
		title: string | null;
		player: string | null;
		playerAvatar?: { id: string; name: string; src: string } | null;
		summary: string;
	}
	interface SessRow {
		ref: EntryRef;
		number: number | null;
		playedOn: string | null;
	}

	let {
		id,
		title,
		characters,
		sessions,
		filter,
		collapsed,
		onToggle
	}: {
		id: string;
		title: string;
		characters?: CharRow[];
		sessions?: SessRow[];
		filter: string;
		collapsed: boolean;
		onToggle: () => void;
	} = $props();

	const needle = $derived(filter.trim().toLocaleLowerCase());
	const chars = $derived(
		(characters ?? []).filter((c) => !needle || c.ref.name.toLocaleLowerCase().includes(needle) || c.player?.toLocaleLowerCase().includes(needle))
	);
	const sess = $derived((sessions ?? []).filter((s) => !needle || s.ref.name.toLocaleLowerCase().includes(needle)));
	const total = $derived(characters ? characters.length : (sessions?.length ?? 0));
	const shown = $derived(characters ? chars.length : sess.length);
</script>

<section class="dir" aria-labelledby="{id}-h">
	<h2 id="{id}-h">
		<button class="toggle" aria-expanded={!collapsed} aria-controls="{id}-body" onclick={onToggle}>
			<span class="chev" class:open={!collapsed}><Icon name="chevron-right" size="md" /></span>
			<span class="t">{title}</span>
			<span class="count">{needle ? `${shown} of ${total}` : total}</span>
		</button>
	</h2>
	<div id="{id}-body" hidden={collapsed}>
		{#if characters}
			{#if chars.length}
				<ul class="rows">
					{#each chars as c (c.ref.id)}
						<li class="row">
							<span class="who">
								<EntryLink ref={c.ref} thumb thumbSize="md" />
								{#if c.title}<span class="sub">{c.title}</span>{/if}
							</span>
							<span class="owner">
								{#if c.player}
									<span class="label">Player</span> {#if c.playerAvatar}<UserAvatar user={c.playerAvatar} size={20} decorative />{/if} <span class="player">{c.player}</span>
								{:else}
									<span class="label">Player</span> <span class="none">none · GM character</span>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">{needle ? `No ${title.toLowerCase()} match “${filter.trim()}”.` : 'None yet.'}</p>
			{/if}
		{:else if sess.length}
			<ul class="rows">
				{#each sess as s (s.ref.id)}
					<li class="row">
						<span class="who">
							<span class="num" aria-hidden="true">{s.number ?? '–'}</span>
							<EntryLink ref={s.ref} label={s.number ? `Session ${s.number}: ${s.ref.name}` : s.ref.name} />
						</span>
						<span class="owner">
							{#if s.playedOn}<time datetime={s.playedOn}>{formatDate(s.playedOn)}</time>{/if}
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">{needle ? `No sessions match “${filter.trim()}”.` : 'No sessions logged.'}</p>
		{/if}
	</div>
</section>

<style>
	.dir {
		max-width: 48rem;
	}
	h2 {
		font-size: calc(1.2rem * var(--heading-scale, 1));
	}
	.toggle {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.25rem;
		background: none;
		border: 0;
		border-bottom: 2px solid var(--accent-rule);
		cursor: pointer;
		font: inherit;
		text-align: left;
	}
	.toggle:hover .t {
		color: var(--accent);
	}
	.chev {
		display: grid;
		transition: transform 0.15s;
		color: var(--ink-3);
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.count {
		margin-left: auto;
		font-family: var(--font-ui);
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	/* Owner sits in a fixed column right beside the name, not at the far edge,
	   so the eye can cross from character to player without losing the row. */
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		align-items: center;
		gap: 0.25rem 1rem;
		padding: calc(var(--row-pad, 0.6rem) * 0.67) 0.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.row:hover {
		background: var(--accent-soft);
	}
	.who {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		font-weight: 700;
	}
	.sub {
		font-weight: 400;
		font-size: 0.8125rem;
		color: var(--ink-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.owner {
		font-size: 0.9rem;
		min-width: 0;
	}
	.label {
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
		margin-right: 0.25rem;
	}
	.player {
		font-weight: 700;
	}
	.none {
		color: var(--ink-3);
	}
	.num {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.5rem;
		height: 2rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-family: var(--font-display);
		color: var(--ink-2);
	}
	time {
		color: var(--ink-2);
	}
	@media (max-width: 520px) {
		.row {
			grid-template-columns: minmax(0, 1fr);
		}
		.owner {
			padding-left: 3.1rem;
			margin-top: -0.35rem;
		}
		.sub {
			display: none;
		}
	}
</style>
