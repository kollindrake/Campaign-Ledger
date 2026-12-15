<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	let { data, form } = $props();
	const p = $derived(data.page);
	const base = $derived(`/admin/worlds/${data.world.id}`);
</script>

<svelte:head><title>{p.name} · Manage {data.world.name}</title></svelte:head>

<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="{data.home}/configuration/structure/directories">Directory Manager</a><span aria-hidden="true">›</span><span>{p.name}</span></nav>
<div class="head">
	<h1>{p.name}</h1>
	<span class="chip">{p.kind}</span>
	{#if p.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
</div>
{#if data.created}<p class="ok" role="status">Page created. It starts GM only unless you shared it; write its text in a campaign below.</p>{/if}

<div class="cols">
	<section class="panel" aria-labelledby="place-h">
		<h2 id="place-h">Where it lives</h2>
		<form method="POST" action="?/save" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="field">
				<label for="p-slug">Unique identifier</label>
				<input id="p-slug" name="slug" required maxlength="80" pattern="[a-z0-9][a-z0-9_]*" value={p.slug} aria-describedby="p-slug-hint" />
				<p class="hint" id="p-slug-hint">The entry’s address (<code>/e/{p.slug}</code>), and how a <code>((identifier|Name))</code> link names it when two entries share a name. Lowercase letters, numbers and underscores. Old identifiers keep redirecting here.</p>
			</div>
			<div class="field">
				<label for="p-dir">Directory</label>
				<select id="p-dir" name="directoryId">
					<option value="">Not in a directory</option>
					{#each data.directories as o (o.id)}<option value={o.id} selected={o.id === p.directoryId}>{o.label}{o.archived ? ' (archived)' : ''}</option>{/each}
				</select>
			</div>
			<div class="field">
				<label for="p-parent">Below page</label>
				<select id="p-parent" name="parentId" aria-describedby="p-parent-hint">
					<option value="">None</option>
					{#each data.parents as o (o.id)}<option value={o.id} selected={o.id === p.parentId}>{o.name}</option>{/each}
				</select>
				<p class="hint" id="p-parent-hint">A child page is listed under its parent and is hidden from players whenever the parent is.</p>
			</div>
			<div class="field">
				<label for="p-scope">Who shares it</label>
				<select id="p-scope" name="scope" aria-describedby="p-scope-hint">
					<option value="world" selected={!p.campaignId}>The whole world (every campaign)</option>
					{#each data.campaigns as c (c.id)}<option value={c.id} selected={c.id === p.campaignId}>{c.name} only</option>{/each}
				</select>
				<p class="hint" id="p-scope-hint">World pages are reused by every campaign without copies. A campaign page stays inside that campaign.</p>
			</div>
			{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
			{#if form?.saved}<p class="ok" role="status">Saved.</p>{/if}
			<div class="actions"><button class="btn primary">Save</button></div>
		</form>
	</section>

	<section class="panel" aria-labelledby="tpl-h">
		<h2 id="tpl-h">Template</h2>
		<form method="POST" action="?/template" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
			<div class="field">
				<label for="p-tpl">Fields and starting text from</label>
				<select id="p-tpl" name="templateId" aria-describedby="p-tpl-hint">
					<option value="" selected={!p.templateId}>No template</option>
					{#each data.templates as t (t.id)}<option value={t.id} selected={t.id === p.templateId}>{t.name}{t.archived ? ' (archived)' : ''}</option>{/each}
				</select>
				<p class="hint" id="p-tpl-hint">
					{#if data.templates.length}Choosing a template adds its fields; values already on the page are kept. Removing it keeps every field.{:else}This world has no templates for this kind of page yet. <a href="{data.home}/configuration/structure/templates/pages">Make one</a>.{/if}
				</p>
			</div>
			{#if form?.templateError}<p class="form-error" role="alert">{form.templateError}</p>{/if}
			{#if form?.templateSaved}<p class="ok" role="status">Template saved{form.added ? `; ${form.added} ${form.added === 1 ? 'field' : 'fields'} added` : ''}.</p>{/if}
			<div class="actions"><button class="btn">Use this template</button></div>
		</form>
	</section>

	<section class="panel" aria-labelledby="open-h">
		<h2 id="open-h">Open</h2>
		<ul class="plain">
			<li><a href="{data.home}/e/{entryKey(p)}"><Icon name="book-open" size="sm" /> Read the entry</a></li>
			{#each data.editIn as c (c.href)}<li><a href={c.href}><Icon name="pencil" size="sm" /> Edit text in {c.name}</a></li>{/each}
		</ul>
		{#if !data.editIn.length}<p class="hint">You are not a GM of a campaign that can see this page, so its text can’t be edited yet.</p>{/if}
		{#if data.oldAddresses.length}
			<h3>Old identifiers</h3>
			<ul class="plain">{#each data.oldAddresses as a (a)}<li><code>{a}</code></li>{/each}</ul>
		{/if}
	</section>
</div>

<style>
	.breadcrumbs {
		display: flex;
		gap: 0.4rem;
		font-size: 0.9rem;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}
	@media (max-width: 52rem) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.panel {
		padding: 1rem 1.2rem;
	}
	h2 {
		font-size: 1.2rem;
		margin: 0 0 0.6rem;
	}
	.plain {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.plain a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.ok {
		color: var(--tone-ally);
	}
</style>
