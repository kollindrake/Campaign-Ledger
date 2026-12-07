<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import PropertyFields, { blankConfig, type EditableConfig } from '#lib/components/properties/PropertyFields.svelte';
	import { PROPERTY_TYPES } from '#lib/properties';

	let { data, form } = $props();

	// The editor keeps the whole kit in local state and posts the property
	// list as JSON; the server validates each definition with the same rules
	// as properties added on an entry.
	function initial() {
		const k = data.kit;
		return {
			name: k?.name ?? '',
			description: k?.description ?? '',
			visibility: (k?.visibility ?? 'members') as 'members' | 'gm',
			kinds: [...(k?.entryKinds ?? [])] as string[],
			props: (k?.properties ?? [blankConfig('number')]) as EditableConfig[]
		};
	}
	let kit = $state(initial());
	let uid = 0;
	let open = $state<number | null>(null);
	let confirmDelete = $state(false);
	let picked = $state<string[]>([]);
	let filter = $state('');
	let keys = $state<number[]>([]);
	let loadedId: string | null | undefined = undefined;

	// reset whenever a different kit (or a freshly saved one) is loaded
	$effect.pre(() => {
		const id = data.kit?.id ?? null;
		const usedBy = data.usedBy;
		if (id === loadedId) return;
		loadedId = id;
		kit = initial();
		keys = kit.props.map(() => ++uid);
		open = id ? null : 0;
		picked = [...usedBy];
		confirmDelete = false;
	});

	const json = $derived(
		JSON.stringify(
			kit.props.map((p) => ({
				...p,
				options: p.options.split(/[\n,]/).map((o) => o.trim()).filter(Boolean),
				defaultValue: p.type === 'checkbox' ? p.defaultValue === 'true' : p.defaultValue
			}))
		)
	);
	const saved = $derived(page.url.searchParams.has('saved'));
	const shown = $derived(
		data.entries.filter((e) => (!kit.kinds.length || kit.kinds.includes(e.kind)) && e.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()))
	);

	function add(type: EditableConfig['type']) {
		kit.props.push(blankConfig(type));
		keys.push(++uid);
		open = kit.props.length - 1;
	}
	function remove(i: number) {
		kit.props.splice(i, 1);
		keys.splice(i, 1);
		open = null;
	}
	function move(i: number, d: -1 | 1) {
		const j = i + d;
		if (j < 0 || j >= kit.props.length) return;
		[kit.props[i], kit.props[j]] = [kit.props[j], kit.props[i]];
		[keys[i], keys[j]] = [keys[j], keys[i]];
		if (open === i) open = j;
		else if (open === j) open = i;
	}
	function toggleKind(id: string) {
		kit.kinds = kit.kinds.includes(id) ? kit.kinds.filter((k) => k !== id) : [...kit.kinds, id];
	}
</script>

<svelte:head><title>{data.kit ? data.kit.name : 'New kit'} · Property Kits · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/c/{data.campaign.slug}">Dashboard</a>
	<span aria-hidden="true">/</span>
	<a href="/c/{data.campaign.slug}/configuration/structure/templates/kits">Property Kits</a>
