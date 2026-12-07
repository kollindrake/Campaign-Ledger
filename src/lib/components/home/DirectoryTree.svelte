<script lang="ts">
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import type { DirectoryNode } from '#lib/home/view';
	import DirectoryTree from './DirectoryTree.svelte';

	let {
		nodes,
		style = 'tree',
		showCounts = true,
		showDescriptions = true,
		depth = 0,
		current = null
	}: { nodes: DirectoryNode[]; style?: string; showCounts?: boolean; showDescriptions?: boolean; depth?: number; current?: string | null } = $props();

	const base = $derived(`/c/${page.params.campaign}/w`);
	let open = $state<Record<string, boolean>>({});
	const isOpen = (n: DirectoryNode) => open[n.id] ?? (depth === 0 && style === 'tree');
</script>

{#if style === 'tiles' && depth === 0}
	<ul class="ledger-directory tiles">
		{#each nodes as n (n.id)}
			<li class="tile">
				<span class="icon" aria-hidden="true"><Icon name={n.icon} size="lg" /></span>
				<div class="tile-body">
					<p class="tile-title">
						<a href="{base}/{n.id}" class="stretched">{n.name}</a>
						{#if showCounts}<span class="count" aria-label="{n.total} entries">{n.total}</span>{/if}
						{#if n.gmOnly}<span class="chip gm gm-marker">GM only</span>{/if}
					</p>
					{#if showDescriptions && n.description}<p class="desc">{n.description}</p>{/if}
					{#if n.children.length}
						<p class="subs">{#each n.children as c, i (c.id)}{#if i}<span aria-hidden="true"> · </span>{/if}<a href="{base}/{c.id}">{c.name}</a>{/each}</p>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{:else}
	<ul class="ledger-directory tree" class:root={depth === 0} role={depth === 0 ? 'tree' : 'group'}>
		{#each nodes as n (n.id)}
			<li role="treeitem" aria-expanded={n.children.length ? isOpen(n) : undefined} aria-selected={current === n.id}>
				<div class="row" class:current={current === n.id}>
					{#if n.children.length}
						<button class="twisty" class:open={isOpen(n)} onclick={() => (open = { ...open, [n.id]: !isOpen(n) })} aria-label="{isOpen(n) ? 'Collapse' : 'Expand'} {n.name}">
							<Icon name="chevron-right" size="sm" />
						</button>
					{:else}
						<span class="twisty-gap"></span>
					{/if}
					<Icon name={n.icon} size="md" />
					<a href="{base}/{n.id}" aria-current={current === n.id ? 'page' : undefined}>{n.name}</a>
					{#if showCounts}<span class="count" aria-label="{n.total} entries">{n.total}</span>{/if}
					{#if n.gmOnly}<span class="chip gm gm-marker">GM only</span>{/if}
				</div>
				{#if showDescriptions && n.description && depth === 0}<p class="desc">{n.description}</p>{/if}
				{#if n.children.length && isOpen(n)}
					<DirectoryTree nodes={n.children} {style} {showCounts} showDescriptions={false} depth={depth + 1} {current} />
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: calc(0.9rem * var(--space, 1));
	}
	.tile {
		position: relative;
		display: flex;
		gap: 0.75rem;
		padding: 0.9rem 1rem;
		background: color-mix(in srgb, var(--surface) var(--card-opacity, 100%), transparent);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		transition: border-color 0.15s;
	}
	.tile:hover {
		border-color: var(--accent-rule);
	}
	.tile:focus-within {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	.icon {
		flex: none;
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: 50%;
		background: var(--accent-soft);
		color: var(--accent);
	}
	.tile-body {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.tile-title {
		font-family: var(--font-display);
		font-size: calc(1.1rem * var(--heading-scale, 1));
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		flex-wrap: wrap;
	}
	.tile-title a {
		color: var(--heading, var(--ink));
		text-decoration: none;
	}
	.tile-title a:focus-visible {
		outline: none;
	}
	.stretched::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.subs {
		position: relative;
		z-index: 1;
		font-size: 0.8125rem;
	}
	.desc {
		font-size: 0.875rem;
		color: var(--ink-2);
	}
	.count {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--ink-3);
		background: var(--surface-2);
		border-radius: 999px;
		padding: 0 0.45rem;
	}
	.tree:not(.root) {
		padding-left: 1.25rem;
		border-left: 1px solid var(--rule);
		margin-left: 0.7rem;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.2rem 0.3rem;
		border-radius: var(--radius-sm);
	}
	.row.current {
		background: var(--accent-soft);
	}
	.row a {
		text-decoration: none;
		color: var(--ink);
		font-weight: 600;
	}
	.row a:hover {
		text-decoration: underline;
	}
	.twisty,
	.twisty-gap {
		width: 1.6rem;
		height: 1.6rem;
		flex: none;
	}
	.twisty {
		display: grid;
		place-items: center;
		border: 0;
		background: none;
		border-radius: 4px;
		cursor: pointer;
		color: var(--ink-3);
		transition: transform 0.15s;
	}
	.twisty.open {
		transform: rotate(90deg);
	}
	.tree .desc {
		padding-left: 3.6rem;
		margin-bottom: 0.3rem;
	}
</style>
