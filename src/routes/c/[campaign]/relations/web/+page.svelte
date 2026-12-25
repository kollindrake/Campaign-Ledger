<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import Art from '#lib/components/Art.svelte';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Modal from '#lib/components/relations/Modal.svelte';
	import RelationForm from '#lib/components/relations/RelationForm.svelte';
	import RelationWeb, { type WebSelection } from '#lib/components/relations/RelationWeb.svelte';
	import { KINDS } from '#lib/nav';
	import { CREATABLE, TONE_INFO } from '#lib/relations';
	import type { EntryKind } from '#lib/types';

	let { data } = $props();
	const base = $derived(`/c/${data.campaign.slug}`);

	let web = $state<RelationWeb>();
	let selected = $state<WebSelection>(null);
	let showLabels = $state(true);
	let showAll = $state(false);
	let pinned = $state<string[]>([]);
	let status = $state('');

	const connected = $derived(new Set(data.relations.flatMap((r) => [r.from.id, r.to.id])));
	const nodes = $derived(data.entries.filter((e) => connected.has(e.id) || showAll || pinned.includes(e.id)));
	const unconnected = $derived(data.entries.filter((e) => !connected.has(e.id)).length);

	const selNode = $derived(selected?.type === 'node' ? data.entries.find((e) => e.id === selected!.id) : undefined);
	const selEdge = $derived(selected?.type === 'edge' ? data.relations.find((r) => r.id === selected!.id) : undefined);
	const selNodeRelations = $derived(selNode ? data.relations.filter((r) => r.from.id === selNode.id || r.to.id === selNode.id) : []);

	// ?focus=<entry id> opens the web on one entry (linked from entry pages)
	onMount(() => {
		const f = new URL(location.href).searchParams.get('focus');
		if (f && data.entries.some((e) => e.id === f)) {
			if (!connected.has(f)) pinned = [...pinned, f];
			selected = { type: 'node', id: f };
			setTimeout(() => web?.reveal(f), 50);
		}
	});

	// ---- menus ----
	let menu = $state<'add' | 'download' | null>(null);
	function toggleMenu(m: 'add' | 'download') {
		menu = menu === m ? null : m;
	}
	function onDocClick(e: MouseEvent) {
		if (menu && !(e.target as Element).closest('.menu-wrap')) menu = null;
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && menu) menu = null;
	}

	// ---- create: new relation, new entry ----
	let modal = $state<'relation' | 'entry' | null>(null);
	let relFrom = $state('');
	function newRelation(from = '') {
		relFrom = from;
		modal = 'relation';
		menu = null;
	}
	let entryConnect = $state('');
	let entryKind = $state<EntryKind>('character');
	let entryError = $state('');
	let entryPending = $state(false);
	function newEntry() {
		entryConnect = selNode?.id ?? '';
		entryError = '';
		modal = 'entry';
		menu = null;
	}

	// ---- export ----
	let exporting = $state<'' | 'png' | 'pdf'>('');
	async function download(kind: 'png' | 'pdf') {
		menu = null;
		exporting = kind;
		status = '';
		try {
			await (kind === 'png' ? web!.exportPng() : web!.exportPdf());
			status = kind === 'png' ? 'Saved the web as an image.' : 'Saved the web as a PDF.';
		} catch {
			status = 'Could not save the web. Try again.';
		} finally {
			exporting = '';
		}
	}
</script>

<svelte:head><title>Relations web · {data.campaign.name}</title></svelte:head>
<svelte:document onclick={onDocClick} onkeydown={onKey} />

