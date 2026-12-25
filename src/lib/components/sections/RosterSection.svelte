<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import Art from '#lib/components/Art.svelte';
	import UserAvatar from '#lib/components/avatar/UserAvatar.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import { page } from '$app/state';
	import type { EntryRef } from '#lib/types';

	let { id, title, roster }: { id: string; title: string; roster: { ref: EntryRef; title: string | null; player?: { id: string; name: string; src: string } | null }[] } = $props();
</script>

<section class="roster ledger-roster" aria-labelledby="{id}-h">
	<SectionHeading id="{id}-h" {title} count={roster.length} />
	{#if roster.length}
		<ul class="grid">
			{#each roster as r (r.ref.id)}
				<li>
					<a class="card ledger-card ledger-roster-card" href="/c/{page.params.campaign}/e/{entryKey(r.ref)}">
						<span class="portrait">
							<Art art={r.ref.image} picture={r.ref.picture} crop="face" class="face" fallback={r.ref.name} />
							<!-- the player's account avatar, kept apart from the character's portrait -->
							{#if r.player}<span class="player" title="Played by {r.player.name}"><UserAvatar user={r.player} size={30} decorative /><span class="visually-hidden">Played by {r.player.name}</span></span>{/if}
						</span>
						<span class="name">{r.ref.name}</span>
						{#if r.title}<span class="role">{r.title}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No characters on the roster.</p>
	{/if}
</section>

<style>
	.roster {
		container-type: inline-size;
	}
	.grid {
		list-style: none;
		margin: 0.75rem 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}
	@container (min-width: 34rem) {
		.grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@container (min-width: 78rem) {
		.grid {
			grid-template-columns: repeat(8, minmax(0, 1fr));
		}
	}
	.card {
		display: flex;
		flex-direction: column;
		height: 100%;
		text-decoration: none;
		color: var(--ink);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--surface);
		box-shadow: 0 0 0 var(--border-w, 1px) var(--rule);
		transition: box-shadow 0.12s, transform 0.12s;
	}
	.card:hover {
		box-shadow: 0 0 0 2px var(--accent);
		transform: translateY(-2px);
	}
	.portrait {
		position: relative;
		display: block;
	}
	.player {
		position: absolute;
		right: 0.4rem;
		bottom: 0.4rem;
		display: flex;
		padding: 2px;
		border-radius: 50%;
		background: var(--surface);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}
	.card :global(.face) {
		aspect-ratio: 1;
		width: 100%;
	}
	.name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.05rem;
		line-height: 1.2;
		padding: 0.55rem 0.65rem 0;
	}
	.role {
		font-size: 0.8125rem;
		color: var(--ink-3);
		padding: 0.1rem 0.65rem 0.6rem;
	}
</style>
