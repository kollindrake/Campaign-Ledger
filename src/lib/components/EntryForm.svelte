<script lang="ts">
	import { enhance } from '$app/forms';
	import { KINDS } from '#lib/nav';
	import type { CalendarDateParts, EntryKind } from '#lib/types';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Fold from './mobile/Fold.svelte';
	import { phone } from '#lib/mobile/viewport';
	import type { Mentionable } from './MentionInput.svelte';
	import MarkdownEditor from './markdown/MarkdownEditor.svelte';
	import DirectoryPicker from './DirectoryPicker.svelte';
	import IdentifierField from './IdentifierField.svelte';

	// One editor for every entry kind: shared fields first, then the few
	// settings that belong to the kind. Used by "New entry" and "Edit".
	interface CalendarOption {
		id: string;
		name: string;
		months: string[];
		weekdays: string[];
		today: CalendarDateParts;
		loops: boolean;
	}
	interface Values {
		kind: EntryKind;
		name: string;
		/** the unique identifier ('' or unset for a new entry) */
		identifier?: string;
		summary: string;
		body: string;
		visibility: 'gm' | 'members';
		/** '' is the World root */
		directoryId: string;
		tags: string;
		role: string;
		title: string;
		playerId: string;
		affiliationId: string;
		number: number | string;
		playedOn: string;
		calendar: Record<string, string | number | boolean> | null;
		timelineType: string;
		relatedIds: string[];
	}

	let {
		values,
		creating,
		options,
		eventDates = {},
		error = null,
		kinds,
		uploadAction = null,
		selfId = null,
		canHide = true
	}: {
		values: Values;
		creating: boolean;
		options: { entries: (Mentionable & { gmOnly: boolean })[]; entriesLater?: boolean; calendars: CalendarOption[]; factions: { id: string; name: string }[]; players: { id: string; name: string }[]; kits: { id: string; name: string; count: number }[]; templates?: { id: string; name: string; count: number; visibility?: 'gm' | 'members' | null }[]; folders: { id: string; path: string; depth: number }[] };
		eventDates?: Record<string, CalendarDateParts>;
		error?: string | null;
		kinds: EntryKind[];
		/** where images in the text are uploaded, when the page supports it */
		uploadAction?: string | null;
		/** the entry being edited, for the identifier check */
		selfId?: string | null;
		/** may set an entry GM only (View GM-only Content) */
		canHide?: boolean;
	} = $props();
	let formEl = $state<HTMLFormElement>();
	// On a phone, Back sits right above the form: don't drop a note over a stray tap.
	let touched = false;
	beforeNavigate((nav) => {
		if (phone.current && touched && !pending && nav.type !== 'leave' && !confirm('Leave without saving?')) nav.cancel();
	});

	// Links in the text (and a timeline's elements, after a change of kind)
	// pick from every entry; unless the form opened as a timeline, that list
	// is fetched after the page loads instead of being sent with it.
	let loaded = $state.raw<{ for: unknown; entries: (Mentionable & { gmOnly: boolean })[] } | null>(null);
	const entries = $derived(loaded?.for === options ? loaded.entries : options.entries);
	$effect(() => {
		const forOptions = options;
		if (!forOptions.entriesLater) return;
		fetch(`/c/${page.params.campaign}/pick.json`)
			.then((r) => (r.ok ? r.json() : null))
			.then((j: { entries: (Mentionable & { gmOnly: boolean })[] } | null) => {
				if (j && options === forOptions) loaded = { for: forOptions, entries: j.entries };
			})
			.catch(() => {});
	});

	const initial = () => values;
	let kind = $state<EntryKind>(initial().kind);
	let entryName = $state(initial().name);
	let body = $state(initial().body);
	let pending = $state(false);
	const initialTemplate = () => (creating ? 'gregorian' : 'custom');
	let template = $state(initialTemplate());
	const firstCal = () => Object.keys(eventDates)[0] ?? options.calendars[0]?.id ?? '';
	let eventCal = $state(firstCal());
	const cal = $derived(options.calendars.find((c) => c.id === eventCal));
	const eventDate = $derived(eventDates[eventCal] ?? cal?.today ?? { year: 1, month: 1, day: 1 });
	const c = $derived(values.calendar ?? {});
	let ownDate = $state(!!initial().calendar?.ownDate);
</script>

<form
	method="POST"
	action={creating ? '?/create' : '?/save'}
	class="ledger-form entry-form"
	bind:this={formEl}
	oninput={() => (touched = true)}
	use:enhance={() => {
		pending = true;
		return async ({ update }) => {
			await update({ reset: false });
			pending = false;
		};
	}}