<div class="page">
	<header class="head">
		<div>
			<nav class="crumbs" aria-label="Breadcrumb"><a href="{base}/relations">Relations</a></nav>
			<h1>Relations web</h1>
		</div>
		<div class="toolbar" role="toolbar" aria-label="Web tools">
			{#if data.isGm}
				<div class="menu-wrap">
					<button class="btn primary" aria-haspopup="menu" aria-expanded={menu === 'add'} onclick={() => toggleMenu('add')}><Icon name="plus" size="md" /> Add</button>
					{#if menu === 'add'}
						<ul class="menu panel" role="menu">
							<li role="none">
								<button role="menuitem" onclick={newEntry}>
									<Icon name="scroll" size="md" />
									<span><strong>New entry</strong><small>A character, place, faction or article{selNode ? `, connected to ${selNode.name}` : ''}</small></span>
								</button>
							</li>
							<li role="none">
								<button role="menuitem" onclick={() => newRelation(selNode?.id ?? '')}>
									<Icon name="link" size="md" />
									<span><strong>Connect two entries</strong><small>Say how two existing entries relate</small></span>
								</button>
							</li>
						</ul>
					{/if}
				</div>
			{/if}
			<span class="group">
				<button class="btn icon" onclick={() => web?.zoom(1 / 1.25)} aria-label="Zoom out" title="Zoom out">−</button>
				<button class="btn icon" onclick={() => web?.zoom(1.25)} aria-label="Zoom in" title="Zoom in"><Icon name="plus" size="sm" /></button>
				<button class="btn icon" onclick={() => web?.fit()} aria-label="Fit the whole web" title="Fit the whole web"><Icon name="maximize" size="md" /></button>
			</span>
			<button class="btn" aria-pressed={showLabels} onclick={() => (showLabels = !showLabels)}>Labels</button>
			{#if unconnected}
				<button class="btn" aria-pressed={showAll} onclick={() => (showAll = !showAll)} title="Show entries that have no relations yet">Unconnected ({unconnected})</button>
			{/if}
			<div class="menu-wrap">
				<button class="btn" aria-haspopup="menu" aria-expanded={menu === 'download'} onclick={() => toggleMenu('download')} disabled={!!exporting || !nodes.length}>
					<Icon name="download" size="md" /> {exporting ? 'Saving…' : 'Download'}
				</button>
				{#if menu === 'download'}
					<ul class="menu panel right" role="menu">
						<li role="none">
							<button role="menuitem" onclick={() => download('png')}><Icon name="image" size="md" /><span><strong>Image (PNG)</strong><small>The whole web, for sharing or a VTT handout</small></span></button>
						</li>
						<li role="none">
							<button role="menuitem" onclick={() => download('pdf')}><Icon name="file-text" size="md" /><span><strong>PDF</strong><small>One A4 page, ready to print</small></span></button>
						</li>
					</ul>
				{/if}
			</div>
		</div>
	</header>
	<p class="status" role="status">{status}</p>

	<div class="stage panel">
		{#if nodes.length}
			<RelationWeb bind:this={web} {nodes} edges={data.relations} {selected} onSelect={(s) => (selected = s)} {showLabels} title={data.campaign.name} />
		{:else}
			<div class="empty-state">
				<Icon name="network" size={32} />
				<p>No relations to draw yet.</p>
				{#if data.isGm}<button class="btn primary" onclick={() => newRelation()}><Icon name="plus" size="md" /> Connect two entries</button>{/if}
			</div>
		{/if}

		<div class="legend" aria-hidden="true">
			{#each Object.entries(TONE_INFO) as [t, info] (t)}
				<span class="lg tone-{t}"><svg width="24" height="8"><line x1="1" y1="4" x2="23" y2="4" /></svg>{info.label}</span>
			{/each}
			{#if data.isGm}<span class="lg gm"><span class="ring"></span>GM only</span>{/if}
		</div>

		{#if selNode || selEdge}
			<aside class="preview panel" aria-label={selNode ? `Preview: ${selNode.name}` : 'Relation'}>
				<button class="close" onclick={() => (selected = null)} aria-label="Close preview"><Icon name="x" size="md" /></button>
				{#if selNode}
					<header class="p-head">
						<Art art={selNode.image} picture={selNode.picture} crop="face" class="p-art" fallback={selNode.name} />
						<div>
							<p class="kicker">{KINDS[selNode.kind].singular} {#if selNode.gmOnly}<span class="chip gm">GM only</span>{/if}</p>
							<h2>{selNode.name}</h2>
						</div>
					</header>
					{#if selNode.summary}<p class="p-sum">{selNode.summary}</p>{/if}
					<div class="p-actions">
						<a class="btn" href="{base}/e/{entryKey(selNode)}">Open entry <Icon name="chevron-right" size="sm" /></a>
						{#if data.isGm}<button class="btn ghost" onclick={() => newRelation(selNode!.id)}><Icon name="link" size="sm" /> Connect…</button>{/if}
					</div>
					<h3 class="kicker">{selNodeRelations.length ? `Relations (${selNodeRelations.length})` : 'No relations yet'}</h3>
					<ul class="p-rels">
						{#each selNodeRelations as r (r.id)}
							{@const out = r.from.id === selNode.id}
							{@const other = out ? r.to : r.from}
							<li class="tone-{r.tone}">
								<button onclick={() => (selected = { type: 'edge', id: r.id })}>
									<span class="sw" aria-hidden="true"></span>
									{#if out}<span><em>{r.label}</em> {other.name}</span>
									{:else if r.reverseLabel}<span><em>{r.reverseLabel}</em> {other.name}</span>
									{:else}<span>{other.name} <em>{r.label}</em> {selNode.name}</span>{/if}
									{#if !r.playersSee}<span class="chip gm" title={r.gmOnly ? 'GM-only relation' : 'One end is GM only'}>GM</span>{/if}
								</button>
							</li>
						{/each}
					</ul>
				{:else if selEdge}
					<p class="kicker">Relation {#if selEdge.gmOnly}<span class="chip gm">GM only</span>{/if}</p>
					{#if data.isGm}
						{#key selEdge.id}
							<RelationForm
								entries={data.pickable}
								types={data.relationTypes}
								relation={selEdge}
								compact
								onDone={(m) => {
									status = m;
									if (m.includes('deleted')) selected = null;
								}}
								onCancel={() => (selected = null)}
							/>
						{/key}
					{:else}
						<p class="sentence"><EntryLink ref={selEdge.from} /> <em>{selEdge.label}</em> <EntryLink ref={selEdge.to} /></p>
						{#if selEdge.reverseLabel}<p class="sentence"><EntryLink ref={selEdge.to} /> <em>{selEdge.reverseLabel}</em> <EntryLink ref={selEdge.from} /></p>{/if}
						<p class="chip tone-chip tone-{selEdge.tone}">{TONE_INFO[selEdge.tone].label}</p>
						{#each selEdge.details as d (d.label)}<p class="sentence"><strong>{d.label}:</strong> {d.value}</p>{/each}
						{#if selEdge.description}<p class="sentence">{selEdge.description}</p>{/if}
					{/if}
				{/if}
			</aside>
		{/if}
	</div>
	<p class="hint">Drag to move around, scroll or pinch to zoom, drag an entry to rearrange. Click an entry for a preview{data.isGm ? ', or a line to edit that relation' : ', or a line to read it'}.</p>
</div>

{#if data.isGm}
	<Modal open={modal === 'relation'} title="Connect two entries" onClose={() => (modal = null)}>
		<RelationForm
			entries={data.pickable}
			types={data.relationTypes}
			fromId={relFrom}
			onDone={(m) => {
				status = m;
				modal = null;
			}}
			onCancel={() => (modal = null)}
		/>
	</Modal>

	<Modal open={modal === 'entry'} title="New entry" onClose={() => (modal = null)}>
		<form
			class="entry-form"
			method="POST"
			action="?/createEntry"
			use:enhance={() => {
				entryPending = true;
				entryError = '';
				return async ({ result, update }) => {
					entryPending = false;
					if (result.type === 'success') {
						const id = String(result.data?.entryCreated);
						await update();
						pinned = [...pinned, id];
						selected = { type: 'node', id };
						status = `Created ${result.data?.entryName}.`;
						modal = null;
						setTimeout(() => web?.reveal(id), 50);
					} else entryError = result.type === 'failure' ? String(result.data?.entryError ?? 'Could not create it.') : 'Could not create it.';
				};
			}}
		>
			<div class="two">
				<div>
					<label for="ne-name">Name</label>
					<input id="ne-name" name="name" maxlength="80" required autocomplete="off" />
				</div>
				<div>
					<label for="ne-kind">Kind</label>
					<select id="ne-kind" name="kind" bind:value={entryKind}>
						{#each CREATABLE as k (k)}<option value={k}>{KINDS[k].singular}</option>{/each}
					</select>
				</div>
			</div>
			<label for="ne-dir">Directory</label>
			<select id="ne-dir" name="directoryId">
				<option value="">World (not in a directory)</option>
				{#each data.folders as f (f.id)}<option value={f.id}>{f.path}</option>{/each}
			</select>
			<label for="ne-sum">One-line summary <span class="opt">(optional)</span></label>
			<input id="ne-sum" name="summary" maxlength="240" autocomplete="off" />
			<div class="two">
				<div>
					<label for="ne-rel">Connect it to</label>
					<select id="ne-rel" name="relateTo" bind:value={entryConnect}>
						<option value="">Don’t connect it yet</option>
						{#each data.pickable as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
					</select>
				</div>
				{#if entryConnect}
					<div>
						<label for="ne-label">The new {KINDS[entryKind].singular.toLocaleLowerCase()} is…</label>
						<input id="ne-label" name="label" maxlength="60" placeholder="sister of, hides in, works for" autocomplete="off" required />
					</div>
				{/if}
			</div>
			<label class="check"><input type="checkbox" name="shared" /> Show this entry to players</label>
			<p class="opt">Left unticked, the entry and its relation stay GM only. Write the full entry later from its page.</p>
			{#if entryError}<p class="error" role="alert">{entryError}</p>{/if}
			<div class="actions">
				<button class="btn primary" disabled={entryPending}>Create entry</button>
				<button class="btn ghost" type="button" onclick={() => (modal = null)}>Cancel</button>
			</div>
		</form>
	</Modal>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 0.75rem 1rem;
	}
	.crumbs {
		font-size: 0.9rem;
		font-weight: 700;
	}
	h1 {
		font-size: calc(clamp(1.6rem, 3vw, 2.1rem) * var(--heading-scale, 1));
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.toolbar .btn[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.group {
		display: inline-flex;
	}
	.group .btn {
		border-radius: 0;
		margin-left: -1px;
	}
	.group .btn:first-child {
		border-radius: var(--radius-sm) 0 0 var(--radius-sm);
	}
	.group .btn:last-child {
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
	}
	.btn.icon {
		width: 2.5rem;
		justify-content: center;
		padding: 0;
		font-size: 1.25rem;
	}
	.menu-wrap {
		position: relative;
	}
	.menu {
		position: absolute;
		z-index: 15;
		top: calc(100% + 0.35rem);
		left: 0;
		min-width: 18rem;
		list-style: none;
		margin: 0;
		padding: 0.35rem;
	}
	.menu.right {
		left: auto;
		right: 0;
	}
	.menu button {
		display: flex;
		gap: 0.7rem;
		align-items: flex-start;
		width: 100%;
		padding: 0.55rem 0.6rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		text-align: left;
		cursor: pointer;
	}
	.menu button:hover,
	.menu button:focus-visible {
		background: var(--surface-2);
	}
	.menu button :global(svg) {
		margin-top: 0.1rem;
		color: var(--accent);
		flex: none;
	}
	.menu span {
		display: flex;
		flex-direction: column;
	}
	.menu small {
		color: var(--ink-3);
		font-size: 0.82rem;
	}
	.status:empty {
		display: none;
	}
	.status {
		font-weight: 700;
		color: var(--accent);
	}
	.stage {
		position: relative;
		height: max(26rem, calc(100vh - 13rem));
		overflow: hidden;
		background: var(--paper);
		background-image: radial-gradient(var(--rule) 1px, transparent 1px);
		background-size: 22px 22px;
	}
	.empty-state {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.6rem;
		color: var(--ink-2);
	}
	.legend {
		position: absolute;
		left: 0.6rem;
		bottom: 0.6rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		padding: 0.3rem 0.6rem;
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		font-size: 0.8rem;
		color: var(--ink-2);
		pointer-events: none;
	}
	.lg {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.lg line {
		stroke-linecap: round;
	}
	.tone-ally line {
		stroke: var(--tone-ally);
		stroke-width: 3.5;
	}
	.tone-neutral line {
		stroke: var(--tone-neutral);
		stroke-width: 2;
	}
	.tone-rival line {
		stroke: var(--tone-rival);
		stroke-width: 2.5;
		stroke-dasharray: 5 4;
	}
	.lg.gm {
		color: var(--hidden);
	}
	.ring {
		width: 0.9rem;
		height: 0.9rem;
		border-radius: 50%;
		border: 2px dashed var(--hidden);
	}
	.preview {
		position: absolute;
		top: 0.6rem;
		right: 0.6rem;
		bottom: 0.6rem;
		width: min(23rem, calc(100% - 1.2rem));
		overflow-y: auto;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.close {
		position: absolute;
		top: 0.5rem;
		right: 0.5rem;
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
	}
	.close:hover {
		background: var(--surface-2);
	}
	.p-head {
		display: flex;
		gap: 0.8rem;
		align-items: center;
		padding-right: 2rem;
	}
	.p-head :global(.p-art) {
		flex: none;
		width: 4.25rem;
		height: 4.25rem;
		border-radius: 50%;
		box-shadow: 0 0 0 var(--border-w, 1px) var(--rule);
		font-size: 1.4rem;
	}
	.p-head h2 {
		font-size: 1.35rem;
	}
	.p-sum {
		font-family: var(--font-lore);
		color: var(--ink-2);
	}
	.p-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.p-rels {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		border-top: var(--border-w, 1px) solid var(--rule);
	}
	.p-rels button {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		padding: 0.5rem 0.25rem;
		border: 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
		background: transparent;
		text-align: left;
		cursor: pointer;
	}
	.p-rels button:hover {
		background: var(--surface-2);
	}
	.p-rels em {
		font-family: var(--font-lore);
		color: var(--ink-2);
	}
	.sw {
		flex: none;
		width: 1.2rem;
		height: 0;
		border-top: 2px solid var(--tone-neutral);
	}
	.tone-ally .sw {
		border-top: 3.5px solid var(--tone-ally);
	}
	.tone-rival .sw {
		border-top: 2.5px dashed var(--tone-rival);
	}
	.p-rels .chip {
		margin-left: auto;
	}
	.sentence em {
		font-family: var(--font-lore);
	}
	.tone-chip {
		width: fit-content;
	}
	.tone-chip.tone-ally {
		color: var(--tone-ally);
	}
	.tone-chip.tone-rival {
		color: var(--tone-rival);
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.entry-form {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.6rem;
	}
	@media (max-width: 40rem) {
		.two {
			grid-template-columns: 1fr;
		}
	}
	.entry-form label {
		display: block;
		font-weight: 700;
		font-size: 0.85rem;
		margin-bottom: 0.25rem;
	}
	.entry-form input:not([type='checkbox']),
	.entry-form select {
		width: 100%;
		min-height: 2.5rem;
		padding: 0.4rem 0.55rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule-strong);
		background: var(--surface);
	}
	.entry-form .check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-weight: 400;
		font-size: 0.95rem;
	}
	.opt {
		font-weight: 400;
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.error {
		color: var(--hidden);
		font-weight: 700;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	@media (max-width: 860px) {
		.stage {
			height: max(24rem, calc(100vh - 15rem));
		}
		.preview {
			top: auto;
			left: 0.5rem;
			right: 0.5rem;
			bottom: 0.5rem;
			width: auto;
			max-height: 60%;
		}
		.legend {
			display: none;
		}
	}
</style>
