<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import type { SidebarEntry, SidebarFolder } from '#lib/server/directory';

	// The World section of the sidebar: the directories set up in Directory
	// Manager, in their hand order, sub-directories before entries, entries A
	// to Z. Which directories are open is remembered in this browser.
	let {
		tree,
		base,
		storageKey,
		idPrefix
	}: {
		tree: { folders: SidebarFolder[]; loose: SidebarEntry[] };
		base: string;
		storageKey: string;
		idPrefix: string;
	} = $props();

	let open = $state<Record<string, boolean>>({});
	onMount(() => {
		try {
			open = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {};
		} catch {
			/* storage unavailable: everything starts closed */
		}
	});
	function toggle(id: string, now: boolean) {
		open = { ...open, [id]: !now };
		try {
			localStorage.setItem(storageKey, JSON.stringify(open));
		} catch {
			/* storage unavailable */
		}
	}

	const path = $derived(page.url.pathname);
	const currentEntry = $derived(path.match(/\/e\/([^/]+)/)?.[1] ?? null);
	const currentDir = $derived(path.startsWith(`${base}/w/`) ? decodeURIComponent(path.slice(base.length + 3).split('/')[0]) : null);
	const isCurrentDir = (f: SidebarFolder) => currentDir === f.slug || currentDir === f.id;

	// Directories above the current entry or directory open by themselves (until closed by hand).
	const trail = $derived.by(() => {
		const out = new Set<string>();
		const walk = (folders: SidebarFolder[], above: string[]): boolean => {
			for (const f of folders) {
				if (isCurrentDir(f) || (currentEntry && f.entries.some((e) => e.id === currentEntry))) {
					for (const a of above) out.add(a);
					if (!isCurrentDir(f)) out.add(f.id);
					return true;
				}
				if (walk(f.children, [...above, f.id])) return true;
			}
			return false;
		};
		walk(tree.folders, []);
		return out;
	});
	const isOpen = (id: string) => open[id] ?? trail.has(id);
</script>

{#snippet entryRow(e: SidebarEntry)}
	<li>
		<a class="entry" href="{base}/e/{e.id}" aria-current={currentEntry === e.id ? 'page' : undefined}>
			<Icon name={e.icon} size="sm" /><span class="name">{e.name}</span>
			{#if e.gmOnly}<span class="gm" title="GM only"><Icon name="eye-off" size="sm" /></span>{/if}
		</a>
	</li>
{/snippet}

{#snippet folderRow(f: SidebarFolder, depth: number)}
	{@const expanded = isOpen(f.id)}
	{@const empty = !f.children.length && !f.entries.length}
	<li class="folder" style:--dir-color={f.color}>
		<div class="row">
			<button
				class="twisty"
				aria-expanded={expanded}
				aria-controls="{idPrefix}-wt-{f.id}"
				aria-label="{expanded ? 'Collapse' : 'Expand'} {f.name}"
				disabled={empty}
				onclick={() => toggle(f.id, expanded)}
			>
				<span class="chev" class:open={expanded && !empty}><Icon name="chevron-right" size="sm" /></span>
			</button>
			<a class="dir" href="{base}/w/{f.slug}" aria-current={isCurrentDir(f) ? 'page' : undefined}>
				<span class="dir-icon"><Icon name={f.icon} size="sm" /></span><span class="name">{f.name}</span>
				{#if f.gmOnly}<span class="gm" title="GM only"><Icon name="eye-off" size="sm" /></span>{/if}
			</a>
		</div>
		{#if expanded && !empty}
			<ul id="{idPrefix}-wt-{f.id}" class="tree">
				{#each f.children as c (c.id)}{@render folderRow(c, depth + 1)}{/each}
				{#each f.entries as e (e.id)}{@render entryRow(e)}{/each}
			</ul>
		{/if}
	</li>
{/snippet}

<ul class="tree top">
	{#each tree.folders as f (f.id)}{@render folderRow(f, 0)}{/each}
	{#each tree.loose as e (e.id)}{@render entryRow(e)}{/each}
</ul>

<style>
	.tree {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.tree .tree {
		margin-left: 0.85rem;
		padding-left: 0.35rem;
		border-left: var(--border-w, 1px) solid var(--rule);
	}
	.row {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.twisty {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.6rem;
		height: 2rem;
		border: 0;
		background: none;
		color: var(--ink-3);
		cursor: pointer;
		border-radius: var(--radius-sm);
	}
	.twisty:disabled {
		cursor: default;
		opacity: 0.35;
	}
	.twisty:hover:not(:disabled) {
		background: var(--surface-2);
	}
	.chev {
		display: inline-flex;
		transition: transform 0.12s ease;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: 2rem;
		padding: 0.2rem 0.45rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
		font-size: 0.9rem;
	}
	a.dir {
		font-weight: 700;
	}
	a.entry {
		margin-left: 1.6rem;
		font-weight: 500;
	}
	.tree .tree a.entry {
		margin-left: 1.6rem;
	}
	a:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	a[aria-current='page'] {
		background: var(--accent-soft);
		color: var(--accent);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.dir-icon {
		display: inline-flex;
		color: var(--dir-color, currentColor);
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.gm {
		margin-left: auto;
		display: inline-flex;
		color: var(--ink-3);
	}
</style>
