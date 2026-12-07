<script lang="ts">
	import { enhance } from '$app/forms';
	import { MARKER_ICONS } from '#lib/nav';
	import { moveId } from '#lib/timeline';
	import type { CalendarDateParts, EntryKind, EntryRef, RichBlock } from '#lib/types';
	import EntryLink from '../EntryLink.svelte';
	import Icon from '../Icon.svelte';
	import MentionInput from '../MentionInput.svelte';
	import RichText from '../RichText.svelte';
	import Modal from '../relations/Modal.svelte';
	import type { PickEntry } from '../properties/types';

	// The timeline page: one vertical axis down the middle, cards alternating
	// left and right, year labels on the far side of the axis and a coloured
	// marker for each element. Spacing follows content, never elapsed years.
	interface El {
		id: string;
		name: string;
		description: RichBlock[];
		descriptionSource: string | null;
		year: number | null;
		yearLabel: string;
		calendarLabel: string | null;
		calendarDate: (CalendarDateParts & { calendarId: string }) | null;
		color: string | null;
		icon: string | null;
		gmOnly: boolean;
		ref: EntryRef | 'removed' | null;
		linkedKind: EntryKind | null;
		tags: string[];
		eraId: string | null;
		dateLabel: string;
	}
	interface Era {
		id: string | null;
		name: string;
		abbreviation: string;
		description: RichBlock[];
		descriptionSource: string | null;
		startYear: number | null;
		endYear: number | null;
		range: string;
		color: string | null;
		icon: string | null;
		gmOnly: boolean;
		sort: 'auto' | 'manual';
		elements: El[];
	}
	interface Props {
		tl: { groups: Era[]; count: number; filters: { kinds: { kind: EntryKind; label: string }[]; tags: string[] }; canEdit: boolean };
		editing: { entries: PickEntry[]; calendars: { id: string; name: string; months: string[]; today: CalendarDateParts }[] } | null;
		error: string | null;
	}
	let { tl, editing, error }: Props = $props();

	let eraFilter = $state('');
	let kindFilter = $state('');
	let tagFilter = $state('');
	let closedEras = $state<Record<string, boolean>>({});
	let closedCards = $state<Record<string, boolean>>({});
	let openDesc = $state<Record<string, boolean>>({});
	let modal = $state<null | { kind: 'era'; era: Partial<Era> } | { kind: 'el'; el: Partial<El> & { eraId: string | null } }>(null);
	let elDesc = $state('');
	let calPick = $state('');
	let drag = $state<{ id: string; from: string | null } | null>(null);
	let over = $state<string | null>(null);
	let reorder = $state<{ action: string; eraId: string; ids: string }>({ action: '?/elReorder', eraId: '', ids: '' });
	let reorderForm = $state<HTMLFormElement>();

	const key = (id: string | null) => id ?? '__loose';
	const visible = (e: El) => (!kindFilter || e.linkedKind === kindFilter) && (!tagFilter || e.tags.includes(tagFilter));
	const groups = $derived(tl.groups.filter((g) => !eraFilter || key(g.id) === eraFilter).map((g) => ({ ...g, shown: g.elements.filter(visible) })));
	// alternate sides across the whole timeline, so it reads as one zig-zag
	const side = $derived.by(() => {
		const m = new Map<string, 'left' | 'right'>();
		let i = 0;
		for (const g of groups) for (const e of g.shown) m.set(e.id, i++ % 2 ? 'right' : 'left');
		return m;
	});
	const filtering = $derived(!!(kindFilter || tagFilter));
	const realEras = $derived(tl.groups.filter((g) => g.id));

	function setAll(open: boolean) {
		for (const g of tl.groups) {
			closedEras[key(g.id)] = !open;
			for (const e of g.elements) {
				closedCards[e.id] = !open;
				openDesc[e.id] = open;
			}
		}
	}
	function send(action: string, eraId: string | null, ids: string[]) {
		reorder = { action, eraId: eraId ?? '', ids: ids.join(',') };
		requestAnimationFrame(() => reorderForm?.requestSubmit());
	}
	function moveEl(g: Era, id: string, delta: number) {
		const ids = g.elements.map((e) => e.id);
		send('?/elReorder', g.id, moveId(ids, id, ids.indexOf(id) + delta));
	}
	function moveEra(id: string, delta: number) {
		const ids = realEras.map((g) => g.id!);
		send('?/eraReorder', null, moveId(ids, id, ids.indexOf(id) + delta));
	}
	function dropOn(g: Era, beforeId: string | null) {
		if (!drag) return;
		const ids = g.elements.map((e) => e.id).filter((x) => x !== drag!.id);
		const at = beforeId ? ids.indexOf(beforeId) : ids.length;
		ids.splice(at < 0 ? ids.length : at, 0, drag.id);
		send('?/elReorder', g.id, ids);
		drag = null;
		over = null;
	}
	function openEl(el: Partial<El> & { eraId: string | null }) {
		elDesc = el.descriptionSource ?? '';
		calPick = el.calendarDate?.calendarId ?? '';
		modal = { kind: 'el', el };
	}
	const calendar = $derived(editing?.calendars.find((c) => c.id === calPick));
	const done = () => async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		if (result.type === 'success') modal = null;
	};
