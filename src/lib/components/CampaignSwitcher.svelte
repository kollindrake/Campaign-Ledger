<script lang="ts">
	import { LAYOUT_LABELS } from '#lib/nav';
	import type { LayoutId, SceneArt } from '#lib/types';
	import Art from './Art.svelte';
	import Icon from './Icon.svelte';

	interface CampaignSummary {
		slug: string;
		name: string;
		tagline: string;
		cover: SceneArt;
		layout: LayoutId;
	}

	let { campaigns, current }: { campaigns: CampaignSummary[]; current: string } = $props();

	let open = $state(false);
	let root: HTMLDivElement;
	let button: HTMLButtonElement;

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			open = false;
			button.focus();
		}
	}
	function onDocClick(e: MouseEvent) {
		if (open && !root.contains(e.target as Node)) open = false;
	}
</script>

<svelte:document onclick={onDocClick} />

<div class="switcher" bind:this={root} onkeydown={onKey} role="presentation">
	<button
		bind:this={button}
		class="trigger"
		aria-expanded={open}
		aria-controls="campaign-list"
		onclick={() => (open = !open)}
	>
		<Icon name="swap" size={18} />
		<span class="trigger-label">Switch campaign</span>
		<span class="n">{campaigns.length}</span>
	</button>
	{#if open}
		<ul id="campaign-list" class="list panel" aria-label="Your campaigns">
			{#each campaigns as c (c.slug)}
				<li>
					<a href="/c/{c.slug}" aria-current={c.slug === current ? 'page' : undefined} onclick={() => (open = false)}>
						<Art art={c.cover} class="cover" />
						<span class="text">
							<span class="name">{c.name}</span>
							<span class="meta">{LAYOUT_LABELS[c.layout]} layout · {c.tagline}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.switcher {
		position: relative;
	}
	.trigger {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-height: 2.5rem;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		cursor: pointer;
		font-weight: 700;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.trigger:hover {
		border-color: var(--accent);
		color: var(--ink);
	}
	.trigger-label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.n {
		margin-left: auto;
		flex: none;
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.list {
		position: absolute;
		z-index: 30;
		left: 0;
		right: 0;
		top: calc(100% + 0.35rem);
		margin: 0;
		padding: 0.35rem;
		list-style: none;
		max-height: min(22rem, 60dvh);
		overflow-y: auto;
	}
	.list a {
		display: flex;
		gap: 0.65rem;
		align-items: flex-start;
		padding: 0.5rem;
		border-radius: var(--radius-sm);
		text-decoration: none;
		color: var(--ink);
		min-width: 0;
	}
	.list a:hover {
		background: var(--surface-2);
	}
	.list a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.list :global(.cover) {
		flex: none;
		width: 3.25rem;
		height: 2.25rem;
		border-radius: 5px;
		margin-top: 0.1rem;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}
	.name {
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 0.78rem;
		color: var(--ink-3);
		line-height: 1.3;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
