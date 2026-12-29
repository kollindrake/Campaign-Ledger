<script lang="ts">
	import { enhance } from '$app/forms';
	import { moveId } from '#lib/timeline';
	import Icon from '../Icon.svelte';
	import Modal from '../relations/Modal.svelte';
	import SectionHeading from '../SectionHeading.svelte';
	import PropertyFields, { blankConfig, type EditableConfig } from './PropertyFields.svelte';
	import PropertyValue from './PropertyValue.svelte';
	import type { PickEntry, PropView } from './types';

	// The Properties section of an entry page: grouped by section header,
	// editable in place, reorderable by drag and drop (or the move buttons),
	// with pin, privacy and delete controls for the GM.
	interface Data {
		groups: { section: PropView | null; items: PropView[] }[];
		count: number;
		canEditValues: boolean;
		canConfigure: boolean;
	}
	let kitsOpen = $state(false);
	let { props: d, entries = [], kits = [], formError = null }: { props: Data; entries?: PickEntry[]; kits?: { id: string; name: string; count: number }[]; formError?: string | null } = $props();

	let collapsed = $state<Record<string, boolean>>({});
	let editing = $state<{ id: string | null; cfg: EditableConfig } | null>(null);
	let dragId = $state<string | null>(null);
	let overId = $state<string | null>(null);
	let reorderForm = $state<HTMLFormElement>();
	let order = $state('');
	let status = $state('');

	const flat = $derived(d.groups.flatMap((g) => (g.section ? [g.section, ...g.items] : g.items)));

	function openNew() {
		editing = { id: null, cfg: blankConfig('number') };
	}
	function openEdit(p: PropView) {
		const c = p.config!;
		editing = {
			id: p.id,
			cfg: {
				name: p.name,
				type: p.type,
				description: p.description,
				visibility: p.gmOnly ? 'gm' : 'members',
				pinned: p.pinned,
				icon: p.icon ?? '',
				min: c.min ?? '',
				max: c.max ?? '',
				defaultValue: c.defaultValue === null ? '' : String(c.defaultValue),
				formula: c.formula ?? '',
				options: p.options.join('\n'),
				random: c.random ?? '',
				value: p.value === null ? '' : p.value === true ? 'true' : p.value === false ? '' : String(p.value)
			}
		};
	}
	function move(id: string, delta: number) {
		const ids = flat.map((p) => p.id);
		submitOrder(moveId(ids, id, ids.indexOf(id) + delta));
	}
	function submitOrder(ids: string[]) {
		order = ids.join(',');
		requestAnimationFrame(() => reorderForm?.requestSubmit());
	}
	function drop(targetId: string) {
		if (!dragId || dragId === targetId) return;
		const ids = flat.map((p) => p.id);
		submitOrder(moveId(ids, dragId, ids.indexOf(targetId)));
		dragId = overId = null;
	}
	const toggle = (key: string) => (collapsed[key] = !collapsed[key]);
</script>

