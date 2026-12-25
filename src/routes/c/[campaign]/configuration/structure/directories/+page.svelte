<script lang="ts">
	import { applyAction, deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import IconPicker from '#lib/components/IconPicker.svelte';
	import type { ManagerNode as DirNode } from './+page.server';
	import { tick } from 'svelte';

	let { data, form } = $props();
	const slug = $derived(data.campaign.slug);
	const base = $derived(`/c/${slug}/configuration/structure/directories`);
	const limit = $derived(data.limit);

	let status = $state('');
	let statusError = $state(false);
	let showArchived = $state(false);
	let renaming = $state<string | null>(null);
	let adding = $state<string | null>(null);

	$effect(() => {
		if (form?.saved) ((status = form.saved), (statusError = false));
		else if (form?.error) ((status = form.error), (statusError = true));
	});

	const live = (nodes: DirNode[]) => nodes.filter((n) => !n.archived);
	const rootFull = $derived(live(data.tree).length >= limit);
	const visibleKids = (nodes: DirNode[]) => (showArchived ? nodes : live(nodes));

	// ---------- tree lookups ----------
	const index = $derived.by(() => {
		const parent = new Map<string, string | null>();
		const node = new Map<string, DirNode>();
		const walk = (nodes: DirNode[], p: string | null) => {
			for (const n of nodes) {
				parent.set(n.id, p);
				node.set(n.id, n);
				walk(n.children, n.id);
			}
		};
		walk(data.tree, null);
		return { parent, node };
	});
	const siblingsOf = (id: string) => {
		const p = index.parent.get(id) ?? null;
		return p ? index.node.get(p)!.children : data.tree;
	};
	const isInside = (id: string, maybeAncestor: string) => {
		for (let p = index.parent.get(id) ?? null; p; p = index.parent.get(p) ?? null) if (p === maybeAncestor) return true;
		return false;
	};
	const fullAt = (parentId: string | null, movingId?: string) =>
		live(parentId ? index.node.get(parentId)!.children : data.tree).filter((n) => n.id !== movingId).length >= limit;

	// ---------- server calls (drag and drop and the move buttons) ----------
	async function post(action: string, fields: Record<string, string>) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(fields)) fd.append(k, v);
		const res = await fetch(`?/${action}`, { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
		const result = deserialize(await res.text());
		await applyAction(result);
		if (result.type === 'success') await invalidateAll();
	}
	function move(id: string, parentId: string | null, beforeId: string | null) {
		return post('move', { id, parentId: parentId ?? '', beforeId: beforeId ?? '' });
	}
	async function nudge(n: DirNode, d: -1 | 1) {
		const sibs = visibleKids(siblingsOf(n.id));
		const i = sibs.findIndex((s) => s.id === n.id);
		const before = d < 0 ? sibs[i - 1]?.id : sibs[i + 2]?.id;
		if (d < 0 && !sibs[i - 1]) return;
		if (d > 0 && !sibs[i + 1]) return;
		await move(n.id, index.parent.get(n.id) ?? null, before ?? null);
		await tick();
		document.getElementById(`nudge-${n.id}-${d < 0 ? 'up' : 'down'}`)?.focus();
	}

	// ---------- drag and drop ----------
	type Spot = { id: string; where: 'before' | 'into' | 'after' } | { id: '__root__'; where: 'into' };
	let dragging = $state<{ id: string; name: string } | null>(null);
	let spot = $state<Spot | null>(null);

	function allowed(s: Spot): string | null {
		const d = dragging;
		if (!d) return 'Nothing is being moved.';
		const targetParent = s.id === '__root__' ? null : s.where === 'into' ? s.id : (index.parent.get(s.id) ?? null);
		if (targetParent ? !index.node.get(targetParent)?.manage : !data.can.top) return 'You can’t manage directories there.';
		if (s.id !== '__root__' && (s.id === d.id || isInside(s.id, d.id))) return 'A directory cannot go inside itself.';
		const from = index.parent.get(d.id) ?? null;
		const moving = index.node.get(d.id);
		if (targetParent !== from && !moving?.archived && fullAt(targetParent, d.id))
			return targetParent ? `“${index.node.get(targetParent)!.name}” already has ${limit} directories.` : `The top level already has ${limit} directories.`;
		return null;
	}
	function over(e: DragEvent, id: string) {
		if (!dragging) return;
		const el = e.currentTarget as HTMLElement;
		const r = el.getBoundingClientRect();
		const y = (e.clientY - r.top) / r.height;
		const s: Spot = { id, where: y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'into' };
		if (allowed(s)) {
			spot = null;
			return;
		}
		e.preventDefault();
		spot = s;
	}
	async function drop(e: DragEvent) {
		e.preventDefault();
		const d = dragging;
		const s = spot;
		dragging = null;
		spot = null;
		if (!d || !s) return;
		if (s.id === '__root__') return move(d.id, null, null);
		if (s.where === 'into') return move(d.id, s.id, null);
		const parent = index.parent.get(s.id) ?? null;
		const sibs = siblingsOf(s.id).filter((x) => x.id !== d.id);
		const i = sibs.findIndex((x) => x.id === s.id);
		return move(d.id, parent, s.where === 'before' ? s.id : (sibs[i + 1]?.id ?? null));
	}
	function start(e: DragEvent, n: DirNode) {
		dragging = { id: n.id, name: n.name };
		e.dataTransfer?.setData('text/plain', n.name);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		status = `Moving “${n.name}”. Drop it above, below or onto another directory.`;
		statusError = false;
	}
	function end() {
		if (dragging) status = '';
		dragging = null;
		spot = null;
	}

	const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: true });
		renaming = null;
		adding = null;
	};
	const countLabel = (n: DirNode) => {
		const kids = live(n.children).length;
		const parts = [`${n.pageCount} ${n.pageCount === 1 ? 'entry' : 'entries'}`];
		if (kids) parts.push(`${kids} ${kids === 1 ? 'directory' : 'directories'}`);
		return parts.join(' · ');
	};
