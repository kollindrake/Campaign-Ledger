<script lang="ts" module>
	export interface LibraryField {
		name: string;
		glyph: string;
		section: boolean;
		gmOnly: boolean;
	}
	export interface LibraryItem {
		id: string;
		name: string;
		description: string;
		/** edit page, or null when the viewer can only read */
		href: string | null;
		/** kinds of page it is for; empty = any */
		kinds: string[];
		fields: LibraryField[];
		used: number;
		createdAt: string | null;
		updatedAt: string;
		archived: boolean;
		gmOnly: boolean;
		/** directories that start new pages with it (templates only) */
		directories?: string[];
		/** starting text, as Markdown (templates only) */
		body?: string;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { exactTime, timeAgo } from '#lib/time';

	// The shared list behind Templates → Page Templates and Templates →
	// Property Kits: one search, filter, sort, preview, duplicate, archive,
	// import and export interface for both. Each page supplies its own
	// items, words and actions (?/duplicate, ?/archive, ?/import) and an
	// export endpoint; the server behind them is the existing template and
	// kit code.
	let {
		items,
		noun,
		kinds,
		canManage,
		newHref,
		exportHref,
		usedLabel,
		form = null,
		aside
	}: {
		items: LibraryItem[];
		/** 'template' | 'kit' */
		noun: { one: string; many: string };
		kinds: { value: string; label: string }[];
		canManage: boolean;
		newHref: string;
		exportHref: string;
		/** "page" / "entry" */
		usedLabel: { one: string; many: string };
		form?: { message?: string; error?: string } | null;
		aside?: Snippet;
	} = $props();

	let q = $state('');
	let kind = $state('');
	let status = $state<'active' | 'archived' | 'all'>('active');
	let sort = $state<'name' | 'updated' | 'used' | 'created'>('name');
	let previewing = $state<string | null>(null);

	const shown = $derived.by(() => {
		const needle = q.trim().toLocaleLowerCase();
		const list = items.filter(
			(i) =>
				(status === 'all' || (status === 'archived') === i.archived) &&
				(!kind || !i.kinds.length || i.kinds.includes(kind)) &&
				(!needle || [i.name, i.description, ...i.fields.map((f) => f.name)].some((v) => v.toLocaleLowerCase().includes(needle)))
		);
		const by: Record<typeof sort, (a: LibraryItem, b: LibraryItem) => number> = {
			name: (a, b) => a.name.localeCompare(b.name),
			updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
			created: (a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
			used: (a, b) => b.used - a.used || a.name.localeCompare(b.name)
		};
		return [...list].sort(by[sort]);
	});
	const archivedCount = $derived(items.filter((i) => i.archived).length);
	const kindLabel = (v: string) => kinds.find((k) => k.value === v)?.label ?? v;
	const count = (n: number, w: { one: string; many: string }) => `${n} ${n === 1 ? w.one : w.many}`;
	const fieldCount = (i: LibraryItem) => i.fields.filter((f) => !f.section).length;

	let fileInput = $state<HTMLInputElement>();
	let importForm = $state<HTMLFormElement>();
</script>

{#if form?.message}<p class="panel ok" role="status">{form.message}</p>{/if}
{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

{#if canManage}
	<div class="bar">
		<a class="btn primary" href={newHref}><Icon name="plus" size="sm" /> New {noun.one}</a>
		<form method="POST" action="?/import" enctype="multipart/form-data" bind:this={importForm} use:enhance>
			<label class="btn">
				<Icon name="chevron-up" size="sm" /> Import
				<input
					bind:this={fileInput}
					class="visually-hidden"
					type="file"
					name="file"
					accept="application/json,.json"
					onchange={() => fileInput?.files?.length && importForm?.requestSubmit()}
				/>
			</label>
		</form>
		{#if items.length}<a class="btn ghost" href={exportHref} download><Icon name="download" size="sm" /> Export all</a>{/if}
	</div>
{/if}

<div class="toolbar" role="search">
	<label class="search">
		<Icon name="search" size="sm" />
		<span class="visually-hidden">Search {noun.many}</span>
		<input type="search" bind:value={q} placeholder="Search {noun.many} and their fields" />
	</label>
	<label>
		<span>Kind</span>
		<select bind:value={kind}>
			<option value="">Any</option>
			{#each kinds as k (k.value)}<option value={k.value}>{k.label}</option>{/each}
		</select>
	</label>
	{#if canManage}
		<label>
			<span>Show</span>
			<select bind:value={status}>
				<option value="active">Active</option>
				<option value="archived">Archived ({archivedCount})</option>
				<option value="all">All</option>
			</select>
		</label>
	{/if}
	<label>
		<span>Sort</span>
		<select bind:value={sort}>
			<option value="name">Name</option>
			<option value="updated">Recently changed</option>
			<option value="created">Newest</option>
			<option value="used">Most used</option>
		</select>
	</label>
</div>
<p class="visually-hidden" role="status">{count(shown.length, noun)} shown</p>

<div class="layout" class:with-aside={!!aside}>
	<ul class="list">
		{#each shown as i (i.id)}
			<li class="panel item" class:archived={i.archived}>
				<div class="top">
					<h2 class="name">{#if i.href}<a href={i.href}>{i.name}</a>{:else}{i.name}{/if}</h2>
					{#each i.kinds as k}<span class="chip">{kindLabel(k)}</span>{:else}<span class="chip">Any kind</span>{/each}
					{#if i.gmOnly}<span class="chip gm">GM only</span>{/if}
					{#if i.archived}<span class="chip gm">Archived</span>{/if}
				</div>
				{#if i.description}<p class="desc">{i.description}</p>{/if}
				<p class="meta">
					<span>{count(fieldCount(i), { one: 'field', many: 'fields' })}</span>
					<span>used by {count(i.used, usedLabel)}</span>
					{#if i.createdAt}<span title={exactTime(i.createdAt)}>created {timeAgo(i.createdAt)}</span>{/if}
					<span title={exactTime(i.updatedAt)}>changed {timeAgo(i.updatedAt)}</span>
					{#if i.directories?.length}<span>default in {i.directories.join(', ')}</span>{/if}
				</p>
				<div class="actions">
					<button
						type="button"
						class="btn ghost small"
						aria-expanded={previewing === i.id}
						aria-controls="pv-{i.id}"
						onclick={() => (previewing = previewing === i.id ? null : i.id)}
					>
						<Icon name="file-text" size="sm" /> {previewing === i.id ? 'Hide preview' : 'Preview'}
					</button>
					{#if canManage}
						{#if i.href}<a class="btn ghost small" href={i.href}><Icon name="pencil" size="sm" /> Edit</a>{/if}
						<form method="POST" action="?/duplicate" use:enhance>
							<input type="hidden" name="id" value={i.id} />
							<button class="btn ghost small"><Icon name="plus" size="sm" /> Duplicate</button>
						</form>
						<form method="POST" action="?/archive" use:enhance>
							<input type="hidden" name="id" value={i.id} />
							{#if i.archived}<input type="hidden" name="restore" value="true" />{/if}
							<button class="btn ghost small"><Icon name={i.archived ? 'refresh-cw' : 'trash-2'} size="sm" /> {i.archived ? 'Restore' : 'Archive'}</button>
						</form>
						<a class="btn ghost small" href="{exportHref}?id={i.id}" download><Icon name="download" size="sm" /> Export</a>
					{/if}
				</div>
				{#if previewing === i.id}
					<div class="preview" id="pv-{i.id}">
						{#if i.fields.length}
							<ul class="fields" aria-label="Fields in {i.name}">
								{#each i.fields as f}
									{#if f.section}<li class="section">{f.name}</li>{:else}<li class:gm={f.gmOnly}><span class="glyph" aria-hidden="true">{f.glyph}</span> {f.name}{#if f.gmOnly}<span class="visually-hidden"> (GM only)</span>{/if}</li>{/if}
								{/each}
							</ul>
						{:else}
							<p class="muted">No fields.</p>
						{/if}
						{#if i.body !== undefined}
							<p class="kicker">Starting text</p>
							{#if i.body}<pre class="body">{i.body}</pre>{:else}<p class="muted">None.</p>{/if}
						{/if}
					</div>
				{/if}
			</li>
		{:else}
			<li class="panel empty">
				{#if items.length}Nothing matches. Clear the search or filters to see every {noun.one}.{:else}No {noun.many} yet.{/if}
			</li>
		{/each}
	</ul>
	{#if aside}{@render aside()}{/if}
</div>

<style>
	.bar,
	.toolbar,
	.actions,
	.top,
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
	}
	.bar {
		gap: 0.5rem;
		margin: 1rem 0 0.75rem;
	}
	.bar label.btn {
		cursor: pointer;
	}
	.bar label.btn:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.toolbar {
		gap: 0.5rem 0.9rem;
		margin: 0.5rem 0 1rem;
		font-size: 0.875rem;
	}
	.toolbar label {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-weight: 700;
		color: var(--ink-2);
	}
	.toolbar select,
	.search input {
		padding: 0.4rem 0.55rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		font-weight: 400;
	}
	.search {
		flex: 1 1 16rem;
		position: relative;
	}
	.search :global(svg) {
		position: absolute;
		left: 0.6rem;
		color: var(--ink-3);
	}
	.search input {
		width: 100%;
		padding-left: 2rem;
	}
	.layout {
		display: grid;
		gap: 1.2rem;
		align-items: start;
	}
	.layout.with-aside {
		grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
	}
	@media (max-width: 60rem) {
		.layout.with-aside {
			grid-template-columns: 1fr;
		}
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.item {
		padding: 0.8rem 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.archived {
		opacity: 0.78;
	}
	.top {
		gap: 0.3rem 0.5rem;
	}
	.name {
		margin: 0 0.25rem 0 0;
		font-size: 1.1rem;
	}
	.desc {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.9rem;
	}
	.meta {
		margin: 0;
		gap: 0.1rem 0.9rem;
		color: var(--ink-3);
		font-size: 0.8125rem;
	}
	.actions {
		gap: 0.3rem;
		margin-top: 0.15rem;
	}
	.actions form {
		display: contents;
	}
	.small {
		min-height: 2.1rem;
		padding: 0.2rem 0.6rem;
		font-size: 0.8125rem;
	}
	.preview {
		border-top: var(--border-w, 1px) solid var(--rule);
		margin-top: 0.35rem;
		padding-top: 0.6rem;
	}
	.fields {
		list-style: none;
		margin: 0 0 0.5rem;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		font-size: 0.85rem;
	}
	.fields li {
		padding: 0.15rem 0.55rem;
		border-radius: 999px;
		background: var(--surface-2);
	}
	.fields li.gm {
		box-shadow: inset 0 0 0 1px var(--rule-strong);
		font-style: italic;
	}
	.fields li.section {
		flex-basis: 100%;
		background: none;
		padding: 0.3rem 0 0;
		font-weight: 700;
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	.glyph {
		color: var(--ink-3);
	}
	.body {
		margin: 0.25rem 0 0;
		padding: 0.6rem 0.75rem;
		max-height: 16rem;
		overflow: auto;
		white-space: pre-wrap;
		font-size: 0.85rem;
		background: var(--paper);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius-sm);
	}
	.muted,
	.empty {
		color: var(--ink-3);
	}
	.empty {
		padding: 0.9rem 1rem;
	}
	.ok {
		padding: 0.6rem 0.9rem;
		border-left: 4px solid var(--tone-ally, var(--accent));
	}
</style>