<section class="props" aria-labelledby="props-h">
	<SectionHeading id="props-h" title="Properties" count={d.count}>
		{#snippet actions()}
			{#if d.canConfigure}
				<button class="btn small" onclick={openNew}><Icon name="plus" size="sm" /> Add property</button>
			{/if}
		{/snippet}
	</SectionHeading>

	{#if d.canConfigure && kits.length}
		<form method="POST" action="?/kitApply" class="kit-row" use:enhance={() => async ({ result, update }) => {
			await update({ reset: false });
			if (result.type === 'success') {
				const r = (result.data as { kitApplied?: { added: number; kept: number; replaced: number } } | undefined)?.kitApplied;
				status = r ? `Kits applied: ${r.added} added${r.replaced ? `, ${r.replaced} replaced` : ''}${r.kept ? `, ${r.kept} already on the page kept` : ''}.` : 'Kits applied.';
				kitsOpen = false;
			} else status = '';
		}}>
			<details bind:open={kitsOpen}>
				<summary>Apply property kits</summary>
				<fieldset class="kit-pick">
					<legend class="visually-hidden">Kits to apply</legend>
					{#each kits as k (k.id)}<label class="check"><input type="checkbox" name="kitId" value={k.id} /> {k.name} <span class="muted">({k.count})</span></label>{/each}
				</fieldset>
				<div class="kit-actions">
					<label class="check"><input type="checkbox" name="replace" /> Replace existing values</label>
					<button class="btn small">Apply</button>
				</div>
				<p class="hint">Properties the page already has are kept, never added twice.</p>
			</details>
		</form>
	{/if}
	{#if formError && !editing}<p class="form-error" role="alert">{formError}</p>{/if}
	<p class="status" role="status">{status}</p>

	{#if !d.count && !d.groups.some((g) => g.section)}
		<p class="empty">{d.canConfigure ? 'No properties yet. Add one, or apply a kit.' : 'No properties.'}</p>
	{/if}

	{#each d.groups as g, gi (g.section?.id ?? `loose-${gi}`)}
		{@const key = g.section?.id ?? 'loose'}
		<div class="group" class:has-section={!!g.section}>
			{#if g.section}
				<div
					class="sec-head"
					class:over={overId === g.section.id}
					role="listitem"
					draggable={d.canConfigure}
					ondragstart={() => (dragId = g.section!.id)}
					ondragover={(e) => (e.preventDefault(), (overId = g.section!.id))}
					ondragleave={() => (overId = null)}
					ondrop={() => drop(g.section!.id)}
				>
					<button class="sec-toggle" aria-expanded={!collapsed[key]} aria-controls="grp-{key}" onclick={() => toggle(key)}>
						<span class="chev" class:open={!collapsed[key]}><Icon name="chevron-right" size="sm" /></span>
						<h3>{g.section.name}</h3>
						<span class="n">{g.items.length}</span>
					</button>
					{#if g.section.gmOnly}<span class="chip gm">GM only</span>{/if}
					{#if d.canConfigure}
						<span class="tools">
							<button class="icon-only" aria-label="Move {g.section.name} up" onclick={() => move(g.section!.id, -1)}><Icon name="chevron-up" size="sm" /></button>
							<button class="icon-only" aria-label="Move {g.section.name} down" onclick={() => move(g.section!.id, 1)}><Icon name="chevron-down" size="sm" /></button>
							<button class="icon-only" aria-label="Edit {g.section.name}" onclick={() => openEdit(g.section!)}><Icon name="pencil" size="sm" /></button>
						</span>
					{/if}
				</div>
			{/if}
			{#if !collapsed[key]}
				<ul id="grp-{key}" class="list">
					{#each g.items as p (p.id)}
						<li
							class:over={overId === p.id}
							class:dragging={dragId === p.id}
							draggable={d.canConfigure}
							ondragstart={(e) => {
								dragId = p.id;
								e.dataTransfer?.setData('text/plain', p.id);
							}}
							ondragend={() => (dragId = overId = null)}
							ondragover={(e) => (e.preventDefault(), (overId = p.id))}
							ondragleave={() => (overId = null)}
							ondrop={(e) => (e.preventDefault(), drop(p.id))}
						>
							{#if d.canConfigure}<span class="grip" aria-hidden="true" title="Drag to reorder"><Icon name="grip-vertical" size="sm" /></span>{/if}
							<span class="glyph" title={p.typeLabel} aria-label="{p.typeLabel} property">{#if p.icon}<Icon name={p.icon} size="sm" />{:else}{p.glyph}{/if}</span>
							<span class="name">
								{p.name}
								{#if p.description}<span class="desc">{p.description}</span>{/if}
								{#if p.config?.formula}<code class="formula">{p.config.formula}</code>{/if}
							</span>
							<span class="value"><PropertyValue {p} editable={d.canEditValues && (d.canConfigure || !['paragraph', 'entry'].includes(p.type))} /></span>
							<span class="flags">
								{#if p.gmOnly}<span class="chip gm" title="Players never see this property">GM only</span>{/if}
								{#if p.kit}<span class="chip" title={p.kit.startsWith('Template') || p.kit.startsWith('No longer') || p.kit.startsWith('From a template') ? 'Field from a page template' : 'Added by a property kit'}>{p.kit}</span>{/if}
							</span>
							{#if d.canConfigure}
								<span class="tools">
									<form method="POST" action="?/propPin" use:enhance>
										<input type="hidden" name="id" value={p.id} />
										<button class="icon-only" class:on={p.pinned} aria-pressed={p.pinned} aria-label="{p.pinned ? 'Unpin' : 'Pin'} {p.name}" title={p.pinned ? 'Pinned to the sidebar' : 'Pin to the sidebar'}><Icon name="map-pin" size="sm" /></button>
									</form>
									{#if p.type === 'random'}
										<form method="POST" action="?/propReroll" use:enhance>
											<input type="hidden" name="id" value={p.id} />
											<button class="icon-only" aria-label="Roll {p.name} again" title="Roll again"><Icon name="dices" size="sm" /></button>
										</form>
									{/if}
									<button class="icon-only" aria-label="Move {p.name} up" onclick={() => move(p.id, -1)}><Icon name="chevron-up" size="sm" /></button>
									<button class="icon-only" aria-label="Move {p.name} down" onclick={() => move(p.id, 1)}><Icon name="chevron-down" size="sm" /></button>
									<button class="icon-only" aria-label="Edit {p.name}" onclick={() => openEdit(p)}><Icon name="pencil" size="sm" /></button>
									<form method="POST" action="?/propDelete" use:enhance>
										<input type="hidden" name="id" value={p.id} />
										<button class="icon-only" aria-label="Delete {p.name}"><Icon name="trash-2" size="sm" /></button>
									</form>
								</span>
							{/if}
						</li>
					{/each}
					{#if !g.items.length && g.section}<li class="empty-sec">Nothing in this section yet.</li>{/if}
				</ul>
			{/if}
		</div>
	{/each}

	{#if d.canConfigure}
		<form bind:this={reorderForm} method="POST" action="?/propReorder" use:enhance hidden>
			<input type="hidden" name="ids" value={order} />
		</form>
	{/if}
</section>

{#if editing}
	<Modal open={!!editing} title={editing.id ? `Edit ${editing.cfg.name}` : 'Add a property'} onClose={() => (editing = null)}>
		<form
			method="POST"
			action={editing.id ? '?/propUpdate' : '?/propAdd'}
			class="ledger-form"
			use:enhance={() => async ({ result, update }) => {
				await update({ reset: false });
				if (result.type === 'success') editing = null;
			}}
		>
			{#if editing.id}<input type="hidden" name="id" value={editing.id} />{/if}
			<PropertyFields bind:cfg={editing.cfg} {entries} idPrefix="pf" />
			{#if formError}<p class="form-error" role="alert">{formError}</p>{/if}
			<div class="actions">
				<button class="btn primary">{editing.id ? 'Save' : 'Add property'}</button>
				<button class="btn ghost" type="button" onclick={() => (editing = null)}>Cancel</button>
			</div>
		</form>
	</Modal>
{/if}

<style>
	.props {
		container: props / inline-size;
		width: 100%;
		max-width: var(--measure);
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.kit-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.8rem;
		font-size: 0.9rem;
	}
	.kit-row summary {
		font-weight: 700;
		cursor: pointer;
	}
	.kit-row details {
		width: 100%;
	}
	.kit-pick {
		border: 0;
		margin: 0.4rem 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1rem;
	}
	.kit-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.8rem;
	}
	.kit-row .hint,
	.kit-row .muted {
		color: var(--ink-3);
		font-size: 0.8125rem;
	}
	.check {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.status:empty {
		display: none;
	}
	.group.has-section {
		margin-top: 0.4rem;
	}
	.sec-head {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		border-bottom: var(--border-w, 1px) solid var(--rule-strong);
	}
	.sec-toggle {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex: 1;
		min-height: 2.4rem;
		padding: 0.2rem 0;
		border: 0;
		background: transparent;
		color: inherit;
		cursor: pointer;
		text-align: left;
	}
	.sec-toggle h3 {
		font-size: 1.05rem;
	}
	.chev {
		display: inline-grid;
		transition: transform 0.15s;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.n {
		font-size: 0.8rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: grid;
		grid-template-columns: auto auto minmax(8rem, 1fr) minmax(0, 1.2fr) auto auto;
		align-items: center;
		gap: 0.3rem 0.6rem;
		padding: 0.35rem 0.2rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	li:not(:has(.grip)) {
		grid-template-columns: auto minmax(8rem, 1fr) minmax(0, 1.2fr) auto;
	}
	li.over,
	.sec-head.over {
		box-shadow: inset 0 2px 0 var(--accent);
	}
	li.dragging {
		opacity: 0.5;
	}
	.grip {
		color: var(--ink-3);
		cursor: grab;
	}
	.glyph {
		display: inline-grid;
		place-items: center;
		width: 1.6rem;
		height: 1.6rem;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--ink-2);
		font-size: 0.8rem;
		font-weight: 700;
	}
	.name {
		display: flex;
		flex-direction: column;
		font-weight: 700;
		min-width: 0;
	}
	.desc {
		font-weight: 400;
		font-size: 0.8rem;
		color: var(--ink-3);
	}
	.formula {
		font-size: 0.75rem;
		font-weight: 400;
		color: var(--ink-3);
		overflow-wrap: anywhere;
	}
	.value {
		min-width: 0;
	}
	.flags {
		display: flex;
		gap: 0.25rem;
		flex-wrap: wrap;
	}
	.tools {
		display: inline-flex;
		align-items: center;
	}
	.tools form {
		display: inline;
	}
	.icon-only.on {
		color: var(--accent);
		background: var(--accent-soft);
	}
	.empty-sec {
		display: block;
		color: var(--ink-3);
		font-style: italic;
		font-size: 0.875rem;
	}
	/* half a page wide: labels and controls go under the name and value */
	@container props (max-width: 38rem) {
		li {
			grid-template-columns: auto auto minmax(0, 1fr) minmax(0, 1.2fr);
		}
		li:not(:has(.grip)) {
			grid-template-columns: auto minmax(0, 1fr) minmax(0, 1.2fr);
		}
		.flags {
			grid-column: -3;
		}
		.tools {
			grid-column: -2;
			justify-self: end;
		}
		.flags:empty {
			display: none;
		}
	}
	@media (max-width: 700px) {
		li,
		li:not(:has(.grip)) {
			grid-template-columns: auto minmax(0, 1fr) auto;
		}
		.grip {
			display: none;
		}
		.value,
		.flags,
		.tools {
			grid-column: 2 / -1;
		}
	}
</style>
