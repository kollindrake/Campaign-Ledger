<script lang="ts">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import AdminTabs from '#lib/components/AdminTabs.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import EntrySelect from '#lib/components/builder/EntrySelect.svelte';
	import { CATEGORY_ICONS, MAX_DEPTH, starterDirectory } from '#lib/home/directory';
	import { ALL_KINDS, newId } from '#lib/home/registry';
	import { KINDS } from '#lib/nav';
	import type { DirectoryCategory, EntryKind, WorldDirectory } from '#lib/types';
	import { onMount } from 'svelte';

	let { data } = $props();
	const slug = $derived(data.campaign.slug);
	const initial = () => structuredClone(data.directory);
	let dir = $state<WorldDirectory>(initial());
	let saved = $state(JSON.stringify(initial()));
	const dirty = $derived(JSON.stringify(dir) !== saved);
	let selectedId = $state<string | null>(null);
	let status = $state('');
	let busy = $state(false);
	const selected = $derived(dir.categories.find((c) => c.id === selectedId) ?? null);

	// ---------- tree helpers ----------
	const kids = (pid: string | null) => dir.categories.filter((c) => c.parentId === pid);
	const depthOf = (c: DirectoryCategory): number => (c.parentId ? 1 + depthOf(dir.categories.find((x) => x.id === c.parentId)!) : 0);
	const descendants = (id: string): string[] => kids(id).flatMap((k) => [k.id, ...descendants(k.id)]);
	const flat = $derived.by(() => {
		const out: { c: DirectoryCategory; depth: number }[] = [];
		const walk = (pid: string | null, d: number) => {
			for (const c of kids(pid)) {
				out.push({ c, depth: d });
				walk(c.id, d + 1);
			}
		};
		walk(null, 0);
		return out;
	});
	const entryCount = (c: DirectoryCategory) => {
		const ids = new Set(c.entryIds);
		for (const e of data.entries) if (c.autoKinds.includes(e.kind)) ids.add(e.id);
		return ids.size + (c.autoTags.length ? '+' : '');
	};

	/** Move a category to sit before `beforeId` among `parentId`'s children (or at the end). */
	function place(id: string, parentId: string | null, beforeId: string | null) {
		if (id === parentId || (parentId && descendants(id).includes(parentId))) return;
		const c = dir.categories.find((x) => x.id === id)!;
		if (parentId) {
			const p = dir.categories.find((x) => x.id === parentId)!;
			if (depthOf(p) + 1 + Math.max(0, ...descendants(id).map((d) => depthOf(dir.categories.find((x) => x.id === d)!) - depthOf(c))) > MAX_DEPTH) {
				status = `Categories can be nested ${MAX_DEPTH} levels deep.`;
				return;
			}
		}
		const rest = dir.categories.filter((x) => x.id !== id);
		c.parentId = parentId;
		const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
		rest.splice(at < 0 ? rest.length : at, 0, c);
		dir.categories = rest;
	}
	function moveSibling(c: DirectoryCategory, d: number) {
		const sibs = kids(c.parentId);
		const i = sibs.findIndex((x) => x.id === c.id);
		const target = sibs[i + d];
		if (!target) return;
		if (d < 0) place(c.id, c.parentId, target.id);
		else place(c.id, c.parentId, sibs[i + 2]?.id ?? null);
	}
	function indent(c: DirectoryCategory) {
		const sibs = kids(c.parentId);
		const i = sibs.findIndex((x) => x.id === c.id);
		if (i > 0) place(c.id, sibs[i - 1].id, null);
	}
	function outdent(c: DirectoryCategory) {
		if (!c.parentId) return;
		const parent = dir.categories.find((x) => x.id === c.parentId)!;
		const sibs = kids(parent.parentId);
		place(c.id, parent.parentId, sibs[sibs.findIndex((x) => x.id === parent.id) + 1]?.id ?? null);
	}
	function add(parentId: string | null) {
		const c: DirectoryCategory = { id: newId('cat'), parentId, name: 'New category', icon: 'book', description: '', entryIds: [], autoKinds: [], autoTags: [], visibility: 'members' };
		dir.categories = [...dir.categories, c];
		selectedId = c.id;
	}
	function remove(c: DirectoryCategory) {
		const sub = descendants(c.id);
		if (!confirm(`Delete "${c.name}"${sub.length ? ` and its ${sub.length} subcategor${sub.length === 1 ? 'y' : 'ies'}` : ''}? Entries are not deleted; only this grouping is.`)) return;
		dir.categories = dir.categories.filter((x) => x.id !== c.id && !sub.includes(x.id));
		selectedId = null;
	}

	// ---------- drag and drop ----------
	let dragId = $state<string | null>(null);
	let over = $state<{ id: string; mode: 'before' | 'inside' } | null>(null);
	function onOver(e: DragEvent, id: string) {
		if (!dragId || dragId === id) return;
		e.preventDefault();
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		over = { id, mode: e.clientY - r.top < r.height * 0.4 ? 'before' : 'inside' };
	}
	function onDrop(e: DragEvent, c: DirectoryCategory) {
		e.preventDefault();
		if (dragId && over) {
			if (over.mode === 'inside') place(dragId, c.id, null);
			else place(dragId, c.parentId, c.id);
		}
		dragId = null;
		over = null;
	}

	// ---------- save ----------
	async function save() {
		busy = true;
		const fd = new FormData();
		fd.set('directory', JSON.stringify(dir));
		const res = await fetch('?/save', { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
		const r = deserialize(await res.text());
		busy = false;
		if (r.type !== 'success') {
			status = 'Saving failed. Try again.';
			return;
		}
		await invalidateAll();
		dir = structuredClone(data.directory);
		saved = JSON.stringify(dir);
		status = dir.enabled ? 'Saved. Members see the directory now.' : 'Saved. The directory is switched off, so members don’t see it.';
	}
	function useStarter() {
		if (dir.categories.length && !confirm('Replace your categories with the starter set?')) return;
		dir = { ...starterDirectory(), enabled: dir.enabled, showInSidebar: dir.showInSidebar, title: dir.title || 'World encyclopedia' };
		selectedId = null;
	}
	onMount(() => {
		const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	});
	let newTag = $state('');
</script>

<svelte:head><title>World directory · {data.campaign.name}</title></svelte:head>

<div class="page">
	<AdminTabs {slug} />
	<header class="top">
		<div>
			<p class="kicker">{data.campaign.name} · Appearance</p>
			<h1>World directory</h1>
			<p class="sub">Organise existing entries into a nested encyclopedia. Categories only point at entries; nothing is copied, and players only see entries they’re allowed to.</p>
		</div>
		<div class="bar">
			<span class="state">{dirty ? 'Unsaved changes' : 'Saved'}</span>
			{#if dir.enabled}<a class="btn ghost" href="/c/{slug}/w">Open the directory</a>{/if}
			<button class="btn primary" onclick={save} disabled={busy || !dirty}>Save</button>
		</div>
	</header>
	<p class="status" role="status">{status}</p>

	<section class="box settings">
		<label class="check big"><input type="checkbox" bind:checked={dir.enabled} /> Show the world directory to campaign members</label>
		<div class="two">
			<label class="field"><span class="label">Name</span><input type="text" maxlength="80" bind:value={dir.title} /></label>
			<label class="check"><input type="checkbox" bind:checked={dir.showInSidebar} /> List top-level categories in the sidebar</label>
		</div>
	</section>

	<div class="grid">
		<section class="box" aria-labelledby="tree-h">
			<div class="tree-head">
				<h2 id="tree-h">Categories</h2>
				<button class="btn small" onclick={() => add(null)}><Icon name="plus" size={16} /> Category</button>
				<button class="btn small ghost" onclick={useStarter}>Use starter set</button>
			</div>
			{#if flat.length}
				<p class="hint">Drag a category onto another to nest it, or onto the top edge of one to place it before. The arrow buttons do the same from the keyboard.</p>
				<ul class="tree" role="list">
					{#each flat as { c, depth } (c.id)}
						<li
							class="node"
							class:sel={selectedId === c.id}
							class:before={over?.id === c.id && over.mode === 'before'}
							class:inside={over?.id === c.id && over.mode === 'inside'}
							style="--d:{depth}"
							draggable="true"
							ondragstart={(e) => {
								dragId = c.id;
								e.dataTransfer?.setData('text/plain', c.id);
							}}
							ondragend={() => ((dragId = null), (over = null))}
							ondragover={(e) => onOver(e, c.id)}
							ondrop={(e) => onDrop(e, c)}
						>
							<span class="handle" aria-hidden="true">⠿</span>
							<Icon name={c.icon} size={16} />
							<button class="name" onclick={() => (selectedId = c.id)} aria-pressed={selectedId === c.id}>{c.name}</button>
							{#if c.visibility === 'gm'}<span class="chip gm">GM</span>{/if}
							<span class="count">{entryCount(c)}</span>
							<span class="acts">
								<button class="i" onclick={() => moveSibling(c, -1)} aria-label="Move {c.name} up">↑</button>
								<button class="i" onclick={() => moveSibling(c, 1)} aria-label="Move {c.name} down">↓</button>
								<button class="i" onclick={() => outdent(c)} disabled={!c.parentId} aria-label="Move {c.name} out one level">←</button>
								<button class="i" onclick={() => indent(c)} aria-label="Nest {c.name} in the category above">→</button>
								<button class="i" onclick={() => add(c.id)} aria-label="Add a subcategory to {c.name}">+</button>
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">No categories yet. Add one, or start from the starter set (Geography, History, People, Culture, Technology).</p>
			{/if}
		</section>

		<section class="box" aria-labelledby="cat-h">
			{#if selected}
				<h2 id="cat-h">Edit “{selected.name}”</h2>
				<label class="field"><span class="label">Name</span><input type="text" maxlength="80" bind:value={selected.name} /></label>
				<label class="field"><span class="label">Description</span><textarea rows="2" maxlength="400" bind:value={selected.description}></textarea></label>
				<fieldset class="field icons">
					<legend class="label">Icon</legend>
					{#each CATEGORY_ICONS as ic (ic)}
						<label class="icon-opt" title={ic}><input type="radio" bind:group={selected.icon} value={ic} /><Icon name={ic} size={18} label={ic} /></label>
					{/each}
				</fieldset>
				<label class="field"><span class="label">Who sees it</span>
					<select bind:value={selected.visibility}><option value="members">Everyone in the campaign</option><option value="gm">GM only (with its subcategories)</option></select>
				</label>
				<fieldset class="field">
					<legend class="label">Entries</legend>
					<ol class="items">
						{#each selected.entryIds as eid, i (eid)}
							{@const e = data.entries.find((x) => x.id === eid)}
							<li>
								<span class="grow">{e?.name ?? 'Missing entry'}{e?.gmOnly ? ' (GM only)' : ''}</span>
								<button class="i" disabled={i === 0} onclick={() => { const a = [...selected.entryIds]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; selected.entryIds = a; }} aria-label="Move {e?.name} up">↑</button>
								<button class="i" onclick={() => (selected.entryIds = selected.entryIds.filter((x) => x !== eid))} aria-label="Remove {e?.name}"><Icon name="close" size={14} /></button>
							</li>
						{/each}
					</ol>
					<EntrySelect id="add-entry" entries={data.entries} exclude={selected.entryIds} emptyLabel="Add an entry…" onchange={(v) => v && (selected.entryIds = [...selected.entryIds, v])} />
				</fieldset>
				<fieldset class="field">
					<legend class="label">Also include automatically</legend>
					<div class="checks">
						{#each ALL_KINDS as k (k)}
							<label class="check"><input type="checkbox" checked={selected.autoKinds.includes(k)} onchange={(e) => (selected.autoKinds = e.currentTarget.checked ? [...selected.autoKinds, k] : selected.autoKinds.filter((x: EntryKind) => x !== k))} /> Every {KINDS[k].singular.toLocaleLowerCase()}</label>
						{/each}
					</div>
					<div class="checks">
						{#each [...new Set([...data.tags, ...selected.autoTags])] as t (t)}
							<label class="check"><input type="checkbox" checked={selected.autoTags.includes(t)} onchange={(e) => (selected.autoTags = e.currentTarget.checked ? [...selected.autoTags, t] : selected.autoTags.filter((x) => x !== t))} /> Tagged #{t}</label>
						{/each}
					</div>
					<div class="row">
						<input type="text" placeholder="Another tag" bind:value={newTag} aria-label="Include entries with this tag" />
						<button class="btn small" onclick={() => { const t = newTag.trim().toLocaleLowerCase(); if (t && !selected.autoTags.includes(t)) selected.autoTags = [...selected.autoTags, t]; newTag = ''; }}>Add tag</button>
					</div>
				</fieldset>
				<button class="btn ghost danger" onclick={() => remove(selected)}><Icon name="trash" size={16} /> Delete category</button>
			{:else}
				<h2 id="cat-h">Category</h2>
				<p class="hint">Choose a category on the left to edit it.</p>
			{/if}
		</section>
	</div>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 80rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: 0.75rem 1.5rem;
	}
	h1 {
		font-size: clamp(1.9rem, 3.5vw, 2.5rem);
		margin: 0.2rem 0;
	}
	h2 {
		font-size: 1.05rem;
	}
	.sub,
	.hint,
	.state {
		color: var(--ink-3);
		font-size: 0.85rem;
		max-width: 48rem;
	}
	.bar,
	.row,
	.tree-head {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.tree-head h2 {
		flex: 1;
	}
	.status:empty {
		display: none;
	}
	.status {
		font-weight: 700;
	}
	.box {
		padding: 1rem;
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		min-width: 0;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		gap: 1rem;
		align-items: start;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
		align-items: end;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		border: 0;
		padding: 0;
		margin: 0;
	}
	.label {
		font-weight: 700;
		font-size: 0.875rem;
	}
	input[type='text'],
	textarea,
	select {
		width: 100%;
		padding: 0.4rem 0.55rem;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: 0.9rem;
	}
	.row input {
		flex: 1;
	}
	.check {
		display: flex;
		gap: 0.45rem;
		align-items: center;
		font-size: 0.9rem;
	}
	.big {
		font-weight: 700;
	}
	.checks {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.2rem 0.75rem;
	}
	.tree {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.node {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.3rem 0.4rem 0.3rem calc(0.4rem + var(--d) * 1.4rem);
		border-radius: var(--radius-sm);
		border: 1px solid transparent;
		cursor: grab;
	}
	.node:hover {
		background: var(--surface-2);
	}
	.node.sel {
		background: var(--accent-soft);
		border-color: var(--accent-rule);
	}
	.node.before {
		box-shadow: 0 -3px 0 var(--focus);
	}
	.node.inside {
		outline: 2px solid var(--focus);
	}
	.handle {
		color: var(--ink-3);
	}
	.name {
		flex: 1;
		min-width: 0;
		text-align: left;
		border: 0;
		background: none;
		font-weight: 700;
		cursor: pointer;
		padding: 0.15rem 0;
	}
	.count {
		font-size: 0.75rem;
		color: var(--ink-3);
	}
	.acts {
		display: flex;
		gap: 1px;
		opacity: 0;
	}
	.node:hover .acts,
	.node:focus-within .acts,
	.node.sel .acts {
		opacity: 1;
	}
	.i {
		width: 1.5rem;
		height: 1.5rem;
		display: grid;
		place-items: center;
		border: 1px solid var(--rule);
		border-radius: 4px;
		background: var(--surface);
		font-size: 0.75rem;
		cursor: pointer;
		padding: 0;
	}
	.i:disabled {
		opacity: 0.35;
	}
	.icons {
		flex-direction: row;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.icons legend {
		width: 100%;
		margin-bottom: 0.3rem;
	}
	.icon-opt {
		position: relative;
		display: grid;
		place-items: center;
		width: 2.2rem;
		height: 2.2rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		cursor: pointer;
	}
	.icon-opt input {
		position: absolute;
		opacity: 0;
	}
	.icon-opt:has(input:checked) {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.icon-opt:has(input:focus-visible) {
		outline: 3px solid var(--focus);
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.items li {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		padding: 0.3rem 0.45rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 0.875rem;
	}
	.grow {
		flex: 1;
	}
	.small {
		min-height: 2rem;
		font-size: 0.8125rem;
		padding: 0.25rem 0.6rem;
	}
	.danger {
		color: var(--hidden);
		align-self: flex-start;
	}
	@media (max-width: 900px) {
		.grid,
		.two {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
