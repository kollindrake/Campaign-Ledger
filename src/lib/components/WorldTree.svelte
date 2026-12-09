<script module lang="ts">
	import type { SidebarEntry as Row } from '#lib/server/directory';

	// The sidebar is mounted twice (the side panel and the narrow-screen
	// drawer): both ask for the same folders, so they share one request per
	// layout data (tree) and URL.
	const requests = new WeakMap<object, Map<string, Promise<Record<string, Row[]>>>>();
	function folderEntries(tree: object, url: string): Promise<Record<string, Row[]>> {
		let forTree = requests.get(tree);
		if (!forTree) requests.set(tree, (forTree = new Map()));
		let p = forTree.get(url);
		if (!p) {
			p = fetch(url)
				.then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
				.then((j: { folders: Record<string, Row[]> }) => j.folders);
			forTree.set(url, p);
			p.catch(() => forTree!.delete(url));
		}
		return p;
	}
</script>

<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import type { SidebarEntry, SidebarFolder } from '#lib/server/directory';

	// The World section of the sidebar: the directories set up in Directory
	// Manager, in their hand order, sub-directories before entries, entries A
	// to Z. Which directories are open is remembered in this browser.
	//
	// The layout sends folders and counts only; the entries of the folders
	// that are open come from sidebar.json, and are fetched again whenever the
	// layout data is (after any change), so moves and edits show at once.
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
	/** the folders above the current entry, from the entry page's breadcrumb */
	const entryFolders = $derived(currentEntry ? new Set(((page.data as { trail?: { id: string }[] }).trail ?? []).map((t) => t.id)) : new Set<string>());
	const currentDir = $derived(path.startsWith(`${base}/w/`) ? decodeURIComponent(path.slice(base.length + 3).split('/')[0]) : null);
	const isCurrentDir = (f: SidebarFolder) => currentDir === f.slug || currentDir === f.id;

	// Directories above the current entry or directory open by themselves (until closed by hand).
	const trail = $derived.by(() => {
		const out = new Set<string>();
		const walk = (folders: SidebarFolder[], above: string[]): boolean => {
			for (const f of folders) {
				if (isCurrentDir(f)) {
					for (const a of above) out.add(a);
					return true;
				}
				if (entryFolders.has(f.id)) out.add(f.id);
				if (walk(f.children, [...above, f.id])) return true;
			}
			return false;
		};
		walk(tree.folders, []);
		return out;
	});
	const isOpen = (id: string) => open[id] ?? trail.has(id);

	// entries of open folders, per folder; forgotten when the layout data is new
	let loaded = $state<Record<string, SidebarEntry[]>>({});
	const pending = new Set<string>();
	let seen: typeof tree | null = null;
	$effect(() => {
		if (tree !== seen) {
			seen = tree;
			loaded = {};
			pending.clear();
		}
		const want: string[] = [];
		const walk = (folders: SidebarFolder[]) => {
			for (const f of folders) {
				if (!isOpen(f.id)) continue;
				if (f.count && !loaded[f.id] && !pending.has(f.id)) want.push(f.id);
				walk(f.children);
			}
		};
		walk(tree.folders);
		if (!want.length) return;
		for (const id of want) pending.add(id);
		const forTree = tree;
		folderEntries(forTree, `${base}/sidebar.json?dirs=${want.map(encodeURIComponent).join(',')}`)
			.then((folders) => {
				if (forTree !== tree) return;
				loaded = { ...loaded, ...folders };
			})
			.catch(() => {})
			.finally(() => {
				for (const id of want) pending.delete(id);
			});
	});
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
	{@const empty = !f.children.length && !f.count}
	{@const entries = loaded[f.id] ?? f.entries}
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
				{#each entries as e (e.id)}{@render entryRow(e)}{/each}
				{#if f.count && !entries.length}<li class="loading" aria-live="polite">Loading…</li>{/if}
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
	.loading {
		margin-left: 1.6rem;
		padding: 0.2rem 0.45rem;
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.gm {
		margin-left: auto;
		display: inline-flex;
		color: var(--ink-3);
	}
</style>
