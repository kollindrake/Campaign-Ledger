<script module lang="ts">
	import { entryKey } from '#lib/entry-url';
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
	import { onMount, tick, type Snippet } from 'svelte';
	import { KINDS } from '#lib/nav';
	import type { EntryRef } from '#lib/types';
	import Icon from './Icon.svelte';
	import type { SidebarEntry, SidebarFolder } from '#lib/server/directory';

	// The World section of the sidebar: the directories set up in Directory
	// Manager, in their hand order, sub-directories before entries, entries A
	// to Z. Which directories are open is remembered in this browser.
	//
	// The layout sends folders and counts only; the entries of the folders
	// that are open come from sidebar.json, and are fetched again whenever the
	// layout data is (after any change), so moves and edits show at once.
	//
	// The filter box above the tree asks search.json (names, tags, text) so it
	// finds entries in folders that were never opened.
	let {
		tree,
		base,
		storageKey,
		idPrefix,
		can = { create: false, edit: false, directories: false },
		tools
	}: {
		tree: { folders: SidebarFolder[]; loose: SidebarEntry[] };
		base: string;
		storageKey: string;
		idPrefix: string;
		/** show the GM row menu (edit, new entry here, directory settings) */
		/** what the row menus offer; pages check again per directory */
		can?: { create: boolean; edit: boolean; directories: boolean };
		/** shown under the filter box (the sidebar's big World buttons) */
		tools?: Snippet;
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

	// Pages outside any directory: the first LOOSE_SHOWN, then "Show all".
	// A campaign with hundreds of unfiled pages otherwise draws every one of
	// them into every page of the app. The current page always stays listed.
	const LOOSE_SHOWN = 50;
	let allLoose = $state(false);
	const looseShown = $derived.by(() => {
		if (allLoose || tree.loose.length <= LOOSE_SHOWN) return tree.loose;
		const first = tree.loose.slice(0, LOOSE_SHOWN);
		const current = currentEntry && !first.some((e) => entryKey(e) === currentEntry || e.id === currentEntry) ? tree.loose.find((e) => entryKey(e) === currentEntry || e.id === currentEntry) : undefined;
		return current ? [...first, current] : first;
	});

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

	// ---- filter box: search.json by name or #tag --------------------------
	let q = $state('');
	let hits = $state<EntryRef[]>([]);
	let searching = $state(false);
	let searched = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let controller: AbortController | null = null;
	const query = $derived(q.trim().replace(/^#/, '').trim());
	function runFilter() {
		clearTimeout(timer);
		controller?.abort();
		if (!query) {
			hits = [];
			searched = '';
			searching = false;
			return;
		}
		searching = true;
		const want = query;
		timer = setTimeout(async () => {
			controller = new AbortController();
			try {
				const res = await fetch(`${base}/search.json?q=${encodeURIComponent(want)}`, { signal: controller.signal });
				const body = (await res.json()) as { hits: { ref: EntryRef }[] };
				hits = body.hits.map((h) => h.ref);
				searched = want;
			} catch {
				/* aborted, or offline: keep what is shown */
			} finally {
				if (want === query) searching = false;
			}
		}, 140);
	}
	function filterKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && q) {
			e.preventDefault();
			e.stopPropagation();
			q = '';
			runFilter();
		}
	}

	// ---- row menu ("…"): links to what Directory Manager and the editor already do ----
	interface MenuItem {
		label: string;
		icon: string;
		href: string;
	}
	let menu = $state<{ id: string; items: MenuItem[]; top: number; left: number } | null>(null);
	let menuEl = $state<HTMLElement | null>(null);
	let menuButton: HTMLElement | null = null;
	async function openMenu(ev: MouseEvent, id: string, items: MenuItem[]) {
		const btn = ev.currentTarget as HTMLElement;
		if (menu?.id === id) return closeMenu();
		const r = btn.getBoundingClientRect();
		const width = 208;
		menuButton = btn;
		menu = { id, items, top: Math.min(r.bottom + 4, window.innerHeight - 44 * items.length - 12), left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) };
		await tick();
		menuEl?.querySelector<HTMLElement>('a')?.focus();
	}
	function closeMenu(refocus = false) {
		menu = null;
		if (refocus) menuButton?.focus();
	}
	function menuKey(e: KeyboardEvent) {
		if (!menu || !menuEl) return;
		const links = [...menuEl.querySelectorAll<HTMLElement>('a')];
		const i = links.indexOf(document.activeElement as HTMLElement);
		if (e.key === 'Escape') {
			e.preventDefault();
			closeMenu(true);
		} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const n = (i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length;
			links[n]?.focus();
		} else if (e.key === 'Tab') closeMenu();
	}
	function outside(e: PointerEvent) {
		if (menu && menuEl && !menuEl.contains(e.target as Node) && !menuButton?.contains(e.target as Node)) closeMenu();
	}
	const dirMenu = (f: SidebarFolder): MenuItem[] => [
		{ label: 'Open directory', icon: 'folder-open', href: `${base}/w/${f.slug}` },
		...(can.create ? [{ label: 'New entry here', icon: 'file-plus', href: `${base}/new?directory=${encodeURIComponent(f.id)}` }] : []),
		...(can.directories ? [{ label: 'Directory settings', icon: 'settings', href: `${base}/configuration/structure/directories/${encodeURIComponent(f.id)}` }] : [])
	];
	const entryMenu = (e: { id: string }): MenuItem[] => [
		{ label: 'Open entry', icon: 'book-open', href: `${base}/e/${entryKey(e)}` },
		{ label: 'Edit entry', icon: 'pencil', href: `${base}/e/${entryKey(e)}/edit` }
	];