</script>

<section class="timeline" aria-labelledby="tl-h">
	<h2 id="tl-h" class="visually-hidden">Timeline</h2>
	<div class="toolbar">
		<div class="btns">
			<button class="btn small" onclick={() => setAll(true)}>Expand all</button>
			<button class="btn small" onclick={() => setAll(false)}>Collapse all</button>
		</div>
		<div class="filters" role="group" aria-label="Filter the timeline">
			{#if realEras.length > 1}
				<label><span class="visually-hidden">Era</span>
					<select bind:value={eraFilter}><option value="">All eras</option>{#each tl.groups as g}<option value={key(g.id)}>{g.name}</option>{/each}</select>
				</label>
			{/if}
			{#if tl.filters.kinds.length}
				<label><span class="visually-hidden">Linked entry type</span>
					<select bind:value={kindFilter}><option value="">Any linked entry</option>{#each tl.filters.kinds as k}<option value={k.kind}>{k.label}</option>{/each}</select>
				</label>
			{/if}
			{#if tl.filters.tags.length}
				<label><span class="visually-hidden">Tag</span>
					<select bind:value={tagFilter}><option value="">Any tag</option>{#each tl.filters.tags as t}<option value={t}>{t}</option>{/each}</select>
				</label>
			{/if}
		</div>
		{#if tl.canEdit && editing}
			<div class="btns">
				<button class="btn small" onclick={() => (modal = { kind: 'era', era: { visibility: 'members' } as unknown as Partial<Era> })}><Icon name="plus" size="sm" /> Era</button>
				<button class="btn small primary" onclick={() => openEl({ eraId: null })}><Icon name="plus" size="sm" /> Element</button>
			</div>
		{/if}
	</div>
	{#if error && !modal}<p class="form-error" role="alert">{error}</p>{/if}

	{#if !tl.count && !realEras.length}
		<p class="empty">{tl.canEdit ? 'Nothing on this timeline yet. Add an era, then the events in it.' : 'Nothing on this timeline yet.'}</p>
	{/if}

	<div class="axis-wrap">
		{#each groups as g, gi (key(g.id))}
			{@const k = key(g.id)}
			{@const open = !closedEras[k]}
			<section class="era" style:--era={g.color ?? 'var(--accent)'} aria-labelledby="era-{k}">
				<div
					class="era-head"
					class:over={over === `era:${k}`}
					role="group"
					ondragover={(e) => drag && (e.preventDefault(), (over = `era:${k}`))}
					ondragleave={() => (over = null)}
					ondrop={(e) => (e.preventDefault(), dropOn(g, null))}
				>
					<span class="era-marker" aria-hidden="true">{#if g.icon}<Icon name={g.icon} size="md" />{/if}</span>
					<div class="era-text">
						<button class="era-toggle" aria-expanded={open} aria-controls="era-body-{k}" onclick={() => (closedEras[k] = open)}>
							<span class="chev" class:open><Icon name="chevron-right" size="sm" /></span>
							<h3 id="era-{k}">{g.name}</h3>
						</button>
						<p class="era-meta">
							{#if g.abbreviation}<abbr title={g.name}>{g.abbreviation}</abbr>{/if}
							{#if g.range}<span>{g.range}</span>{/if}
							<span>{g.shown.length} {g.shown.length === 1 ? 'entry' : 'entries'}{filtering ? ' shown' : ''}</span>
							{#if g.gmOnly}<span class="chip gm">GM only</span>{/if}
							{#if g.sort === 'manual' && g.id}<span class="chip" title="Arranged by hand">Manual order</span>{/if}
						</p>
						{#if open && g.description.length}<div class="era-desc lore"><RichText body={g.description} /></div>{/if}
						{#if tl.canEdit && g.id}
							<div class="tools">
								<button class="icon-only" aria-label="Move era {g.name} up" disabled={gi === 0} onclick={() => moveEra(g.id!, -1)}><Icon name="chevron-up" size="sm" /></button>
								<button class="icon-only" aria-label="Move era {g.name} down" onclick={() => moveEra(g.id!, 1)}><Icon name="chevron-down" size="sm" /></button>
								<button class="icon-only" aria-label="Edit era {g.name}" onclick={() => (modal = { kind: 'era', era: g })}><Icon name="pencil" size="sm" /></button>
								<button class="icon-only" aria-label="Add an element to {g.name}" onclick={() => openEl({ eraId: g.id })}><Icon name="plus" size="sm" /></button>
								{#if g.sort === 'manual'}
									<form method="POST" action="?/eraSort" use:enhance>
										<input type="hidden" name="id" value={g.id} /><input type="hidden" name="sort" value="auto" />
										<button class="btn small">Sort by year</button>
									</form>
								{/if}
								<form method="POST" action="?/eraDelete" use:enhance={({ cancel }) => { if (!confirm(`Delete the era “${g.name}”? Its elements are kept and move to “Outside any era”.`)) cancel(); }}>
									<input type="hidden" name="id" value={g.id} />
									<button class="icon-only" aria-label="Delete era {g.name}"><Icon name="trash-2" size="sm" /></button>
								</form>
							</div>
						{/if}
					</div>
				</div>

				{#if open}
					<ol id="era-body-{k}" class="items">
						{#each g.shown as e, ei (e.id)}
							{@const s = side.get(e.id)}
							{@const cardOpen = !closedCards[e.id]}
							<li
								class="item {s}"
								class:over={over === e.id}
								class:dragging={drag?.id === e.id}
								style:--c={e.color ?? g.color ?? 'var(--accent)'}
								ondragover={(ev) => drag && (ev.preventDefault(), (over = e.id))}
								ondragleave={() => (over = null)}
								ondrop={(ev) => (ev.preventDefault(), dropOn(g, e.id))}
							>
								<span class="year" aria-hidden={!e.yearLabel}>{e.yearLabel}</span>
								<span class="marker" title={e.yearLabel || undefined}>{#if e.icon}<Icon name={e.icon} size="sm" />{/if}</span>
								<article class="card" aria-labelledby="el-{e.id}">
									<header>
										{#if tl.canEdit && !filtering}
											<span
												class="grip"
												role="button"
												tabindex="-1"
												aria-hidden="true"
												draggable="true"
												title="Drag to reorder"
												ondragstart={(ev) => {
													drag = { id: e.id, from: g.id };
													ev.dataTransfer?.setData('text/plain', e.id);
												}}
												ondragend={() => ((drag = null), (over = null))}><Icon name="grip-vertical" size="sm" /></span
											>
										{/if}
										<button class="card-toggle" aria-expanded={cardOpen} aria-controls="el-body-{e.id}" onclick={() => (closedCards[e.id] = cardOpen)}>
											<h4 id="el-{e.id}">{e.name}</h4>
										</button>
										{#if e.gmOnly}<span class="chip gm" title="Players never see this element">GM only</span>{/if}
									</header>
									<p class="when-m">{e.yearLabel}</p>
									{#if cardOpen}
										<div id="el-body-{e.id}" class="card-body">
											{#if e.ref === 'removed'}
												<p class="link removed">Linked entry was removed</p>
											{:else if e.ref}
												<p class="link"><EntryLink ref={e.ref} thumb /></p>
											{/if}
											{#if e.calendarLabel}<p class="cal"><Icon name="calendar-days" size="sm" /> {e.calendarLabel}</p>{/if}
											{#if e.description.length}
												<div class="desc" class:clamped={!openDesc[e.id]} id="el-desc-{e.id}"><RichText body={e.description} /></div>
												{#if e.description.length > 1 || e.description.some((b) => b.t !== 'p' || b.segs.reduce((n, sg) => n + ('text' in sg ? sg.text.length : 12), 0) > 160)}
													<button class="more" aria-expanded={!!openDesc[e.id]} aria-controls="el-desc-{e.id}" onclick={() => (openDesc[e.id] = !openDesc[e.id])}>{openDesc[e.id] ? 'Show less' : 'Read more'}</button>
												{/if}
											{/if}
											{#if tl.canEdit}
												<div class="tools">
													<button class="icon-only" aria-label="Move {e.name} earlier" disabled={filtering || ei === 0} onclick={() => moveEl(g, e.id, -1)}><Icon name="chevron-up" size="sm" /></button>
													<button class="icon-only" aria-label="Move {e.name} later" disabled={filtering || ei === g.shown.length - 1} onclick={() => moveEl(g, e.id, 1)}><Icon name="chevron-down" size="sm" /></button>
													<button class="icon-only" aria-label="Edit {e.name}" onclick={() => openEl(e)}><Icon name="pencil" size="sm" /></button>
													<form method="POST" action="?/elDelete" use:enhance={({ cancel }) => { if (!confirm(`Remove “${e.name}” from the timeline?`)) cancel(); }}>
														<input type="hidden" name="id" value={e.id} />
														<button class="icon-only" aria-label="Delete {e.name}"><Icon name="trash-2" size="sm" /></button>
													</form>
												</div>
											{/if}
										</div>
									{/if}
								</article>
							</li>
						{:else}
							<li class="none">{filtering ? 'Nothing matches the filter in this era.' : 'No events in this era yet.'}</li>
						{/each}
					</ol>
				{/if}
			</section>
		{/each}
	</div>

	{#if tl.canEdit}
		<form bind:this={reorderForm} method="POST" action={reorder.action} use:enhance hidden>
			<input type="hidden" name="eraId" value={reorder.eraId} />
			<input type="hidden" name="ids" value={reorder.ids} />
		</form>
	{/if}
</section>

{#if modal?.kind === 'era'}
	{@const era = modal.era}
	<Modal open title={era.id ? `Edit ${era.name}` : 'Add an era'} onClose={() => (modal = null)}>
		<form method="POST" action="?/eraSave" class="ledger-form" use:enhance={done}>
			{#if era.id}<input type="hidden" name="id" value={era.id} />{/if}
			<div class="row">
				<div class="field"><label for="era-name">Name</label><input id="era-name" name="name" value={era.name ?? ''} required maxlength="100" /></div>
				<div class="field"><label for="era-abbr">Abbreviation</label><input id="era-abbr" name="abbreviation" value={era.abbreviation ?? ''} maxlength="12" /></div>
			</div>
			<div class="row">
				<div class="field"><label for="era-start">Starting year <span class="hint">optional</span></label><input id="era-start" name="startYear" type="number" value={era.startYear ?? ''} /></div>
				<div class="field"><label for="era-end">Ending year <span class="hint">optional</span></label><input id="era-end" name="endYear" type="number" value={era.endYear ?? ''} /></div>
				<div class="field"><label for="era-color">Colour</label><input id="era-color" name="color" type="color" value={era.color ?? '#6a4c9c'} /></div>
				<div class="field">
					<label for="era-icon">Icon</label>
					<select id="era-icon" name="icon" value={era.icon ?? ''}><option value="">None</option>{#each MARKER_ICONS as i}<option value={i}>{i}</option>{/each}</select>
				</div>
			</div>
			<div class="field"><label for="era-desc">Description</label><textarea id="era-desc" name="description" rows="3">{era.descriptionSource ?? ''}</textarea></div>
			<div class="field">
				<label for="era-vis">Who can see it</label>
				<select id="era-vis" name="visibility" value={era.gmOnly ? 'gm' : 'members'}><option value="members">Everyone who can see the timeline</option><option value="gm">GM only (hides its elements too)</option></select>
			</div>
			{#if error}<p class="form-error" role="alert">{error}</p>{/if}
			<div class="actions"><button class="btn primary">{era.id ? 'Save era' : 'Add era'}</button><button class="btn ghost" type="button" onclick={() => (modal = null)}>Cancel</button></div>
		</form>
	</Modal>
{:else if modal?.kind === 'el' && editing}
	{@const el = modal.el}
	<Modal open title={el.id ? `Edit ${el.name}` : 'Add to the timeline'} onClose={() => (modal = null)}>
		<form method="POST" action="?/elSave" class="ledger-form" use:enhance={done}>
			{#if el.id}<input type="hidden" name="id" value={el.id} />{/if}
			<div class="field">
				<label for="el-entry">Linked entry <span class="hint">optional; leave the name empty to use the entry's</span></label>
				<select id="el-entry" name="entryId" value={el.ref && el.ref !== 'removed' ? el.ref.id : ''}>
					<option value="">None (free-form)</option>
					{#each editing.entries.filter((x) => x.kind !== 'timeline') as x (x.id)}<option value={x.id}>{x.name}{x.gmOnly ? ' (GM only)' : ''}</option>{/each}
				</select>
			</div>
			<div class="field"><label for="el-name">Name</label><input id="el-name" name="name" value={el.name ?? ''} maxlength="140" /></div>
			<div class="row">
				<div class="field"><label for="el-year">Year <span class="hint">orders it</span></label><input id="el-year" name="year" type="number" value={el.year ?? ''} /></div>
				<div class="field"><label for="el-label">Date label <span class="hint">e.g. "Late spring, 1207"</span></label><input id="el-label" name="dateLabel" value={el.dateLabel ?? ''} maxlength="60" /></div>
				<div class="field">
					<label for="el-era">Era</label>
					<select id="el-era" name="eraId" value={el.id ? (el.eraId ?? '') : (el.eraId ?? 'auto')}>
						<option value="auto">Pick by year</option>
						<option value="">Outside any era</option>
						{#each realEras as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
					</select>
				</div>
			</div>
			<div class="field">
				<label for="el-desc">Description <span class="hint">type @ to mention an entry</span></label>
				<MentionInput id="el-desc" name="description" bind:value={elDesc} entries={editing.entries} rows={4} />
			</div>
			<fieldset>
				<legend>Calendar date <span class="hint">optional</span></legend>
				<div class="row">
					<div class="field">
						<label for="el-cal">Calendar</label>
						<select id="el-cal" name="calendarId" bind:value={calPick}><option value="">None</option>{#each editing.calendars as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
					</div>
					{#if calendar}
						{@const d = el.calendarDate && el.calendarDate.calendarId === calendar.id ? el.calendarDate : calendar.today}
						<div class="field"><label for="el-cd">Day</label><input id="el-cd" name="calDay" type="number" min="1" value={d.day} /></div>
						<div class="field"><label for="el-cm">Month</label><select id="el-cm" name="calMonth" value={d.month}>{#each calendar.months as m, i}<option value={i + 1}>{m}</option>{/each}</select></div>
						<div class="field"><label for="el-cy">Year</label><input id="el-cy" name="calYear" type="number" value={d.year} /></div>
					{/if}
				</div>
			</fieldset>
			<div class="row">
				<div class="field"><label for="el-color">Marker colour</label><input id="el-color" name="color" type="color" value={el.color ?? '#6a4c9c'} /></div>
				<div class="field">
					<label for="el-icon">Marker icon</label>
					<select id="el-icon" name="icon" value={el.icon ?? ''}><option value="">None</option>{#each MARKER_ICONS as i}<option value={i}>{i}</option>{/each}</select>
				</div>
				<div class="field">
					<label for="el-vis">Who can see it</label>
					<select id="el-vis" name="visibility" value={el.gmOnly ? 'gm' : 'members'}><option value="members">Everyone who can see the timeline</option><option value="gm">GM only</option></select>
				</div>
			</div>
			{#if error}<p class="form-error" role="alert">{error}</p>{/if}
			<div class="actions"><button class="btn primary">{el.id ? 'Save' : 'Add'}</button><button class="btn ghost" type="button" onclick={() => (modal = null)}>Cancel</button></div>
		</form>
	</Modal>
{/if}

<style>
	.timeline {
		--axis: 3px;
		--marker: 2rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem 1rem;
	}
	.btns,
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.filters select {
		padding: 0.3rem 0.4rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--paper);
		color: var(--ink);
	}
	.axis-wrap {
		position: relative;
	}
	/* the central axis */
	.axis-wrap::before {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(50% - var(--axis) / 2);
		width: var(--axis);
		background: var(--rule-strong);
		border-radius: 2px;
	}
	.era {
		position: relative;
		margin-bottom: 1.5rem;
	}
	.era-head {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding: 0.5rem 0 1rem;
	}
	.era-head.over {
		outline: 2px dashed var(--accent);
		outline-offset: 2px;
		border-radius: var(--radius);
	}
	.era-marker {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 2.6rem;
		height: 2.6rem;
		border-radius: 50%;
		background: var(--era);
		color: #fff;
		box-shadow: 0 0 0 4px var(--paper);
	}
	.era-text {
		position: relative;
		z-index: 1;
		margin-top: 0.4rem;
		padding: 0.5rem 1rem;
		max-width: 34rem;
		background: var(--paper);
		border: var(--border-w, 1px) solid color-mix(in srgb, var(--era) 45%, var(--rule));
		border-top: 4px solid var(--era);
		border-radius: var(--radius);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
	}
	.era-toggle,
	.card-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		border: 0;
		background: transparent;
		color: inherit;
		cursor: pointer;
		padding: 0.1rem 0;
		text-align: left;
	}
	.era-toggle h3 {
		font-size: 1.35rem;
	}
	.chev {
		display: inline-grid;
		transition: transform 0.15s;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.era-meta {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.2rem 0.7rem;
		font-size: 0.85rem;
		color: var(--ink-3);
		font-weight: 700;
	}
	.era-desc {
		font-size: 0.95rem;
		text-align: left;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.1rem;
	}
	.tools form {
		display: inline;
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.item {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--marker) minmax(0, 1fr);
		column-gap: 1.25rem;
		align-items: start;
		padding: 0.4rem 0;
	}
	.item.over .card {
		box-shadow: 0 -3px 0 var(--accent);
	}
	.item.dragging {
		opacity: 0.5;
	}
	.marker {
		grid-column: 2;
		grid-row: 1;
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		width: var(--marker);
		height: var(--marker);
		margin-top: 0.6rem;
		border-radius: 50%;
		background: var(--c);
		color: #fff;
		box-shadow: 0 0 0 4px var(--paper);
	}
	.marker:empty::after {
		content: '';
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		background: #fff;
	}
	.year {
		grid-row: 1;
		margin-top: 0.85rem;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.05rem;
		color: var(--c);
		font-variant-numeric: tabular-nums;
	}
	.card {
		grid-row: 1;
		position: relative;
		padding: 0.6rem 0.85rem 0.7rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		min-width: 0;
	}
	/* card on the left: year on the right of the axis, and the reverse */
	.left .card {
		grid-column: 1;
		border-right: 4px solid var(--c);
	}
	.left .year {
		grid-column: 3;
		text-align: left;
	}
	.right .card {
		grid-column: 3;
		border-left: 4px solid var(--c);
	}
	.right .year {
		grid-column: 1;
		text-align: right;
	}
	/* a small pointer from card to axis */
	.card::after {
		content: '';
		position: absolute;
		top: 1rem;
		width: 0.75rem;
		height: 0.75rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		transform: rotate(45deg);
	}
	.left .card::after {
		right: -0.6rem;
		border-left: 0;
		border-bottom: 0;
		background: var(--c);
	}
	.right .card::after {
		left: -0.6rem;
		border-right: 0;
		border-top: 0;
		background: var(--c);
	}
	.card header {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.card h4 {
		font-family: var(--font-display);
		font-size: 1.1rem;
		font-weight: 600;
		margin: 0;
	}
	.when-m {
		display: none;
		font-weight: 700;
		color: var(--c);
		font-size: 0.9rem;
	}
	.grip {
		cursor: grab;
		color: var(--ink-3);
	}
	.card-body {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin-top: 0.3rem;
	}
	.link,
	.cal {
		font-size: 0.9rem;
		display: flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--ink-2);
	}
	.removed {
		font-style: italic;
		color: var(--ink-3);
	}
	.desc {
		font-family: var(--font-lore);
		font-size: 0.95rem;
		color: var(--ink-2);
	}
	.desc.clamped {
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.desc :global(p + p) {
		margin-top: 0.5em;
	}
	.more {
		align-self: flex-start;
		border: 0;
		background: transparent;
		color: var(--link, var(--accent));
		font-weight: 700;
		cursor: pointer;
		padding: 0;
		text-decoration: underline;
		text-underline-offset: 0.18em;
	}
	.card .tools {
		justify-content: flex-start;
	}
	.none {
		position: relative;
		z-index: 1;
		text-align: center;
		color: var(--ink-3);
		font-style: italic;
		background: var(--paper);
		width: fit-content;
		margin: 0 auto;
		padding: 0.3rem 0.6rem;
	}
	/* phones: one column, axis on the left */
	@media (max-width: 720px) {
		.axis-wrap::before {
			left: calc(var(--marker) / 2 - var(--axis) / 2);
		}
		.era-head {
			align-items: flex-start;
			text-align: left;
		}
		.era-marker {
			width: var(--marker);
			height: var(--marker);
		}
		.era-text {
			align-items: flex-start;
			margin-left: calc(var(--marker) + 0.75rem);
			margin-top: -2rem;
			max-width: none;
		}
		.era-meta,
		.tools {
			justify-content: flex-start;
		}
		.item {
			grid-template-columns: var(--marker) minmax(0, 1fr);
			column-gap: 0.75rem;
		}
		.marker {
			grid-column: 1;
		}
		.left .card,
		.right .card {
			grid-column: 2;
			border-right: var(--border-w, 1px) solid var(--rule);
			border-left: 4px solid var(--c);
		}
		.left .card::after,
		.right .card::after {
			left: -0.6rem;
			right: auto;
		}
		.year {
			display: none;
		}
		.when-m {
			display: block;
		}
		.none {
			margin-left: calc(var(--marker) + 0.75rem);
		}
	}
</style>
