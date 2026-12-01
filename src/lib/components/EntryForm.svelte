<script lang="ts">
	import { enhance } from '$app/forms';
	import { KINDS } from '#lib/nav';
	import type { CalendarDateParts, EntryKind } from '#lib/types';
	import MentionInput, { type Mentionable } from './MentionInput.svelte';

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
		summary: string;
		body: string;
		visibility: 'gm' | 'members';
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
		kinds
	}: {
		values: Values;
		creating: boolean;
		options: { entries: (Mentionable & { gmOnly: boolean })[]; calendars: CalendarOption[]; factions: { id: string; name: string }[]; players: { id: string; name: string }[]; kits: { id: string; name: string; count: number }[] };
		eventDates?: Record<string, CalendarDateParts>;
		error?: string | null;
		kinds: EntryKind[];
	} = $props();

	const initial = () => values;
	let kind = $state<EntryKind>(initial().kind);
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
	action={creating ? undefined : '?/save'}
	class="ledger-form entry-form"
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
		<input id="ef-name" name="name" value={values.name} required maxlength="120" autocomplete="off" />
	</div>
	<div class="field">
		<label for="ef-summary">Summary <span class="hint">one line, shown in lists and search</span></label>
		<input id="ef-summary" name="summary" value={values.summary} maxlength="400" autocomplete="off" />
	</div>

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
					{#each options.entries.filter((e) => e.kind !== 'timeline') as e (e.id)}<option value={e.id} selected={values.relatedIds.includes(e.id)}>{e.name}{e.gmOnly ? ' (GM only)' : ''}</option>{/each}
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
		<label for="ef-body">Text <span class="hint">blank line between paragraphs; type @ to link an entry; **bold**, _italic_</span></label>
		<MentionInput id="ef-body" name="body" bind:value={body} entries={options.entries} rows={10} />
		<details class="fmt">
			<summary>Formatting: headings, lists, tables, callouts, spoilers…</summary>
			<table>
				<tbody>
					<tr><td><code>## Heading</code></td><td>Heading (<code>###</code> for a smaller one)</td></tr>
					<tr><td><code>**bold** _italic_ ++underline++ ~~strike~~</code></td><td>Text styles</td></tr>
					<tr><td><code>- item</code> or <code>1. item</code></td><td>Lists</td></tr>
					<tr><td><code>&gt; quote</code> then <code>&gt; — Author</code></td><td>Quotation with attribution</td></tr>
					<tr><td><code>| a | b |</code> rows, with <code>| --- | --- |</code> after the first</td><td>Table with a header row</td></tr>
					<tr><td><code>:::callout lore Title</code> … <code>:::</code></td><td>Callout box (note, lore, warning, danger, success)</td></tr>
					<tr><td><code>:::spoiler Label</code> … <code>:::</code></td><td>Hidden until the reader clicks</td></tr>
					<tr><td><code>:::details Summary</code> … <code>:::</code></td><td>Collapsible section</td></tr>
					<tr><td><code>:::columns</code> … <code>+++</code> … <code>:::</code></td><td>Side-by-side columns</td></tr>
					<tr><td><code>---</code></td><td>Divider</td></tr>
					<tr><td>add <code>{'{center}'}</code> at the end of a paragraph</td><td>Centre it</td></tr>
				</tbody>
			</table>
		</details>
	</div>
	<div class="row">
		<div class="field">
			<label for="ef-tags">Tags <span class="hint">comma separated</span></label>
			<input id="ef-tags" name="tags" value={values.tags} />
		</div>
		<div class="field">
			<label for="ef-vis">Who can see it</label>
			<select id="ef-vis" name="visibility" value={values.visibility}>
				<option value="members">Everyone in the campaign</option>
				<option value="gm">GM only</option>
			</select>
		</div>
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

	{#if error}<p class="form-error" role="alert">{error}</p>{/if}
	<div class="actions">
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
	.fmt {
		margin-top: 0.4rem;
		font-size: 0.85rem;
	}
	.fmt summary {
		cursor: pointer;
		color: var(--ink-3);
	}
	.fmt table {
		margin-top: 0.4rem;
		border-collapse: collapse;
		width: 100%;
	}
	.fmt td {
		padding: 0.25rem 0.5rem 0.25rem 0;
		border-top: 1px solid var(--rule);
		vertical-align: top;
	}
	.fmt code {
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
	legend .hint {
		margin-left: 0.3rem;
	}
</style>
