<script lang="ts">
	import { enhance } from '$app/forms';
	import { KINDS } from '#lib/nav';
	import { TONE_INFO } from '#lib/relations';
	import type { EntryKind, RelationField, RelationTone, RelationView } from '#lib/types';

	// Create or edit one relation. Posts to the Relations page's actions, so the
	// list and the web share the same server checks.
	let {
		entries,
		types = [],
		relation = null,
		fromId = '',
		toId = '',
		compact = false,
		onDone,
		onCancel
	}: {
		entries: { id: string; name: string; kind: EntryKind; gmOnly: boolean }[];
		/** the world's relationship types (live ones, plus the relation's own if archived) */
		types?: { id: string; name: string; inverseName: string | null; tone: RelationTone; fromKinds: EntryKind[]; toKinds: EntryKind[]; fields: RelationField[]; archived?: boolean }[];
		relation?: RelationView | null;
		fromId?: string;
		toId?: string;
		compact?: boolean;
		onDone: (msg: string) => void;
		onCancel: () => void;
	} = $props();

	const init = () => ({
		from: relation?.from.id ?? fromId,
		to: relation?.to.id ?? toId,
		label: relation?.label ?? '',
		twoWay: !!relation?.reverseLabel,
		reverse: relation?.reverseLabel ?? '',
		tone: (relation?.tone ?? 'neutral') as RelationTone,
		shared: relation ? !relation.gmOnly : true,
		typeId: relation?.typeId ?? '',
		description: relation?.description ?? '',
		meta: Object.fromEntries(Object.entries(relation?.metadata ?? {}).map(([k, x]) => [k, x])) as Record<string, string | number | boolean>
	});
	let v = $state(init());
	let error = $state('');
	let pending = $state(false);

	const name = (id: string) => entries.find((e) => e.id === id)?.name ?? '…';
	const endGmOnly = $derived(entries.some((e) => (e.id === v.from || e.id === v.to) && e.gmOnly));
	const uid = $props.id();

	// an archived type stays available only to the relation that already uses it
	const offered = $derived(types.filter((t) => !t.archived || t.id === relation?.typeId));
	const type = $derived(offered.find((t) => t.id === v.typeId) ?? null);
	function pickType(id: string) {
		v.typeId = id;
		const t = offered.find((x) => x.id === id);
		if (t) v.tone = t.tone;
	}

	// entries grouped by kind, so a long campaign stays scannable; a type limits the kinds at each end
	const grouped = (allowed: EntryKind[] | undefined, keep: string) =>
		(Object.keys(KINDS) as EntryKind[])
			.map((k) => ({ label: KINDS[k].label, items: entries.filter((e) => e.kind === k && (!allowed?.length || allowed.includes(k) || e.id === keep)) }))
			.filter((g) => g.items.length);
	const fromGroups = $derived(grouped(type?.fromKinds, v.from));
	const toGroups = $derived(grouped(type?.toKinds, v.to));
</script>

<form
	class="rel-form"
	class:compact
	method="POST"
	action="?/{relation ? 'update' : 'create'}"
	use:enhance={({ action }) => {
		pending = true;
		error = '';
		const removing = action.search.includes('remove');
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'success') {
				await update({ reset: false });
				onDone(removing ? 'Relation deleted.' : relation ? 'Relation saved.' : 'Relation added.');
			} else if (result.type === 'failure') error = String(result.data?.relationError ?? 'Could not save. Try again.');
			else error = 'Could not save. Try again.';
		};
	}}
