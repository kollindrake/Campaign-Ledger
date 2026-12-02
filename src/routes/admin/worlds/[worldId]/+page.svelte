<script lang="ts">
	import { applyAction, deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import { KINDS } from '#lib/nav';
	import type { DirNode } from '#lib/server/directories';
	let { data, form } = $props();

	// ----- filter -----
	let filter = $state('');
	const q = $derived(filter.trim().toLocaleLowerCase());
	const pageHit = (p: DirNode['pages'][number]) => !q || p.name.toLocaleLowerCase().includes(q);
	const dirHit = (d: DirNode): boolean => !q || d.name.toLocaleLowerCase().includes(q) || d.pages.some(pageHit) || d.children.some(dirHit);

	// ----- collapsed directories, remembered in this browser -----
	const KEY = $derived(`ledger.explorer.${data.world.id}`);
	let closed = $state<Record<string, boolean>>({});
	$effect(() => {
		try {
			closed = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		} catch {
			/* storage unavailable */
		}
	});
	function toggle(id: string, open: boolean) {
		closed = { ...closed, [id]: !open };
		try {
			localStorage.setItem(KEY, JSON.stringify(closed));
		} catch {
			/* storage unavailable */
		}
	}

	// ----- drag and drop (the same moves are on each page's and directory's settings) -----
	let dragging = $state<{ type: 'page' | 'dir'; id: string; name: string } | null>(null);
	let over = $state<string | null>(null);
	let status = $state('');
	async function post(action: string, fields: Record<string, string>) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(fields)) fd.append(k, v);
		const res = await fetch(`?/${action}`, { method: 'POST', body: fd, headers: { 'x-sveltekit-action': 'true' } });
		const result = deserialize(await res.text());
		await applyAction(result);
		if (result.type === 'success') await invalidateAll();
	}
	async function drop(targetDir: string | null) {
		const d = dragging;
		dragging = null;
		over = null;
		if (!d) return;
		if (d.type === 'page') await post('movePage', { id: d.id, directoryId: targetDir ?? '' });
		else if (d.id !== targetDir) await post('moveDirectory', { id: d.id, parentId: targetDir ?? '' });
	}
	const dropTarget = (id: string | null) => ({
		ondragover: (e: DragEvent) => {
			if (!dragging) return;
			e.preventDefault();
			over = id ?? '__root__';
		},
		ondragleave: () => (over = null),
		ondrop: (e: DragEvent) => {
			e.preventDefault();
			void drop(id);
		}
	});
	const start = (type: 'page' | 'dir', id: string, name: string) => (e: DragEvent) => {
		dragging = { type, id, name };
		e.dataTransfer?.setData('text/plain', name);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		status = `Moving ${name}. Drop it on a directory.`;
	};

	$effect(() => {
		if (form?.moved) status = `Moved: ${form.moved}`;
		else if (form?.moveError) status = form.moveError;
	});

	const scopeName = (cid: string | null) => (cid ? (data.campaigns.find((c) => c.id === cid)?.name ?? 'a campaign') : null);
	const base = $derived(`/admin/worlds/${data.world.id}`);
	let newKind = $state('character');
</script>

<svelte:head><title>Manage {data.world.name}</title></svelte:head>

<div class="head">
	<h1>{data.world.name}</h1>
	<p class="meta">{data.pageCount} pages · {data.campaigns.length} {data.campaigns.length === 1 ? 'campaign' : 'campaigns'}</p>
</div>

