<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '../Icon.svelte';
	import type { EntryKind, RelationField, RelationFieldType, RelationTone } from '#lib/types';

	// Create or edit one relationship type. Fields keep their key across
	// renames, so values already stored on relations stay attached.
	type TypeView = { id: string; name: string; inverseName: string | null; tone: RelationTone; fromKinds: EntryKind[]; toKinds: EntryKind[]; fields: RelationField[] };
	let {
		type = null,
		kinds,
		fieldTypes,
		tones,
		error = '',
		onDone
	}: {
		type?: TypeView | null;
		kinds: { value: EntryKind; label: string }[];
		fieldTypes: { value: RelationFieldType; label: string }[];
		tones: { value: string; label: string }[];
		error?: string;
		onDone?: () => void;
	} = $props();

	const uid = $props.id();
	const init = () => ({
		name: type?.name ?? '',
		twoWay: type ? type.inverseName !== null : true,
		inverse: type?.inverseName ?? '',
		tone: type?.tone ?? 'neutral',
		fields: (type?.fields ?? []).map((f) => ({ ...f, optionText: f.options.join(', ') }))
	});
	let v = $state(init());
	let pending = $state(false);

	function addField() {
		v.fields.push({ key: '', label: '', type: 'text', options: [], optionText: '' });
	}
	function move(i: number, by: number) {
		const [f] = v.fields.splice(i, 1);
		v.fields.splice(i + by, 0, f);
	}
</script>

<form
	method="POST"
	action="?/{type ? 'update' : 'create'}"
	class="ledger-form type-form"
	use:enhance={() => {
		pending = true;
		return async ({ result, update }) => {
			pending = false;
			await update({ reset: false });
			if (result.type === 'success') {
				if (!type) v = init();
				onDone?.();
			}
		};
	}}
>
	{#if type}<input type="hidden" name="id" value={type.id} />{/if}
	<div class="row">
		<div class="field">
			<label for="{uid}-name">Reads as</label>
			<input id="{uid}-name" name="name" bind:value={v.name} required maxlength="60" placeholder="member of" autocomplete="off" />
		</div>
		<div class="field">
			<label for="{uid}-tone">Tone</label>
			<select id="{uid}-tone" name="tone" bind:value={v.tone}>{#each tones as t (t.value)}<option value={t.value}>{t.label}</option>{/each}</select>
		</div>
	</div>
	<label class="check"><input type="checkbox" name="twoWay" bind:checked={v.twoWay} /> It reads both ways</label>
	{#if v.twoWay}
		<div class="field">
			<label for="{uid}-inv">From the other end it reads as</label>
			<input id="{uid}-inv" name="inverseName" bind:value={v.inverse} maxlength="60" placeholder={v.name || 'the same, if left empty'} autocomplete="off" />
		</div>
	{/if}

	<div class="row">
		<fieldset>
			<legend>From</legend>
			<p class="hint">Leave all unticked to allow any kind.</p>
			{#each kinds as k (k.value)}<label class="check"><input type="checkbox" name="fromKinds" value={k.value} checked={type?.fromKinds.includes(k.value)} /> {k.label}</label>{/each}
		</fieldset>
		<fieldset>
			<legend>To</legend>
			<p class="hint">Leave all unticked to allow any kind.</p>
			{#each kinds as k (k.value)}<label class="check"><input type="checkbox" name="toKinds" value={k.value} checked={type?.toKinds.includes(k.value)} /> {k.label}</label>{/each}
		</fieldset>
	</div>

	<fieldset>
		<legend>Fields</legend>
		<p class="hint">Details every relation of this type can record, like a rank or a date. Renaming a field keeps what was entered.</p>
		{#each v.fields as f, i (i)}
			<div class="field-row">
				<input type="hidden" name="fieldKey" value={f.key} />
				<div class="field">
					<label for="{uid}-f{i}">Field name</label>
					<input id="{uid}-f{i}" name="fieldLabel" bind:value={f.label} maxlength="60" autocomplete="off" />
				</div>
				<div class="field">
					<label for="{uid}-t{i}">Type</label>
					<select id="{uid}-t{i}" name="fieldType" bind:value={f.type}>{#each fieldTypes as t (t.value)}<option value={t.value}>{t.label}</option>{/each}</select>
				</div>
				<div class="field" class:hide={f.type !== 'dropdown'}>
					<label for="{uid}-o{i}">Choices</label>
					<input id="{uid}-o{i}" name="fieldOptions" bind:value={f.optionText} placeholder="Comma, separated" autocomplete="off" />
				</div>
				<div class="tools">
					<button type="button" class="icon-only" aria-label="Move {f.label || 'field'} up" disabled={i === 0} onclick={() => move(i, -1)}><Icon name="chevron-up" size="sm" /></button>
					<button type="button" class="icon-only" aria-label="Move {f.label || 'field'} down" disabled={i === v.fields.length - 1} onclick={() => move(i, 1)}><Icon name="chevron-down" size="sm" /></button>
					<button type="button" class="icon-only" aria-label="Remove {f.label || 'field'}" onclick={() => v.fields.splice(i, 1)}><Icon name="trash-2" size="sm" /></button>
				</div>
			</div>
		{/each}
		<div><button type="button" class="btn small" onclick={addField}><Icon name="plus" size="sm" /> Add a field</button></div>
	</fieldset>

	{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	<div class="actions"><button class="btn primary" disabled={pending}>{type ? 'Save type' : 'Create type'}</button></div>
</form>

<style>
	.field-row {
		display: grid;
		grid-template-columns: 2fr 1fr 2fr auto;
		gap: 0.5rem;
		align-items: end;
	}
	.field-row .hide {
		visibility: hidden;
	}
	.tools {
		display: flex;
	}
	@media (max-width: 40rem) {
		.field-row {
			grid-template-columns: 1fr 1fr;
		}
		.field-row .hide {
			display: none;
		}
		.tools {
			grid-column: 1 / -1;
		}
	}
</style>