</script>

<svelte:head><title>Directory Manager · {data.campaign.name}</title></svelte:head>

<div class="page">
	<p class="kicker">{data.campaign.name}</p>
	<h1>Directory Manager</h1>
	<p class="intro">
		The directories you make here are the World in the sidebar, in this order. Up to {limit} at the top level and {limit} inside each directory. Drag a directory
		to reorder it or drop it onto another to move it inside. Entries are always listed A to Z, and any entry can go in any directory: pick it in the entry’s editor.
		Open a directory to set who can see and change it: one inside another follows its parent until you customize it.
	</p>

	<p class="status" class:error={statusError} role="status" aria-live="polite">{status}</p>

	{#snippet addForm(parentId: string | null, label: string)}
		<form method="POST" action="?/create" class="add" use:enhance={keep}>
			<input type="hidden" name="parentId" value={parentId ?? ''} />
			<label class="visually-hidden" for="add-{parentId ?? 'root'}">{label}</label>
			<input id="add-{parentId ?? 'root'}" name="name" required maxlength={data.nameMax} placeholder="Directory name" autocomplete="off" />
			<IconPicker id="add-icon-{parentId ?? 'root'}" label="Icon for the new directory" />
			{#if data.can.hidden}<label class="check" title="Only roles that can read GM-only content see it"><input type="checkbox" name="private" /> Private</label>{/if}
			<button class="btn primary">Create</button>
			{#if parentId}<button type="button" class="btn ghost" onclick={() => (adding = null)}>Cancel</button>{/if}
		</form>
	{/snippet}

	{#if data.can.top}
	<section class="panel top" aria-labelledby="new-h">
		<h2 id="new-h">New top-level directory <span class="n">{live(data.tree).length} of {limit}</span></h2>
		{#if rootFull}
			<p class="hint">The top level is full. Move, archive or delete a directory to make room{live(data.tree).length > limit ? ' (this ledger had more before the limit, and keeps them)' : ''}.</p>
		{:else}
			{@render addForm(null, 'Name of the new top-level directory')}
		{/if}
	</section>
	{/if}

	{#snippet row(n: DirNode, depth: number)}
		{@const sibs = visibleKids(siblingsOf(n.id))}
		{@const i = sibs.findIndex((s) => s.id === n.id)}
		{@const kidsLive = live(n.children).length}
		{@const full = kidsLive >= limit}
		{@const empty = !n.pageCount && !n.children.length}
		<li class="node" class:archived={n.archived} style:--dir-color={n.color}>
			<div
				class="card"
				role="group"
				aria-label={n.name}
				class:before={spot?.id === n.id && spot.where === 'before'}
				class:after={spot?.id === n.id && spot.where === 'after'}
				class:into={spot?.id === n.id && spot.where === 'into'}
				class:dragging={dragging?.id === n.id}
				ondragover={(e) => over(e, n.id)}
				ondragleave={() => spot?.id === n.id && (spot = null)}
				ondrop={drop}
			>
				<span class="grip" class:off={!n.manage} draggable={n.manage} ondragstart={(e) => start(e, n)} ondragend={end} data-tip="Drag to reorder directory" aria-hidden="true"><Icon name="grip-vertical" size="md" /></span>
				<span class="icon"><Icon name={n.icon} size="nav" /></span>
				<div class="main">
					{#if renaming === n.id}
						<form method="POST" action="?/rename" class="rename" use:enhance={keep}>
							<input type="hidden" name="id" value={n.id} />
							<label class="visually-hidden" for="rn-{n.id}">New name for {n.name}</label>
							<!-- svelte-ignore a11y_autofocus -->
							<input id="rn-{n.id}" name="name" value={n.name} required maxlength={data.nameMax} autofocus />
							<button class="btn primary small">Save</button>
							<button type="button" class="btn ghost small" onclick={() => (renaming = null)}>Cancel</button>
						</form>
					{:else}
						<a class="name" href="{base}/{n.id}">{n.name}</a>
					{/if}
					<span class="meta">{countLabel(n)}</span>
					{#if n.gmOnly && !n.archived}<span class="chip gm" title="Members without a role that lets them in don’t see it">Private</span>{/if}
					{#if depth}<span class="chip sync" title={n.synced ? 'Uses its parent’s permissions, and follows them when they change' : 'Has its own permissions; changes to its parent’s don’t affect it'}><Icon name={n.synced ? 'link' : 'sliders-horizontal'} size="sm" /> {n.synced ? 'Synced' : 'Custom'}</span>{/if}
					{#if n.archived}<span class="chip">Archived</span>{/if}
					{#if kidsLive > limit}<span class="chip warn" title="From before the limit: reorganise before adding more">{kidsLive} inside, over {limit}</span>{/if}
				</div>
				<div class="tools">
					{#if n.manage}
					<button class="btn ghost small" id="nudge-{n.id}-up" disabled={i <= 0} onclick={() => nudge(n, -1)} aria-label="Move {n.name} up" data-tip={i <= 0 ? 'Already first: can’t move up' : 'Move directory up'}><Icon name="chevron-up" size="sm" /></button>
					<button class="btn ghost small" id="nudge-{n.id}-down" disabled={i < 0 || i >= sibs.length - 1} onclick={() => nudge(n, 1)} aria-label="Move {n.name} down" data-tip={i < 0 || i >= sibs.length - 1 ? 'Already last: can’t move down' : 'Move directory down'}><Icon name="chevron-down" size="sm" /></button>
					<button
						class="btn ghost small"
						disabled={full || n.archived}
						onclick={() => (adding = n.id)}
						aria-label="Add a directory inside {n.name}"
						data-tip={n.archived ? 'Restore the directory to add inside it' : full ? `Already ${limit} directories inside` : 'Add child directory'}><Icon name="folder-plus" size="sm" /></button
					>
					<button class="btn ghost small" onclick={() => (renaming = n.id)} aria-label="Rename {n.name}" data-tip="Rename directory"><Icon name="pencil" size="sm" /></button>
					{/if}
					<a class="btn ghost small" href="{base}/{n.id}" aria-label="{n.name}: settings, landing page and permissions" data-tip="Directory settings"><Icon name="settings" size="sm" /></a>
					{#if n.manage}
					<form method="POST" action="?/archive" use:enhance={keep}>
						<input type="hidden" name="id" value={n.id} />
						{#if n.archived}
							<input type="hidden" name="restore" value="true" /><button class="btn ghost small" aria-label="Restore {n.name}" data-tip="Restore directory"><Icon name="archive-restore" size="sm" /></button>
						{:else}
							<button class="btn ghost small" aria-label="Archive {n.name}" data-tip="Archive directory"><Icon name="archive" size="sm" /></button>
						{/if}
					</form>
					{#if empty}
						<form method="POST" action="?/delete" use:enhance={keep}>
							<input type="hidden" name="id" value={n.id} />
							<button class="btn ghost small danger" aria-label="Delete {n.name}" data-tip="Delete directory (it is empty)"><Icon name="trash-2" size="sm" /></button>
						</form>
					{/if}
					{/if}
				</div>
			</div>
			{#if adding === n.id}
				<div class="adding">{@render addForm(n.id, `Name of the new directory inside ${n.name}`)}</div>
			{/if}
			{#if visibleKids(n.children).length}
				<ul class="tree">
					{#each visibleKids(n.children) as c (c.id)}{@render row(c, depth + 1)}{/each}
				</ul>
			{/if}
		</li>
	{/snippet}

	<section class="panel" aria-labelledby="tree-h">
		<div class="bar">
			<h2 id="tree-h">World</h2>
			{#if data.archivedCount}
				<label class="check"><input type="checkbox" bind:checked={showArchived} /> Show archived ({data.archivedCount})</label>
			{/if}
		</div>
		{#if visibleKids(data.tree).length}
			<ul class="tree top">
				{#each visibleKids(data.tree) as n (n.id)}{@render row(n, 0)}{/each}
			</ul>
			{#if dragging && index.parent.get(dragging.id)}
				<div
					class="root-drop"
					class:into={spot?.id === '__root__'}
					role="group"
					aria-label="Top level"
					ondragover={(e) => {
						const s: Spot = { id: '__root__', where: 'into' };
						if (!allowed(s)) {
							e.preventDefault();
							spot = s;
						}
					}}
					ondragleave={() => spot?.id === '__root__' && (spot = null)}
					ondrop={drop}
				>
					{rootFull ? `The top level already has ${limit} directories` : 'Drop here to move to the top level'}
				</div>
			{/if}
		{:else}
			<p class="empty">No directories yet. The World starts empty: name your first directory above, whatever suits your campaign.</p>
		{/if}
		{#if data.unfiled}<p class="hint">{data.unfiled} {data.unfiled === 1 ? 'entry is' : 'entries are'} not in a directory and sit at the World root.</p>{/if}
	</section>
</div>

<style>
	.page {
		max-width: 64rem;
	}
	.intro {
		max-width: 46rem;
		color: var(--ink-2);
	}
	.status {
		min-height: 1.5rem;
		margin: 0.6rem 0;
		font-weight: 700;
	}
	.status.error {
		color: var(--danger, #a3352b);
	}
	.panel {
		padding: 1rem 1.2rem;
		margin-bottom: 1.2rem;
	}
	h2 {
		font-size: 1.15rem;
		margin: 0 0 0.6rem;
	}
	h2 .n {
		font-size: 0.85rem;
		color: var(--ink-3);
		font-weight: 600;
		margin-left: 0.4rem;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}
	.add,
	.rename {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.add input[name='name'] {
		flex: 1 1 14rem;
	}
	.adding {
		margin: 0.35rem 0 0.35rem 2.2rem;
	}
	.tree {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.tree .tree {
		margin: 0.35rem 0 0 1.4rem;
		padding-left: 0.8rem;
		border-left: 2px solid var(--rule);
	}
	.card {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--surface);
	}
	.card.dragging {
		opacity: 0.45;
	}
	.card.into {
		outline: 2px dashed var(--accent);
		background: var(--accent-soft);
	}
	.card.before::before,
	.card.after::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 3px;
		background: var(--accent);
		border-radius: 2px;
	}
	.card.before::before {
		top: -3px;
	}
	.card.after::after {
		bottom: -3px;
	}
	.grip {
		cursor: grab;
		color: var(--ink-3);
		display: inline-flex;
	}
	.grip.off {
		visibility: hidden;
	}
	.chip.sync {
		background: transparent;
		border: 1px solid var(--rule);
		color: var(--ink-3);
	}
	.icon {
		display: inline-flex;
		color: var(--dir-color, var(--ink-2));
	}
	.main {
		flex: 1 1 14rem;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.6rem;
	}
	.name {
		font-weight: 700;
	}
	.meta {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.15rem;
	}
	.tools form {
		display: inline-flex;
	}
	.node.archived > .card {
		border-style: dashed;
		opacity: 0.75;
	}
	.chip.warn {
		background: color-mix(in srgb, var(--danger, #a3352b) 14%, transparent);
	}
	.danger {
		color: var(--danger, #a3352b);
	}
	.root-drop {
		margin-top: 0.6rem;
		padding: 0.7rem;
		border: 2px dashed var(--rule-strong);
		border-radius: var(--radius-sm);
		text-align: center;
		color: var(--ink-3);
	}
	.root-drop.into {
		border-color: var(--accent);
		color: var(--accent);
	}
	.hint,
	.empty {
		color: var(--ink-3);
		font-size: 0.9rem;
	}
	.check {
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
	}
</style>