>
	{#if creating}
		<div class="field">
			<label for="ef-kind">Kind of entry</label>
			<select id="ef-kind" name="kind" bind:value={kind}>
				{#each kinds as k}<option value={k}>{KINDS[k].singular}</option>{/each}
			</select>
		</div>
	{/if}

	<div class="field">
		<label for="ef-name">Name</label>
		<input id="ef-name" name="name" bind:value={entryName} required maxlength="120" autocomplete="off" />
	</div>
	<Fold label="Directory, summary and address" icon="folder">
	<IdentifierField name={entryName} value={values.identifier ?? ''} {creating} {selfId} />
	<DirectoryPicker folders={options.folders} value={values.directoryId} {creating} />
	<div class="field">
		<label for="ef-summary">Summary <span class="hint">one line, shown in lists and search</span></label>
		<input id="ef-summary" name="summary" value={values.summary} maxlength="400" autocomplete="off" />
	</div>
	</Fold>

	{#if kind === 'character'}
		<fieldset>
			<legend>Character</legend>
			<div class="row">
				<div class="field">
					<label for="ef-role">Role</label>
					<select id="ef-role" name="role" value={values.role}>
						<option value="pc">Player character</option>
						<option value="ally">Ally</option>
						<option value="npc">Non-player character</option>
					</select>
				</div>
				<div class="field">
					<label for="ef-title">Title</label>
					<input id="ef-title" name="title" value={values.title} maxlength="60" />
				</div>
				<div class="field">
					<label for="ef-player">Player</label>
					<select id="ef-player" name="playerId" value={values.playerId}>
						<option value="">None</option>
						{#each options.players as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="ef-aff">Affiliation</label>
					<select id="ef-aff" name="affiliationId" value={values.affiliationId}>
						<option value="">None</option>
						{#each options.factions as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
					</select>
				</div>
			</div>
		</fieldset>
	{:else if kind === 'session'}
		<fieldset>
			<legend>Session</legend>
			<div class="row">
				<div class="field">
					<label for="ef-num">Number</label>
					<input id="ef-num" name="number" type="number" min="0" value={values.number} required />
				</div>
				<div class="field">
					<label for="ef-played">Played on</label>
					<input id="ef-played" name="playedOn" type="date" value={values.playedOn} required />
				</div>
			</div>
		</fieldset>
	{:else if kind === 'event'}
		<fieldset>
			<legend>When</legend>
			{#if options.calendars.length}
				<div class="row">
					<div class="field">
						<label for="ef-cal">Calendar</label>
						<select id="ef-cal" name="calendarId" bind:value={eventCal}>
							{#each options.calendars as oc (oc.id)}<option value={oc.id}>{oc.name}</option>{/each}
						</select>
					</div>
					{#key eventCal}
						<div class="field">
							<label for="ef-day">Day</label>
							<input id="ef-day" name="day" type="number" min="1" value={eventDate.day} required />
						</div>
						<div class="field">
							<label for="ef-month">Month</label>
							<select id="ef-month" name="month" value={eventDate.month}>
								{#each cal?.months ?? [] as m, i}<option value={i + 1}>{m}</option>{/each}
							</select>
						</div>
						<div class="field">
							<label for="ef-year">Year</label>
							<input id="ef-year" name="year" type="number" value={eventDate.year} required />
						</div>
					{/key}
				</div>
				{#if options.calendars.length > 1}
					<div class="field">
						<span class="label-like">Also show it in</span>
						{#each options.calendars.filter((x) => x.id !== eventCal) as oc (oc.id)}
							<label class="check"><input type="checkbox" name="alsoIn" value={oc.id} checked={!!eventDates[oc.id]} /> {oc.name}</label>
						{/each}
						<span class="hint">The same day is shown in each calendar's own reckoning; nothing is copied.</span>
					</div>
				{/if}
			{:else}
				<p class="hint">Create a calendar first; events are dated in a calendar.</p>
			{/if}
		</fieldset>
	{:else if kind === 'timeline'}
		<fieldset>
			<legend>Timeline</legend>
			<div class="field">
				<label for="ef-tltype">Type <span class="hint">e.g. World history, Dynasty, Campaign</span></label>
				<input id="ef-tltype" name="timelineType" value={values.timelineType} maxlength="60" />
			</div>
			<div class="field">
				<label for="ef-related">Related entries</label>
				<select id="ef-related" name="relatedIds" multiple size="6">
					{#each entries.filter((e) => e.kind !== 'timeline') as e (e.id)}<option value={e.id} selected={values.relatedIds.includes(e.id)}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
				</select>
				<span class="hint">Hold Ctrl (⌘ on a Mac) to pick several.</span>
			</div>
		</fieldset>
	{:else if kind === 'calendar'}
		<fieldset class="cal">
			<legend>Calendar</legend>
			{#if creating}
				<div class="field">
					<label for="ef-template">Start from</label>
					<select id="ef-template" name="template" bind:value={template}>
						<option value="gregorian">Gregorian (real-world) calendar</option>
						<option value="blank">Blank fictional calendar</option>
						<option value="custom">Write my own below</option>
					</select>
					<span class="hint">You can change every setting afterwards.</span>
				</div>
			{/if}
			{#if !creating || template === 'custom'}
				<div class="row">
					<div class="field">
						<label for="ef-months">Months <span class="hint">one per line, "Name: days"</span></label>
						<textarea id="ef-months" name="months" rows="8" value={String(c.months ?? 'First Month: 30\nSecond Month: 30')}></textarea>
					</div>
					<div class="field">
						<label for="ef-weekdays">Weekdays <span class="hint">one per line, in order</span></label>
						<textarea id="ef-weekdays" name="weekdays" rows="8" value={String(c.weekdays ?? 'Firstday\nSecondday\nRestday')}></textarea>
					</div>
				</div>
				<fieldset>
					<legend>Today in this calendar <span class="hint">pins it to the campaign's shared day, so every calendar stays in step</span></legend>
					<div class="row">
						<div class="field"><label for="ef-ay">Year</label><input id="ef-ay" name="alignYear" type="number" value={c.alignYear ?? 1} /></div>
						<div class="field"><label for="ef-am">Month (number)</label><input id="ef-am" name="alignMonth" type="number" min="1" value={c.alignMonth ?? 1} /></div>
						<div class="field"><label for="ef-ad">Day</label><input id="ef-ad" name="alignDay" type="number" min="1" value={c.alignDay ?? 1} /></div>
						<div class="field"><label for="ef-aw">Weekday (number, from 0)</label><input id="ef-aw" name="alignWeekday" type="number" min="0" value={c.alignWeekday ?? 0} /></div>
					</div>
				</fieldset>
				<div class="row">
					<div class="field">
						<label for="ef-format">Date format</label>
						<input id="ef-format" name="format" value={String(c.format ?? '{day} {month} {year}')} />
						<span class="hint">{'{day} {ordinal} {month} {monthNumber} {year} {era} {suffix} {weekday}'}</span>
					</div>
					<div class="field">
						<label for="ef-fstyle">Format tokens</label>
						<select id="ef-fstyle" name="formatStyle" value={c.formatStyle ?? 'braces'}>
							<option value="braces">Ledger: {'{day} {month}'}</option>
							<option value="kanka">Kanka: d M m y E s</option>
						</select>
					</div>
					<div class="field"><label for="ef-era">Current era</label><input id="ef-era" name="era" value={String(c.era ?? '')} maxlength="60" /></div>
					<div class="field"><label for="ef-suffix">Year suffix</label><input id="ef-suffix" name="suffix" value={String(c.suffix ?? '')} maxlength="20" /></div>
				</div>
				<div class="row">
					<label class="check"><input type="checkbox" name="yearZero" checked={c.yearZero !== false} /> This calendar has a year zero</label>
					<div class="field"><label for="ef-fwd">Weeks start on (number, from 0)</label><input id="ef-fwd" name="firstWeekday" type="number" min="0" value={c.firstWeekday ?? 0} /></div>
					<div class="field">
						<label for="ef-parent">Parent calendar <span class="hint">shows its reminders here</span></label>
						<select id="ef-parent" name="parentId" value={c.parentId ?? ''}>
							<option value="">None</option>
							{#each options.calendars as oc (oc.id)}<option value={oc.id} disabled={oc.loops}>{oc.name}{oc.loops ? ' (would make a loop)' : ''}</option>{/each}
						</select>
					</div>
				</div>
				<div class="row">
					<div class="field">
						<label for="ef-leap">Leap rules <span class="hint">"month, days, every, offset", e.g. 2, 1, 4, 0</span></label>
						<textarea id="ef-leap" name="leapRules" rows="3" value={String(c.leapRules ?? '')}></textarea>
					</div>
					<div class="field">
						<label for="ef-seasons">Seasons <span class="hint">"Name: month/day"</span></label>
						<textarea id="ef-seasons" name="seasons" rows="3" value={String(c.seasons ?? '')}></textarea>
					</div>
					<div class="field">
						<label for="ef-moons">Moons <span class="hint">"Name: cycle days, offset"</span></label>
						<textarea id="ef-moons" name="moons" rows="3" value={String(c.moons ?? '')}></textarea>
					</div>
				</div>
				<fieldset>
					<legend>Present date</legend>
					<label class="check"><input type="checkbox" name="ownDate" bind:checked={ownDate} /> Keep its own present date instead of following the campaign day</label>
					{#if ownDate}
						<div class="row">
							<div class="field"><label for="ef-cy">Year</label><input id="ef-cy" name="currentYear" type="number" value={c.currentYear ?? 1} /></div>
							<div class="field"><label for="ef-cm">Month (number)</label><input id="ef-cm" name="currentMonth" type="number" min="1" value={c.currentMonth ?? 1} /></div>
							<div class="field"><label for="ef-cd">Day</label><input id="ef-cd" name="currentDayOfMonth" type="number" min="1" value={c.currentDayOfMonth ?? 1} /></div>
						</div>
					{/if}
					<label class="check"><input type="checkbox" name="autoAdvance" checked={!!c.autoAdvance} /> Advance one day automatically at midnight UTC</label>
				</fieldset>
			{/if}
		</fieldset>
	{/if}

	<div class="field">
		<label for="ef-body">Text <span class="hint">Markdown: use the toolbar, or type @ to link an entry</span></label>
		<MarkdownEditor id="ef-body" name="body" bind:value={body} {entries} slug={page.params.campaign ?? ''} {uploadAction} subject={entryName} onsave={() => formEl?.requestSubmit()} />
	</div>
	<Fold label={canHide ? 'Tags and who can see it' : 'Tags'} icon="eye">
	<div class="row">
		<div class="field">
			<label for="ef-tags">Tags <span class="hint">comma separated</span></label>
			<input id="ef-tags" name="tags" value={values.tags} />
		</div>
		{#if canHide}
		<div class="field">
			<label for="ef-vis">Who can see it</label>
			<select id="ef-vis" name="visibility" value={values.visibility}>
				<option value="members">Members who can open its directory</option>
				<option value="gm">GM only</option>
			</select>
		</div>
		{/if}
		{#if creating && options.templates?.length}
			<div class="field">
				<label for="ef-tpl">Template</label>
				<select
					id="ef-tpl"
					name="templateId"
					aria-describedby="ef-tpl-hint"
					onchange={(e) => {
						// a template's default visibility fills in "Who can see it"
						const v = options.templates?.find((t) => t.id === e.currentTarget.value)?.visibility;
						const vis = e.currentTarget.form?.elements.namedItem('visibility');
						if (v && vis instanceof HTMLSelectElement) vis.value = v;
					}}
				>
					<option value="">Default for the directory</option>
					<option value="none">No template</option>
					{#each options.templates as t (t.id)}<option value={t.id}>{t.name} ({t.count} {t.count === 1 ? 'field' : 'fields'})</option>{/each}
				</select>
				<p class="hint" id="ef-tpl-hint">The world’s fields and starting text for this kind of page. Editing the template later updates the page too.</p>
			</div>
		{/if}
		{#if creating && options.kits.length}
			<div class="field">
				<label for="ef-kit">Property kit</label>
				<select id="ef-kit" name="kitId">
					<option value="">None</option>
					{#each options.kits as k (k.id)}<option value={k.id}>{k.name} ({k.count})</option>{/each}
				</select>
			</div>
		{/if}
	</div>
	</Fold>

	{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	<div class="actions phone-savebar">
		<button class="btn primary" disabled={pending}>{creating ? 'Create entry' : 'Save changes'}</button>
	</div>
</form>

<style>
	.entry-form {
		max-width: 52rem;
	}
	.label-like {
		font-weight: 700;
	}
	legend .hint {
		margin-left: 0.3rem;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.entry-form {
			gap: 1rem;
		}
		label[for='ef-body'] .hint {
			display: none;
		}
		.actions {
			justify-content: flex-end;
		}
		.entry-form :global(.md-editor) {
			margin-inline: calc(-1 * var(--main-pad-x));
			border-width: 1px 0;
			border-radius: 0;
		}
	}
</style>