>
	{#if relation}<input type="hidden" name="id" value={relation.id} />{/if}
	{#if offered.length}
		<div class="type-field">
			<label for="{uid}-type">Kind of relation</label>
			<select id="{uid}-type" name="typeId" value={v.typeId} onchange={(e) => pickType(e.currentTarget.value)}>
				<option value="">Describe it in my own words</option>
				{#each offered as t (t.id)}<option value={t.id}>{t.name}{t.inverseName && t.inverseName !== t.name ? ` / ${t.inverseName}` : ''}</option>{/each}
			</select>
		</div>
	{/if}
	<div class="ends">
		<div>
			<label for="{uid}-from">From</label>
			<select id="{uid}-from" name="fromId" bind:value={v.from} required>
				<option value="" disabled>Choose an entry</option>
				{#each fromGroups as g (g.label)}
					<optgroup label={g.label}>
						{#each g.items as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</div>
		<div class="label-field">
			{#if type}
				<span class="label-like">is…</span>
				<p class="type-name">{type.name}</p>
			{:else}
				<label for="{uid}-label">is…</label>
				<input id="{uid}-label" name="label" bind:value={v.label} maxlength="60" placeholder="rival of, works for, owes money to" autocomplete="off" required />
			{/if}
		</div>
		<div>
			<label for="{uid}-to">To</label>
			<select id="{uid}-to" name="toId" bind:value={v.to} required>
				<option value="" disabled>Choose an entry</option>
				{#each toGroups as g (g.label)}
					<optgroup label={g.label}>
						{#each g.items as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</div>
	</div>

	{#if type}
		{#if type.inverseName}<p class="hint">{v.to ? name(v.to) : 'The other entry'} {type.inverseName} {v.from ? name(v.from) : 'the first entry'}.</p>{/if}
		{#if type.fields.length}
			<fieldset class="details">
				<legend>Details</legend>
				{#each type.fields as f (f.key)}
					{#if f.type === 'checkbox'}
						<label class="check"><input type="checkbox" name="meta.{f.key}" checked={v.meta[f.key] === true} /> {f.label}</label>
					{:else}
						<div class="detail">
							<label for="{uid}-m-{f.key}">{f.label}</label>
							{#if f.type === 'dropdown'}
								<select id="{uid}-m-{f.key}" name="meta.{f.key}" value={String(v.meta[f.key] ?? '')}>
									<option value="">Not set</option>
									{#each f.options as o (o)}<option value={o}>{o}</option>{/each}
								</select>
							{:else}
								<input id="{uid}-m-{f.key}" name="meta.{f.key}" type={f.type === 'number' ? 'number' : f.type === 'date' ? 'text' : 'text'} step="any" maxlength="200" value={String(v.meta[f.key] ?? '')} placeholder={f.type === 'date' ? 'Any date, in your world’s calendar' : ''} autocomplete="off" />
							{/if}
						</div>
					{/if}
				{/each}
			</fieldset>
		{/if}
	{:else}
	<label class="check"><input type="checkbox" name="twoWay" bind:checked={v.twoWay} /> It reads both ways</label>
	{/if}
	{#if !type && v.twoWay}
		<div class="reverse">
			<label for="{uid}-rev">{v.to ? name(v.to) : 'The other entry'} is…</label>
			<input id="{uid}-rev" name="reverseLabel" bind:value={v.reverse} maxlength="60" placeholder={v.label || 'the same, if left empty'} autocomplete="off" />
			<span class="hint">…{v.from ? name(v.from) : 'the first entry'}</span>
		</div>
	{/if}

	<fieldset class="tones">
		<legend>Tone</legend>
		{#each Object.entries(TONE_INFO) as [t, info] (t)}
			<label class="tone tone-{t}"><input type="radio" name="tone" value={t} bind:group={v.tone} /><svg width="28" height="10" aria-hidden="true"><line x1="2" y1="5" x2="26" y2="5" /></svg>{info.label}</label>
		{/each}
	</fieldset>

	<div class="note">
		<label for="{uid}-desc">Note <span class="hint">(optional)</span></label>
		<textarea id="{uid}-desc" name="description" bind:value={v.description} maxlength="600" rows="2" placeholder="How it started, what it costs, what nobody says aloud"></textarea>
	</div>

	<label class="check"><input type="checkbox" name="shared" bind:checked={v.shared} /> Show this relation to players</label>
	{#if v.shared && endGmOnly}
		<p class="hint">One end is GM only, so players won’t see this relation until that entry is shared too.</p>
	{/if}

	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<div class="actions">
		<button class="btn primary" disabled={pending}>{relation ? 'Save relation' : 'Add relation'}</button>
		<button class="btn ghost" type="button" onclick={onCancel}>Cancel</button>
		{#if relation}
			<button class="btn ghost danger" formaction="?/remove" formnovalidate disabled={pending}>Delete</button>
		{/if}
	</div>
</form>

<style>
	.rel-form {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.ends {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: 0.6rem;
		align-items: end;
	}
	.compact .ends {
		grid-template-columns: 1fr;
	}
	@media (max-width: 40rem) {
		.ends {
			grid-template-columns: 1fr;
		}
	}
	label,
	legend {
		display: block;
		font-weight: 700;
		font-size: 0.85rem;
		margin-bottom: 0.25rem;
	}
	select,
	textarea,
	input:not([type='checkbox']):not([type='radio']) {
		width: 100%;
		min-height: 2.5rem;
		padding: 0.4rem 0.55rem;
		border-radius: var(--radius-sm);
		border: var(--border-w, 1px) solid var(--rule-strong);
		background: var(--surface);
	}
	.check {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		font-weight: 400;
		font-size: 0.95rem;
		margin: 0;
	}
	textarea {
		font: inherit;
		resize: vertical;
	}
	.label-like {
		display: block;
		font-weight: 700;
		font-size: 0.85rem;
		margin-bottom: 0.25rem;
	}
	.type-name {
		margin: 0;
		min-height: 2.5rem;
		display: flex;
		align-items: center;
		font-weight: 700;
	}
	.details {
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		padding: 0.6rem 0.8rem 0.8rem;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
		gap: 0.5rem 0.8rem;
	}
	.details legend {
		padding: 0 0.3rem;
	}
	.reverse {
		display: grid;
		gap: 0.25rem;
		padding-left: 1.5rem;
	}
	.reverse label {
		margin: 0;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3);
	}
	.tones {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
	}
	.tones legend {
		width: 100%;
	}
	.tone {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 400;
		font-size: 0.95rem;
		margin: 0;
	}
	.tone line {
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
	.error {
		color: var(--hidden);
		font-weight: 700;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.danger {
		margin-left: auto;
		color: var(--hidden);
	}
</style>
