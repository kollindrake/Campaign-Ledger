<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import PropertyFields, { blankConfig, type EditableConfig } from '#lib/components/properties/PropertyFields.svelte';
	import { PROPERTY_TYPES } from '#lib/properties';

	let { data, form } = $props();
	type Field = EditableConfig & { key: string };

	// The whole template lives in local state; fields are posted as JSON and
	// validated with the same rules as kits. Each field keeps its key, so pages
	// keep their values when a field is renamed or moved.
	function initial() {
		const t = data.template;
		return {
			name: t?.name ?? '',
			description: t?.description ?? '',
			kind: t?.kind ?? 'character',
			body: t?.body ?? '',
			fields: (t?.fields ?? []) as Field[]
		};
	}
	let tpl = $state(initial());
	let uid = 0;
	let keys = $state<number[]>([]);
	let open = $state<number | null>(null);
	let confirmDelete = $state(false);
	let loaded: string | null | undefined = undefined;
	$effect.pre(() => {
		const id = data.template?.id ?? null;
		if (id === loaded) return;
		loaded = id;
		tpl = initial();
		keys = tpl.fields.map(() => ++uid);
		open = null;
	});

	const json = $derived(
		JSON.stringify(
			tpl.fields.map((p) => ({
				...p,
				options: p.options.split(/[\n,]/).map((o) => o.trim()).filter(Boolean),
				defaultValue: p.type === 'checkbox' ? p.defaultValue === 'true' : p.defaultValue
			}))
		)
	);
	function add(type: EditableConfig['type']) {
		tpl.fields.push({ ...blankConfig(type), key: '' });
		keys.push(++uid);
		open = tpl.fields.length - 1;
	}
	function remove(i: number) {
		tpl.fields.splice(i, 1);
		keys.splice(i, 1);
		open = null;
	}
	function move(i: number, d: -1 | 1) {
		const j = i + d;
		if (j < 0 || j >= tpl.fields.length) return;
		[tpl.fields[i], tpl.fields[j]] = [tpl.fields[j], tpl.fields[i]];
		[keys[i], keys[j]] = [keys[j], keys[i]];
		if (open === i) open = j;
		else if (open === j) open = i;
	}
	const base = $derived(`/c/${data.campaign.slug}/configuration/structure/templates`);
</script>

