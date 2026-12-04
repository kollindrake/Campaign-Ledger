<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { iconSvg } from '#lib/map/icons';
	import type { MapFolderView, MapSummaryView } from '#lib/map/types';
	import { timeAgo } from '#lib/time';

	let { data, form } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);
	const active = $derived(data.maps.filter((m) => !m.archived));
	const archived = $derived(data.maps.filter((m) => m.archived));
	const defaultMap = $derived(active.find((m) => m.isDefault) ?? null);
	const childrenOf = (id: string | null) => data.folders.filter((f) => f.parentId === id);
	const mapsIn = (id: string | null) => active.filter((m) => m.folderId === id);
	/** maps anywhere under this folder (players' folder list is already trimmed on the server) */
	const countIn = (id: string): number => mapsIn(id).length + childrenOf(id).reduce((n, c) => n + countIn(c.id), 0);
	const folderPath = (f: MapFolderView): string => {
		const parts = [f.name];
		for (let p = data.folders.find((x) => x.id === f.parentId); p; p = data.folders.find((x) => x.id === p!.parentId)) parts.unshift(p.name);
		return parts.join(' / ');
	};
	let editing = $state<string | null>(null);
</script>

<svelte:head><title>Maps · {data.campaign.name}</title></svelte:head>

{#snippet card(m: MapSummaryView)}
	<li class="map-card panel">
		<a class="thumb" href="{base}/maps/{m.id}" aria-label="Open {m.name}">
			{#if m.imageUrl}<img src={m.imageUrl} alt="" loading="lazy" decoding="async" />{:else}<span class="no-image">{@html iconSvg('map', 40, 1.4)}</span>{/if}
		</a>
		<div class="card-body">
			<h3><a href="{base}/maps/{m.id}">{m.name}</a></h3>
			<p class="chips">
				<span class="chip">{m.kindLabel}</span>
				{#if m.isDefault}<span class="chip accent">Default</span>{/if}
				{#if m.gmOnly}<span class="chip gm">GM only</span>{/if}
			</p>
			{#if m.summary}<p class="summary">{m.summary}</p>{/if}
			<p class="meta">{m.markerCount} marker{m.markerCount === 1 ? '' : 's'}{data.canManage ? ` · updated ${timeAgo(m.updatedAt)}` : ''}</p>
		</div>
		{#if data.canManage}
			<div class="card-actions">
				<a class="btn small ghost" href="{base}/maps/{m.id}/edit"><Icon name="settings" size={16} /> Settings</a>
				{#if !m.isDefault}
					<form method="POST" action="?/setDefault" use:enhance>
						<input type="hidden" name="id" value={m.id} />
						<button class="btn small ghost"><Icon name="star" size={16} /> Make default</button>
					</form>
				{/if}
			</div>
		{/if}
	</li>
{/snippet}

{#snippet folder(f: MapFolderView, depth: number)}
	{#if data.canManage || countIn(f.id)}
		<section class="folder" style="--depth:{depth}" aria-labelledby="mf-{f.id}">
			<h2 id="mf-{f.id}" class:sub={depth > 0}>{f.name} <span class="count">{countIn(f.id)}</span></h2>
			{#if mapsIn(f.id).length}
				<ul class="grid">{#each mapsIn(f.id) as m (m.id)}{@render card(m)}{/each}</ul>
			{:else if !childrenOf(f.id).length}
				<p class="empty">No maps in this category yet.</p>
			{/if}
			{#each childrenOf(f.id) as c (c.id)}{@render folder(c, depth + 1)}{/each}
		</section>
	{/if}
{/snippet}

<div class="page maps-index">
	<p class="kicker">Atlas</p>
	<div class="head">
		<h1>Maps</h1>
		{#if data.canManage}
			<div class="head-actions">
				<a class="btn" href="{base}/maps/categories"><Icon name="list" size={18} /> Marker categories</a>
				<a class="btn primary" href="{base}/maps/new"><Icon name="plus" size={18} /> New map</a>
			</div>
		{/if}
	</div>
	<p class="lede">Maps of the world, with markers that lead to the places, people and quests in the ledger.</p>

	{#if form?.done}<p class="notice" role="status">{form.done}</p>{/if}
	{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}

	{#if defaultMap}
		<a class="featured panel" href="{base}/maps/{defaultMap.id}">
			{#if defaultMap.imageUrl}<img src={defaultMap.imageUrl} alt="" decoding="async" />{/if}
			<span class="featured-text">
				<span class="kicker">Default map</span>
				<strong>{defaultMap.name}</strong>
				<span class="open">Open map <Icon name="chevron" size={16} /></span>
			</span>
		</a>
	{/if}

	{#if active.length || (data.canManage && data.folders.length)}
		{#if mapsIn(null).length}
			<ul class="grid">{#each mapsIn(null) as m (m.id)}{@render card(m)}{/each}</ul>
		{/if}
		{#each childrenOf(null) as f (f.id)}{@render folder(f, 0)}{/each}
	{:else}
		<p class="empty">{data.canManage ? 'No maps yet. Upload a map image to start your atlas.' : 'No maps have been shared yet.'}</p>
	{/if}

	{#if data.canManage}
		<details class="manage panel">
			<summary><Icon name="list" size={18} /> Map categories</summary>
			<p class="hint">Group maps into nested categories, such as continents, regions and cities. Deleting a category moves its maps up a level.</p>
			{#if data.folders.length}
				<ul class="folder-list">
					{#each data.folders as f (f.id)}
						<li>
							{#if editing === f.id}
								<form class="ledger-form inline" method="POST" action="?/updateFolder" use:enhance={() => async ({ update }) => { await update(); editing = null; }}>
									<input type="hidden" name="id" value={f.id} />
									<label class="visually-hidden" for="fn-{f.id}">Name</label>
									<input id="fn-{f.id}" name="name" value={f.name} required maxlength="80" />
									<label class="visually-hidden" for="fp-{f.id}">Inside</label>
									<select id="fp-{f.id}" name="parentId">
										<option value="">Top level</option>
										{#each data.folders.filter((x) => x.id !== f.id) as p (p.id)}<option value={p.id} selected={p.id === f.parentId}>{folderPath(p)}</option>{/each}
									</select>
									<button class="btn small primary">Save</button>
									<button type="button" class="btn small ghost" onclick={() => (editing = null)}>Cancel</button>
								</form>
							{:else}
								<span class="folder-name">{folderPath(f)}</span>
								<button class="btn small ghost" onclick={() => (editing = f.id)}><Icon name="edit" size={16} /> Edit</button>
								<form method="POST" action="?/deleteFolder" use:enhance>
									<input type="hidden" name="id" value={f.id} />
									<button class="btn small ghost danger"><Icon name="trash" size={16} /> Delete</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<form class="ledger-form inline" method="POST" action="?/createFolder" use:enhance>
				<label class="visually-hidden" for="new-folder">New category name</label>
				<input id="new-folder" name="name" placeholder="New category name" required maxlength="80" />
				<label class="visually-hidden" for="new-folder-parent">Inside</label>
				<select id="new-folder-parent" name="parentId">
					<option value="">Top level</option>
					{#each data.folders as p (p.id)}<option value={p.id}>{folderPath(p)}</option>{/each}
				</select>
				<button class="btn small"><Icon name="plus" size={16} /> Add category</button>
			</form>
		</details>

		{#if archived.length}
			<details class="manage panel">
				<summary><Icon name="bag" size={18} /> Archived maps ({archived.length})</summary>
				<p class="hint">Archived maps are hidden from players. Open one's settings to restore or delete it.</p>
				<ul class="grid">{#each archived as m (m.id)}{@render card(m)}{/each}</ul>
			</details>
		{/if}

		{#if data.canConfigure}
			<details class="manage panel">
				<summary><Icon name="settings" size={18} /> Map permissions</summary>
				<form class="ledger-form" method="POST" action="?/settings" use:enhance={() => async ({ update }) => update({ reset: false })}>
					<label class="check"><input type="checkbox" name="assistantsManage" checked={data.settings.assistantsManage} /> Assistant Game Masters can create, edit and delete maps and markers</label>
					<p class="hint">Players can only view maps and markers that are shared with them.</p>
					<div class="actions"><button class="btn small primary">Save</button></div>
				</form>
			</details>
		{/if}
	{/if}
</div>

<style>
	.maps-index {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
		justify-content: space-between;
	}
	.head-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.lede {
		color: var(--ink-2);
		max-width: 46rem;
		margin: 0;
	}
	.notice {
		margin: 0;
		color: var(--tone-ally);
		font-weight: 700;
	}
	.featured {
		position: relative;
		display: block;
		height: clamp(9rem, 26vw, 15rem);
		overflow: hidden;
		color: #fff;
		text-decoration: none;
		background: var(--surface-3);
	}
	.featured img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.featured-text {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 2.5rem 1.1rem 0.9rem;
		background: linear-gradient(transparent, rgb(0 0 0 / 0.72));
	}
	.featured-text .kicker {
		color: rgb(255 255 255 / 0.8);
	}
	.featured strong {
		font-family: var(--font-display);
		font-size: 1.6rem;
	}
	.open {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		font-weight: 700;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: 0.9rem;
	}
	.map-card {
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.thumb {
		display: block;
		aspect-ratio: 16 / 10;
		background: var(--surface-2);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.no-image {
		display: grid;
		place-items: center;
		height: 100%;
		color: var(--ink-3);
	}
	.card-body {
		padding: 0.7rem 0.85rem 0.4rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.card-body h3 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.1rem;
	}
	.card-body h3 a {
		color: inherit;
		text-decoration: none;
	}
	.card-body h3 a:hover {
		text-decoration: underline;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin: 0;
	}
	.summary {
		margin: 0;
		color: var(--ink-2);
		font-size: 0.9rem;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.meta {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.card-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		padding: 0 0.5rem 0.5rem;
		margin-top: auto;
	}
	.folder {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-left: calc(var(--depth) * 0.9rem);
		border-left: calc(min(var(--depth), 1) * 2px) solid var(--rule);
	}
	.folder h2 {
		margin: 0.5rem 0 0;
		font-family: var(--font-display);
		font-size: 1.3rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.folder h2.sub {
		font-size: 1.1rem;
	}
	.count {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--ink-3);
		background: var(--surface-2);
		border-radius: 999px;
		padding: 0.05rem 0.5rem;
	}
	.manage {
		padding: 0.75rem 1rem;
	}
	.manage summary {
		cursor: pointer;
		font-weight: 700;
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.manage[open] summary {
		margin-bottom: 0.6rem;
	}
	.hint {
		color: var(--ink-3);
		font-size: 0.875rem;
		margin: 0 0 0.6rem;
	}
	.folder-list {
		list-style: none;
		padding: 0;
		margin: 0 0 0.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.folder-list li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.folder-name {
		flex: 1 1 12rem;
		font-weight: 700;
	}
	.ledger-form.inline {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.ledger-form.inline input,
	.ledger-form.inline select {
		width: auto !important;
		flex: 1 1 10rem;
	}
</style>