</script>

<svelte:window onpointerdown={outside} onresize={() => closeMenu()} />

<div class="world-tree">
	<div class="filter" role="search">
		<label class="sr-only" for="{idPrefix}-wt-filter">Find in World</label>
		<input
			id="{idPrefix}-wt-filter"
			type="search"
			placeholder="Find by name or #tag"
			autocomplete="off"
			spellcheck="false"
			bind:value={q}
			oninput={runFilter}
			onkeydown={filterKey}
		/>
		{#if q}
			<button type="button" class="filter-icon clear" aria-label="Clear filter" onclick={() => ((q = ''), runFilter())}><Icon name="x" size="sm" /></button>
		{:else}
			<span class="filter-icon" aria-hidden="true"><Icon name="funnel" size="sm" /></span>
		{/if}
	</div>
	{@render tools?.()}

	{#snippet hidden()}
		<span class="vis" data-tip="Hidden from players" aria-label="Hidden from players" role="img"><Icon name="eye-off" size="sm" /></span>
	{/snippet}

	{#snippet more(id: string, label: string, items: MenuItem[])}
			<button
				type="button"
				class="more"
				class:shown={menu?.id === id}
				aria-label="More for {label}"
				aria-haspopup="menu"
				aria-expanded={menu?.id === id}
				onclick={(ev) => openMenu(ev, id, items)}
			>
				<Icon name="ellipsis" size="sm" />
			</button>
	{/snippet}

	{#snippet entryRow(e: SidebarEntry, icon: string, color: string | null)}
		<li class="item" class:hidden={e.gmOnly} style:--dir-color={color}>
			<a class="entry" href="{base}/e/{entryKey(e)}" aria-current={currentEntry === entryKey(e) || currentEntry === e.id ? 'page' : undefined}>
				<span class="ico"><Icon name={icon} size="sm" /></span><span class="name">{e.name}</span>
			</a>
			{#if can.edit}{@render more(`e:${e.id}`, e.name, entryMenu(e))}{/if}
			{#if e.gmOnly}{@render hidden()}{/if}
		</li>
	{/snippet}

	{#snippet folderRow(f: SidebarFolder)}
		{@const expanded = isOpen(f.id)}
		{@const empty = !f.children.length && !f.count}
		{@const entries = loaded[f.id] ?? f.entries}
		<li class="folder" style:--dir-color={f.color}>
			<div class="item" class:hidden={f.gmOnly}>
				<button
					class="twisty"
					aria-expanded={expanded}
					aria-controls="{idPrefix}-wt-{f.id}"
					aria-label="{expanded ? 'Collapse' : 'Expand'} {f.name}"
					disabled={empty}
					onclick={() => toggle(f.id, expanded)}
				>
					<span class="caret" class:open={expanded && !empty} class:none={empty}><Icon name="chevron-right" size="sm" /></span>
				</button>
				<a class="dir" href="{base}/w/{f.slug}" aria-current={isCurrentDir(f) ? 'page' : undefined}>
					<span class="ico dir-icon"><Icon name={f.icon} size="sm" /></span><span class="name">{f.name}</span>
				</a>
				{#if can.create || can.directories}{@render more(`d:${f.id}`, f.name, dirMenu(f))}{/if}
				{#if f.gmOnly}{@render hidden()}{/if}
			</div>
			{#if expanded && !empty}
				<ul id="{idPrefix}-wt-{f.id}" class="tree">
					{#each f.children as c (c.id)}{@render folderRow(c)}{/each}
					<!-- entries in a directory wear the directory's icon, as in the screenshot-style tree -->
					{#each entries as e (e.id)}{@render entryRow(e, f.icon, f.color)}{/each}
					{#if f.count && !entries.length}<li class="loading" aria-live="polite">Loading…</li>{/if}
				</ul>
			{/if}
		</li>
	{/snippet}

	{#if query}
		<div class="results" aria-live="polite">
			{#if hits.length}
				<ul class="tree top">
					{#each hits as h (h.id)}
						{@render entryRow({ id: h.id, slug: h.slug ?? '', name: h.name, icon: KINDS[h.kind]?.icon ?? 'file', gmOnly: h.visibility === 'gm' }, KINDS[h.kind]?.icon ?? 'file', null)}
					{/each}
				</ul>
			{:else if searching || searched !== query}
				<p class="note">Searching…</p>
			{:else}
				<p class="note">Nothing matches “{query}”.</p>
			{/if}
		</div>
	{:else}
		<ul class="tree top">
			{#each tree.folders as f (f.id)}{@render folderRow(f)}{/each}
		</ul>
		{#if tree.loose.length}
			<ul class="tree top loose" aria-label="Pages outside any directory">
				{#each looseShown as e (e.id)}{@render entryRow(e, e.icon, null)}{/each}
				{#if looseShown.length < tree.loose.length}
					<li class="note"><button type="button" class="linkish" onclick={() => (allLoose = true)}>Show all {tree.loose.length} pages</button></li>
				{/if}
			</ul>
		{/if}
	{/if}
</div>

{#if menu}
	<div class="menu" role="menu" tabindex="-1" bind:this={menuEl} style:top="{menu.top}px" style:left="{menu.left}px" onkeydown={menuKey}>
		{#each menu.items as it (it.href)}
			<a role="menuitem" href={it.href} onclick={() => closeMenu()}><Icon name={it.icon} size="sm" /><span>{it.label}</span></a>
		{/each}
	</div>
{/if}

<style>
	.world-tree {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.filter {
		position: relative;
		display: flex;
		align-items: center;
	}
	.filter input {
		width: 100%;
		min-height: 2.1rem;
		padding: 0.3rem 2rem 0.3rem 0.65rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule);
		background: var(--surface-2);
		color: var(--ink);
		font: inherit;
		font-size: 0.875rem;
	}
	.filter input::placeholder {
		color: var(--ink-3);
	}
	.filter input:hover {
		border-color: var(--rule-strong);
	}
	.filter input:focus-visible {
		border-color: var(--accent);
		outline: 2px solid var(--accent-soft);
		outline-offset: 0;
	}
	.filter input::-webkit-search-cancel-button {
		display: none;
	}
	.filter-icon {
		position: absolute;
		right: 0.3rem;
		display: grid;
		place-items: center;
		width: 1.5rem;
		height: 1.5rem;
		color: var(--ink-3);
		border: 0;
		background: none;
		border-radius: var(--radius-sm);
		pointer-events: none;
	}
	.filter-icon.clear {
		pointer-events: auto;
		cursor: pointer;
	}
	.filter-icon.clear:hover {
		background: var(--surface);
		color: var(--ink);
	}
	.tree {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.tree .tree {
		padding-left: 1.1rem;
	}
	.loose {
		margin-top: 0.3rem;
		padding-top: 0.3rem;
		border-top: var(--border-w, 1px) solid var(--rule);
	}
	.item {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
		border-radius: var(--radius-sm);
	}
	.item:hover,
	.item:has(:focus-visible) {
		background: var(--surface-2);
	}
	.twisty {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.1rem;
		height: 1.85rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-3);
		cursor: pointer;
		border-radius: var(--radius-sm);
	}
	.twisty:disabled {
		cursor: default;
	}
	.twisty:hover:not(:disabled) {
		color: var(--ink);
	}
	.caret {
		display: inline-flex;
		transition: transform 0.12s ease;
	}
	.caret :global(svg) {
		width: 0.85rem;
		height: 0.85rem;
		stroke-width: 2.5;
	}
	.caret.open {
		transform: rotate(90deg);
	}
	.caret.none {
		visibility: hidden;
	}
	a.dir,
	a.entry {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 1.85rem;
		padding: 0.15rem 0.4rem 0.15rem 0.2rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
		font-size: 0.875rem;
		line-height: 1.2;
	}
	a.dir {
		font-weight: 700;
		color: var(--ink);
	}
	a.entry {
		font-weight: 500;
		padding-left: 1.3rem;
	}
	a:hover {
		color: var(--ink);
	}
	.item:has(> a[aria-current='page']) {
		background: var(--accent-soft);
		box-shadow: inset 3px 0 0 var(--accent);
	}
	a[aria-current='page'] {
		color: var(--accent);
	}
	.ico {
		flex: none;
		display: inline-flex;
		color: var(--dir-color, var(--ink-3));
	}
	.dir-icon {
		color: var(--dir-color, var(--ink-2));
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* hidden from players: dimmed, with the eye-off mark on the right */
	.item.hidden > a {
		opacity: 0.55;
	}
	.item.hidden:hover > a,
	.item.hidden > a[aria-current='page'] {
		opacity: 0.85;
	}
	.vis {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.6rem;
		color: var(--ink-3);
	}
	.more {
		flex: none;
		display: grid;
		place-items: center;
		width: 1.6rem;
		height: 1.6rem;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink-2);
		cursor: pointer;
		opacity: 0;
	}
	.item:hover .more,
	.item:has(:focus-visible) .more,
	.more.shown {
		opacity: 1;
	}
	.more:hover,
	.more.shown {
		background: var(--surface);
		color: var(--ink);
	}
	@media (hover: none) {
		.more {
			opacity: 0.7;
		}
	}
	.loading,
	.note {
		margin: 0;
		padding: 0.2rem 0.4rem 0.2rem 1.5rem;
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.linkish {
		padding: 0;
		border: 0;
		background: none;
		color: var(--link, var(--accent));
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.results .note {
		padding-left: 0.4rem;
	}
	.results a.entry {
		padding-left: 0.4rem;
	}
	.menu {
		position: fixed;
		z-index: 60;
		width: 13rem;
		padding: 0.3rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule-strong);
		background: var(--surface);
		box-shadow: var(--shadow);
		display: flex;
		flex-direction: column;
	}
	.menu a {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-height: 2.1rem;
		padding: 0.3rem 0.55rem;
		border-radius: var(--radius-sm);
		color: var(--ink-2);
		text-decoration: none;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.menu a:hover,
	.menu a:focus-visible {
		background: var(--surface-2);
		color: var(--ink);
		outline: none;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