<svelte:head><title>{data.template ? data.template.name : 'New template'} · Page Templates · Configuration · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb"><a href={base}>Templates</a><span aria-hidden="true">›</span><span>{data.template ? data.template.name : 'New'}</span></nav>
<h1>{data.template ? tpl.name || 'Untitled template' : 'New page template'}</h1>
{#if data.copied}<p class="ok" role="status">Copied from the kit. Check the fields, then save.</p>{/if}
{#if data.saved}
	<p class="ok" role="status">Template saved.{#if Number(data.synced)} {Number(data.synced) === 1 ? 'One page was' : `${data.synced} pages were`} updated; their values are kept.{/if}</p>
{/if}

<div class="layout">
	<form method="POST" action="?/save" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="row">
			<div class="field">
				<label for="t-name">Name</label>
				<input id="t-name" name="name" bind:value={tpl.name} maxlength="80" required />
			</div>
			<div class="field">
				<label for="t-kind">For pages of kind</label>
				{#if data.template}
					<input id="t-kind" value={data.template.kindLabel} disabled />
				{:else}
					<select id="t-kind" name="kind" bind:value={tpl.kind}>{#each data.kinds as k (k.value)}<option value={k.value}>{k.label}</option>{/each}</select>
				{/if}
			</div>
		</div>
		<div class="field">
			<label for="t-desc">Description <span class="hint">optional</span></label>
			<input id="t-desc" name="description" bind:value={tpl.description} maxlength="400" />
		</div>

		<fieldset>
			<legend>Fields ({tpl.fields.length})</legend>
			{#if !tpl.fields.length}<p class="empty">No fields yet. Add fields and section headings below.</p>{/if}
			<ol class="defs">
				{#each tpl.fields as p, i (keys[i])}
					<li class:section={p.type === 'section'} class:open={open === i}>
						<div class="def-head">
							<button type="button" class="toggle" aria-expanded={open === i} onclick={() => (open = open === i ? null : i)}>
								<span class="glyph" aria-hidden="true">{PROPERTY_TYPES[p.type].glyph}</span>
								<span class="nm">{p.name || 'Unnamed'}</span>
								<span class="tp">{PROPERTY_TYPES[p.type].label}{p.visibility === 'gm' ? ' · GM only' : ''}{p.formula ? ` · ${p.formula}` : ''}</span>
							</button>
							<button type="button" class="icon-only" aria-label="Move {p.name || 'field'} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="up" size={16} /></button>
							<button type="button" class="icon-only" aria-label="Move {p.name || 'field'} down" disabled={i === tpl.fields.length - 1} onclick={() => move(i, 1)}><Icon name="down" size={16} /></button>
							<button type="button" class="icon-only" aria-label="Remove {p.name || 'field'}" onclick={() => remove(i)}><Icon name="trash" size={16} /></button>
						</div>
						{#if open === i}
							<div class="def-body"><PropertyFields bind:cfg={tpl.fields[i]} named={false} showValue={false} idPrefix="tf{keys[i]}" /></div>
						{/if}
					</li>
				{/each}
			</ol>
			<div class="actions">
				<button type="button" class="btn small" onclick={() => add('text')}><Icon name="plus" size={16} /> Field</button>
				<button type="button" class="btn small" onclick={() => add('section')}><Icon name="plus" size={16} /> Section heading</button>
			</div>
			<p class="hint">Removing a field keeps what pages already wrote in it, marked “no longer in the template” for GMs.</p>
		</fieldset>

		<div class="field">
			<label for="t-body">Starting text <span class="hint">Markdown; new pages start with it when their text is empty</span></label>
			<textarea id="t-body" name="body" bind:value={tpl.body} rows="8" placeholder={'## Appearance\n\n## History\n\n## Secrets\n\n:::secret\n…\n:::'}></textarea>
		</div>

		<input type="hidden" name="properties" value={json} />
		{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
		<div class="actions">
			<button class="btn primary">{data.template ? 'Save template' : 'Create template'}</button>
			<a class="btn ghost" href={base}>Cancel</a>
		</div>
	</form>

	{#if data.template}
		<aside class="panel side">
			<h2>Used by</h2>
			<p>{data.template.used === 1 ? 'One page' : `${data.template.used} pages`}. Give a page a template from its page settings, or choose one when creating a page.</p>
			<form method="POST" action="?/archive" use:enhance>
				{#if data.template.archived}<input type="hidden" name="restore" value="true" /><button class="btn">Restore</button>{:else}<button class="btn">Archive</button>{/if}
			</form>
			<p class="hint">An archived template keeps its pages but isn’t offered for new ones.</p>
			{#if !data.template.used}
				{#if confirmDelete}
					<form method="POST" action="?/remove" use:enhance class="actions">
						<button class="btn danger">Yes, delete “{data.template.name}”</button>
						<button type="button" class="btn ghost" onclick={() => (confirmDelete = false)}>Keep it</button>
					</form>
				{:else}
					<button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={16} /> Delete</button>
				{/if}
			{/if}
		</aside>
	{/if}
</div>

<style>
	.crumbs {
		display: flex;
		gap: 0.4rem;
		font-size: 0.9rem;
		color: var(--ink-3);
	}
	h1 {
		margin: 0.3rem 0 1rem;
	}
	.ok {
		color: var(--accent);
		font-weight: 700;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(16rem, 20rem);
		gap: 1.5rem;
		align-items: start;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.defs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.defs li {
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--paper);
	}
	.defs li.section {
		border-color: var(--rule-strong);
		background: var(--accent-soft);
	}
	.defs li.open {
		border-color: var(--accent);
	}
	.def-head {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.2rem 0.3rem;
	}
	.toggle {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		border: 0;
		background: transparent;
		padding: 0.35rem 0.4rem;
		text-align: left;
		cursor: pointer;
		font: inherit;
		color: inherit;
	}
	.nm {
		font-weight: 700;
	}
	.tp {
		font-size: 0.8rem;
		color: var(--ink-3);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.def-body {
		padding: 0.6rem 0.8rem 0.9rem;
		border-top: 1px solid var(--rule);
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.side {
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.side h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.side p {
		margin: 0;
	}
	.empty {
		color: var(--ink-3);
		font-style: italic;
	}
</style>
