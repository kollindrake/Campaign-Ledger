<script lang="ts">
	import { enhance } from '$app/forms';
	import { KINDS } from '#lib/nav';
	import { TONE_INFO } from '#lib/relations';
	import type { EntryKind, RelationTone, RelationView } from '#lib/types';

	// Create or edit one relation. Posts to the Relations page's actions, so the
	// list and the web share the same server checks.
	let {
		entries,
		relation = null,
		fromId = '',
		toId = '',
		compact = false,
		onDone,
		onCancel
	}: {
		entries: { id: string; name: string; kind: EntryKind; gmOnly: boolean }[];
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
		shared: relation ? !relation.gmOnly : true
	});
	let v = $state(init());
	let error = $state('');
	let pending = $state(false);

	const name = (id: string) => entries.find((e) => e.id === id)?.name ?? '…';
	const endGmOnly = $derived(entries.some((e) => (e.id === v.from || e.id === v.to) && e.gmOnly));
	const uid = $props.id();

	// entries grouped by kind, so a long campaign stays scannable
	const groups = $derived(
		(Object.keys(KINDS) as EntryKind[])
			.map((k) => ({ label: KINDS[k].label, items: entries.filter((e) => e.kind === k) }))
			.filter((g) => g.items.length)
	);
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
	<div class="ends">
		<div>
			<label for="{uid}-from">From</label>
			<select id="{uid}-from" name="fromId" bind:value={v.from} required>
				<option value="" disabled>Choose an entry</option>
				{#each groups as g (g.label)}
					<optgroup label={g.label}>
						{#each g.items as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</div>
		<div class="label-field">
			<label for="{uid}-label">is…</label>
			<input id="{uid}-label" name="label" bind:value={v.label} maxlength="60" placeholder="rival of, works for, owes money to" autocomplete="off" required />
		</div>
		<div>
			<label for="{uid}-to">To</label>
			<select id="{uid}-to" name="toId" bind:value={v.to} required>
				<option value="" disabled>Choose an entry</option>
				{#each groups as g (g.label)}
					<optgroup label={g.label}>
						{#each g.items as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
					</optgroup>
				{/each}
			</select>
		</div>
	</div>

	<label class="check"><input type="checkbox" name="twoWay" bind:checked={v.twoWay} /> It reads both ways</label>
	{#if v.twoWay}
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