</nav>
<h1>{data.kit ? kit.name || 'Untitled kit' : 'New property kit'}</h1>
{#if saved}<p class="notice" role="status">Kit saved. Entries keep their current properties until you re-apply it below.</p>{/if}

<div class="layout">
	<form method="POST" action="?/save" class="ledger-form" use:enhance={() => async ({ update }) => update({ reset: false })}>
		<div class="row">
			<div class="field">
				<label for="kit-name">Name</label>
				<input id="kit-name" name="name" bind:value={kit.name} maxlength="80" required />
			</div>
			<div class="field">
				<label for="kit-vis">Who can see the kit</label>
				<select id="kit-vis" name="visibility" bind:value={kit.visibility}>
					<option value="members">Everyone in the campaign</option>
					<option value="gm">GM only</option>
				</select>
			</div>
		</div>
		<div class="field">
			<label for="kit-desc">Description <span class="hint">optional</span></label>
			<input id="kit-desc" name="description" bind:value={kit.description} maxlength="400" />
		</div>
		<fieldset>
			<legend>Suggested for <span class="hint">offered when creating these kinds; leave empty for any</span></legend>
			<div class="kinds">
				{#each data.kinds as k (k.id)}
					<label class="check"><input type="checkbox" name="entryKinds" value={k.id} checked={kit.kinds.includes(k.id)} onchange={() => toggleKind(k.id)} /> {k.label}</label>
				{/each}
			</div>
		</fieldset>

		<fieldset>
			<legend>Properties ({kit.props.length})</legend>
			{#if !kit.props.length}<p class="empty">No properties yet. Add one below.</p>{/if}
			<ol class="defs">
				{#each kit.props as p, i (keys[i])}
					<li class:section={p.type === 'section'} class:open={open === i}>
						<div class="def-head">
							<button type="button" class="toggle" aria-expanded={open === i} onclick={() => (open = open === i ? null : i)}>
								<span class="glyph" aria-hidden="true">{PROPERTY_TYPES[p.type].glyph}</span>
								<span class="nm">{p.name || 'Unnamed'}</span>
								<span class="tp">{PROPERTY_TYPES[p.type].label}{p.visibility === 'gm' ? ' · GM only' : ''}{p.formula ? ` · ${p.formula}` : ''}</span>
							</button>
							<button type="button" class="icon-only" aria-label="Move {p.name || 'property'} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="chevron-up" size="sm" /></button>
							<button type="button" class="icon-only" aria-label="Move {p.name || 'property'} down" disabled={i === kit.props.length - 1} onclick={() => move(i, 1)}><Icon name="chevron-down" size="sm" /></button>
							<button type="button" class="icon-only" aria-label="Remove {p.name || 'property'}" onclick={() => remove(i)}><Icon name="trash-2" size="sm" /></button>
						</div>
						{#if open === i}
							<div class="def-body">
								<PropertyFields bind:cfg={kit.props[i]} named={false} showValue={false} idPrefix="kp{keys[i]}" />
							</div>
						{/if}
					</li>
				{/each}
			</ol>
			<div class="actions">
				<button type="button" class="btn small" onclick={() => add('number')}><Icon name="plus" size="sm" /> Property</button>
				<button type="button" class="btn small" onclick={() => add('section')}><Icon name="plus" size="sm" /> Section heading</button>
			</div>
		</fieldset>

		<input type="hidden" name="properties" value={json} />
		{#if form?.error}<p class="form-error" role="alert">{form.error}</p>{/if}
		<div class="actions">
			<button class="btn primary">{data.kit ? 'Save kit' : 'Create kit'}</button>
			<a class="btn ghost" href="/c/{data.campaign.slug}/configuration/structure/templates/kits">Cancel</a>
		</div>
	</form>

	{#if data.kit}
		<aside class="side">
			<form method="POST" action="?/apply" class="panel ledger-form apply" use:enhance={() => async ({ update }) => update({ reset: false })}>
				<h2>Apply to entries</h2>
				<p class="hint">
					Adds the kit's properties that an entry doesn't have yet (matched by name). Random values are rolled for each entry. Save the kit first if you changed it.
				</p>
				<label for="apply-filter" class="visually-hidden">Filter entries</label>
				<input id="apply-filter" type="search" placeholder="Filter entries" bind:value={filter} />
				<ul class="picks">
					{#each shown as e (e.id)}
						<li>
							<label class="check">
								<input type="checkbox" name="ids" value={e.id} bind:group={picked} />
								{e.name}{#if data.usedBy.includes(e.id)}<span class="hint"> · uses kit</span>{/if}{#if e.gmOnly}<span class="hint"> · GM only</span>{/if}
							</label>
						</li>
					{:else}
						<li class="hint">No matching entries.</li>
					{/each}
				</ul>
				{#each picked.filter((id) => !shown.some((e) => e.id === id)) as id}<input type="hidden" name="ids" value={id} />{/each}
				<label class="check"><input type="checkbox" name="replace" /> Replace values on properties that already exist</label>
				<button class="btn" disabled={!picked.length}><Icon name="layers" size="md" /> Apply to {picked.length} {picked.length === 1 ? 'entry' : 'entries'}</button>
				{#if form?.applyError}<p class="form-error" role="alert">{form.applyError}</p>{/if}
				{#if form?.applied}
					<p role="status" class="ok">
						Updated {form.applied.entries} {form.applied.entries === 1 ? 'entry' : 'entries'}: {form.applied.added} added, {form.applied.replaced} replaced, {form.applied.kept} kept.
					</p>
				{/if}
			</form>

			<div class="panel danger-zone">
				<h2>Delete kit</h2>
				<p class="hint">Properties the kit already added stay on their entries.</p>
				{#if confirmDelete}
					<form method="POST" action="?/delete" use:enhance class="actions">
						<button class="btn danger">Yes, delete “{data.kit.name}”</button>
						<button type="button" class="btn ghost" onclick={() => (confirmDelete = false)}>Keep it</button>
					</form>
				{:else}
					<button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash-2" size="md" /> Delete kit</button>
				{/if}
			</div>
		</aside>
	{/if}
</div>

<style>
	.crumbs {
		display: flex;
		gap: 0.5rem;
		font-size: 0.875rem;
		color: var(--ink-3);
		margin-bottom: 1rem;
	}
	h1 {
		margin-bottom: 1rem;
	}
	.notice {
		font-weight: 700;
		color: var(--accent);
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
		gap: 2rem;
		align-items: start;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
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
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.side .panel {
		padding: 1rem;
	}
	.side h2 {
		font-size: 1.15rem;
		margin: 0;
	}
	.danger-zone .hint {
		font-size: 0.8125rem;
		color: var(--ink-3);
		margin: 0;
	}
	.danger-zone {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.picks {
		list-style: none;
		margin: 0;
		padding: 0;
		max-height: 16rem;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.ok {
		color: var(--accent);
		font-weight: 700;
	}
	.empty {
		color: var(--ink-3);
		font-style: italic;
	}
</style>
