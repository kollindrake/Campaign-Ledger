<script lang="ts">
	import { enhance } from '$app/forms';
	import type { CalendarDateParts } from '#lib/types';
	import type { PickEntry } from '../properties/types';

	// Add (or edit) a reminder: a dated note on a calendar, optionally about an
	// entry and optionally recurring (birthdays, holidays, anniversaries …).
	interface Cal {
		id: string;
		name: string;
		months: string[];
		today: CalendarDateParts;
	}
	let {
		calendars,
		entries,
		calendarId = '',
		entryId = '',
		error = null,
		onDone
	}: { calendars: Cal[]; entries: PickEntry[]; calendarId?: string; entryId?: string; error?: string | null; onDone?: () => void } = $props();

	const firstCal = () => calendarId || calendars[0]?.id || '';
	let cal = $state(firstCal());
	const c = $derived(calendars.find((x) => x.id === cal));
	let multi = $state(false);
	const uid = $props.id();
</script>

<form
	method="POST"
	action="?/reminderSave"
	class="ledger-form"
	use:enhance={() => async ({ result, update }) => {
		await update({ reset: false });
		if (result.type === 'success') onDone?.();
	}}
>
	<div class="field">
		<label for="{uid}-title">Title</label>
		<input id="{uid}-title" name="title" required maxlength="120" placeholder="Birthday, festival, anniversary…" />
	</div>
	<div class="row">
		<div class="field">
			<label for="{uid}-cal">Calendar</label>
			<select id="{uid}-cal" name="calendarId" bind:value={cal}>
				{#each calendars as x (x.id)}<option value={x.id}>{x.name}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="{uid}-rec">Repeats</label>
			<select id="{uid}-rec" name="recurrence">
				<option value="none">Once</option>
				<option value="yearly">Every year</option>
				<option value="monthly">Every month</option>
				<option value="weekly">Every week</option>
			</select>
		</div>
	</div>
	{#key cal}
		<fieldset>
			<legend>{multi ? 'Starts' : 'Date'}</legend>
			<div class="row">
				<div class="field"><label for="{uid}-d">Day</label><input id="{uid}-d" name="day" type="number" min="1" value={c?.today.day ?? 1} required /></div>
				<div class="field">
					<label for="{uid}-m">Month</label>
					<select id="{uid}-m" name="month" value={c?.today.month ?? 1}>
						{#each c?.months ?? [] as m, i}<option value={i + 1}>{m}</option>{/each}
					</select>
				</div>
				<div class="field"><label for="{uid}-y">Year</label><input id="{uid}-y" name="year" type="number" value={c?.today.year ?? 1} required /></div>
			</div>
			<label class="check"><input type="checkbox" bind:checked={multi} /> Lasts more than one day</label>
			{#if multi}
				<div class="row">
					<div class="field"><label for="{uid}-ed">Ends: day</label><input id="{uid}-ed" name="endDay" type="number" min="1" value={c?.today.day ?? 1} /></div>
					<div class="field">
						<label for="{uid}-em">Month</label>
						<select id="{uid}-em" name="endMonth" value={c?.today.month ?? 1}>
							{#each c?.months ?? [] as m, i}<option value={i + 1}>{m}</option>{/each}
						</select>
					</div>
					<div class="field"><label for="{uid}-ey">Year</label><input id="{uid}-ey" name="endYear" type="number" value={c?.today.year ?? 1} /></div>
				</div>
			{/if}
		</fieldset>
	{/key}
	<div class="row">
		<div class="field">
			<label for="{uid}-entry">About</label>
			<select id="{uid}-entry" name="entryId" value={entryId}>
				<option value="">Nothing in particular</option>
				{#each entries as e (e.id)}<option value={e.id}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="{uid}-color">Colour</label>
			<input id="{uid}-color" name="color" type="color" value="#6a4c9c" />
		</div>
		<div class="field">
			<label for="{uid}-vis">Who can see it</label>
			<select id="{uid}-vis" name="visibility">
				<option value="members">Everyone in the campaign</option>
				<option value="gm">GM only</option>
			</select>
		</div>
	</div>
	<div class="field">
		<label for="{uid}-desc">Notes</label>
		<input id="{uid}-desc" name="description" maxlength="1000" />
	</div>
	{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	<div class="actions">
		<button class="btn primary">Add reminder</button>
		{#if onDone}<button class="btn ghost" type="button" onclick={onDone}>Cancel</button>{/if}
	</div>
</form>