<div class="cols">
	<section class="explorer panel" aria-labelledby="ex-h">
		<div class="bar">
			<h2 id="ex-h">Knowledge base</h2>
			<label class="visually-hidden" for="ex-filter">Filter directories and pages</label>
			<input id="ex-filter" type="search" placeholder="Filter…" bind:value={filter} />
			<a class="btn ghost" href={data.showArchived ? '?' : '?archived=1'} data-sveltekit-noscroll>{data.showArchived ? 'Hide archived' : `Show archived (${data.archivedCount})`}</a>
		</div>
		<p class="status" role="status" aria-live="polite">{status}</p>

		<div class="root-drop" class:over={over === '__root__'} {...dropTarget(null)}>Drop here to move to the top level</div>

		{#snippet pageRow(p: DirNode['pages'][number])}
			{#if pageHit(p)}
				<li class="page" draggable="true" ondragstart={start('page', p.id, p.name)} ondragend={() => (dragging = null)}>
					<span class="grip" aria-hidden="true"><Icon name={KINDS[p.kind].icon} size={16} /></span>
					<a href="{base}/pages/{p.id}">{p.name}</a>
					{#if p.gmOnly}<span class="chip gm">GM only</span>{/if}
					{#if p.campaignId}<span class="chip" title="Only this campaign sees it">{scopeName(p.campaignId)}</span>{/if}
					{#if p.parentId}<span class="chip" title="Sits below another page">child page</span>{/if}
					<a class="read" href="/worlds/{data.world.slug}/pages/{p.slug}" aria-label="Read {p.name}"><Icon name="book" size={15} /></a>
				</li>
			{/if}
		{/snippet}

		{#snippet dirRow(d: DirNode)}
			{#if dirHit(d)}
				<li class="dir" class:archived={d.archived} style:--dir-color={d.color}>
					<details open={!!q || !closed[d.id]} ontoggle={(e) => !q && toggle(d.id, e.currentTarget.open)}>
						<summary class:over={over === d.id} draggable="true" ondragstart={start('dir', d.id, d.name)} ondragend={() => (dragging = null)} {...dropTarget(d.id)}>
							<Icon name={d.icon} size={18} />
							<span class="dname">{d.name}</span>
							<span class="count">{d.total}</span>
							{#if d.gmOnly}<span class="chip gm">GM only</span>{:else if d.inherited}<span class="chip gm" title="A directory above it is GM only or archived">hidden above</span>{/if}
							{#if d.archived}<span class="chip">Archived</span>{/if}
							<a class="settings" href="{base}/directories/{d.id}" aria-label="{d.name} settings"><Icon name="settings" size={15} /></a>
						</summary>
						<ul class="tree">
							{#each d.children as c (c.id)}{@render dirRow(c)}{/each}
							{#each d.pages as p (p.id)}{@render pageRow(p)}{/each}
							{#if !d.children.length && !d.pages.length}<li class="none">Empty</li>{/if}
						</ul>
						<div class="row-actions">
							<a href="?parent={d.id}#new-dir">New subdirectory</a>
							<a href="/worlds/{data.world.slug}/directories/{d.slug}">Landing page</a>
							<form method="POST" action="?/archive" use:enhance>
								<input type="hidden" name="id" value={d.id} />
								{#if d.archived}<input type="hidden" name="restore" value="true" /><button class="link">Restore</button>{:else}<button class="link">Archive</button>{/if}
							</form>
						</div>
					</details>
				</li>
			{/if}
		{/snippet}

		<ul class="tree top">
			{#each data.tree as d (d.id)}{@render dirRow(d)}{/each}
		</ul>
		{#if data.loose.length}
			<h3>Not in a directory</h3>
			<ul class="tree">{#each data.loose as p (p.id)}{@render pageRow(p)}{/each}</ul>
		{/if}
		<p class="hint">Drag pages and directories onto a directory to move them, or use each one’s settings. Moving never changes a page’s address, links or connections.</p>
	</section>

	<div class="side">
		<section class="panel" aria-labelledby="new-page-h">
			<h2 id="new-page-h">New page</h2>
			<form method="POST" action="?/newPage" class="ledger-form" use:enhance>
				<div class="field"><label for="np-name">Name</label><input id="np-name" name="name" required maxlength="120" /></div>
				<div class="row">
					<div class="field">
						<label for="np-kind">Kind</label>
						<select id="np-kind" name="kind" bind:value={newKind}>{#each data.kinds as k (k.value)}<option value={k.value}>{k.label}</option>{/each}</select>
					</div>
					<div class="field">
						<label for="np-dir">Directory</label>
						<select id="np-dir" name="directoryId">
							<option value="">Default for the kind</option>
							{#each data.directories as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
						</select>
					</div>
				</div>
				<div class="field"><label for="np-summary">Summary</label><input id="np-summary" name="summary" maxlength="400" /></div>
				{#if data.templates.some((t) => t.kind === newKind)}
					<div class="field">
						<label for="np-tpl">Template</label>
						<select id="np-tpl" name="templateId">
							<option value="">Default for the directory</option>
							<option value="none">No template</option>
							{#each data.templates.filter((t) => t.kind === newKind) as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
						</select>
					</div>
				{/if}
				<div class="row">
					<div class="field">
						<label for="np-scope">Who shares it</label>
						<select id="np-scope" name="scope">
							<option value="world">The whole world</option>
							{#each data.campaigns as c (c.id)}<option value={c.id}>{c.name} only</option>{/each}
						</select>
					</div>
					<div class="field">
						<label for="np-vis">Visibility</label>
						<select id="np-vis" name="visibility"><option value="gm">GM only (draft)</option><option value="members">Shared with players</option></select>
					</div>
				</div>
				{#if form?.pageError}<p class="form-error" role="alert">{form.pageError}</p>{/if}
				<div class="actions"><button class="btn primary">Create page</button></div>
			</form>
		</section>

		<section class="panel" aria-labelledby="new-dir-h" id="new-dir">
			<h2 id="new-dir-h">New directory</h2>
			<form method="POST" action="?/newDirectory" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: true })}>
				<div class="field"><label for="nd-name">Name</label><input id="nd-name" name="name" required maxlength="80" /></div>
				<div class="row">
					<div class="field">
						<label for="nd-parent">Inside</label>
						<select id="nd-parent" name="parentId">
							<option value="">Top level</option>
							{#each data.directories as o (o.id)}<option value={o.id} selected={o.id === data.newParent}>{o.label}</option>{/each}
						</select>
					</div>
					<div class="field">
						<label for="nd-kind">New pages default to</label>
						<select id="nd-kind" name="defaultKind"><option value="">No default</option>{#each data.allKinds as k (k.value)}<option value={k.value}>{k.label}</option>{/each}</select>
					</div>
				</div>
				<div class="row">
					<div class="field">
						<label for="nd-vis">Visibility</label>
						<select id="nd-vis" name="visibility"><option value="members">Shared with players</option><option value="gm">GM only, with everything inside</option></select>
					</div>
					<div class="field">
						<label for="nd-sort">Sort pages</label>
						<select id="nd-sort" name="sort"><option value="name">Name, A to Z</option><option value="manual">By hand</option><option value="updated">Recently updated first</option><option value="created">Newest first</option></select>
					</div>
				</div>
				<input type="hidden" name="icon" value="book" />
				{#if form?.dirError}<p class="form-error" role="alert">{form.dirError}</p>{/if}
				{#if form?.dirCreated}<p class="ok" role="status">Created {form.dirCreated}.</p>{/if}
				<div class="actions"><button class="btn primary">Create directory</button></div>
			</form>
		</section>

		<section class="panel" aria-labelledby="world-h">
			<h2 id="world-h">World</h2>
			<form method="POST" action="?/world" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<div class="field"><label for="w-name">Name</label><input id="w-name" name="name" required maxlength="120" value={data.world.name} /></div>
				<div class="field"><label for="w-summary">Summary</label><input id="w-summary" name="summary" maxlength="400" value={data.world.summary} /></div>
				<p class="hint">Address: /worlds/{data.world.slug}</p>
				{#if form?.worldError}<p class="form-error" role="alert">{form.worldError}</p>{/if}
				{#if form?.worldSaved}<p class="ok" role="status">Saved.</p>{/if}
				<div class="actions"><button class="btn">Save</button></div>
			</form>
			{#if data.campaigns.length}
				<h3>Campaigns</h3>
				<ul class="plain">{#each data.campaigns as c (c.id)}<li>{#if c.member}<a href="/c/{c.slug}">{c.name}</a>{:else}{c.name}{/if}</li>{/each}</ul>
			{/if}
		</section>
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 1rem;
	}
	.meta {
		color: var(--ink-3);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(18rem, 1fr);
		gap: 1.5rem;
		align-items: start;
	}
	@media (max-width: 60rem) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.panel {
		padding: 1rem 1.2rem;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 1.2rem;
	}
	h2 {
		font-size: 1.2rem;
		margin: 0 0 0.6rem;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.bar h2 {
		flex: 1;
		margin: 0;
	}
	.bar input {
		min-height: 2.3rem;
		padding: 0.3rem 0.6rem;
		border-radius: 6px;
		border: 1px solid var(--rule-strong);
		background: var(--surface);
		color: var(--ink);
	}
	.status {
		min-height: 1.4rem;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.root-drop {
		border: 1px dashed var(--rule-strong);
		border-radius: 6px;
		padding: 0.3rem 0.6rem;
		font-size: 0.85rem;
		color: var(--ink-3);
		margin-bottom: 0.5rem;
	}
	.tree {
		list-style: none;
		margin: 0;
		padding: 0 0 0 1.1rem;
	}
	.tree.top {
		padding-left: 0;
	}
	summary {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.3rem 0.4rem;
		border-radius: 6px;
		cursor: pointer;
		border-left: 3px solid var(--dir-color, transparent);
	}
	summary:hover {
		background: var(--surface-2);
	}
	.over,
	.root-drop.over {
		background: var(--accent-soft);
		outline: 2px solid var(--accent);
	}
	.dname {
		font-weight: 700;
	}
	.count {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.settings {
		margin-left: auto;
		color: var(--ink-3);
	}
	.archived > details > summary .dname {
		color: var(--ink-3);
		text-decoration: line-through;
	}
	.page {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.2rem 0.4rem;
		border-radius: 6px;
	}
	.page:hover {
		background: var(--surface-2);
	}
	.grip {
		color: var(--ink-3);
		cursor: grab;
		display: inline-flex;
	}
	.read {
		margin-left: auto;
		color: var(--ink-3);
	}
	.none {
		color: var(--ink-3);
		font-size: 0.85rem;
		padding: 0.2rem 0.4rem;
	}
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
		padding: 0.2rem 0 0.4rem 1.5rem;
		font-size: 0.85rem;
	}
	.row-actions form {
		display: inline;
	}
	.link {
		border: 0;
		background: none;
		padding: 0;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
		margin-top: 0.8rem;
	}
	.ok {
		color: var(--tone-ally);
	}
	.plain {
		list-style: none;
		padding: 0;
	}
</style>
