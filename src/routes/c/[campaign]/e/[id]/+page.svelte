<script lang="ts">
	import { entryKey } from '#lib/entry-url';
	import { enhance } from '$app/forms';
	import Art from '#lib/components/Art.svelte';
	import EntryFigure from '#lib/components/figure/EntryFigure.svelte';
	import Fold from '#lib/components/mobile/Fold.svelte';
	import EntryLink from '#lib/components/EntryLink.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import RichText from '#lib/components/RichText.svelte';
	import SectionHeading from '#lib/components/SectionHeading.svelte';
	import LeftOpenLine from '#lib/components/session/LeftOpenLine.svelte';
	import { page } from '$app/state';
	import CalendarView from '#lib/components/calendar/CalendarView.svelte';
	import ReminderForm from '#lib/components/calendar/ReminderForm.svelte';
	import PinnedProperties from '#lib/components/properties/PinnedProperties.svelte';
	import PropertiesPanel from '#lib/components/properties/PropertiesPanel.svelte';
	import Modal from '#lib/components/relations/Modal.svelte';
	import TimelineView from '#lib/components/timeline/TimelineView.svelte';
	import MarkdownEditor from '#lib/components/markdown/MarkdownEditor.svelte';
	import { KINDS } from '#lib/nav';
	import { formatDate } from '#lib/time';
	import { beforeNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { uploadImage } from '#lib/components/builder/upload';
	import { tick } from 'svelte';
	import type { PickEntry } from '#lib/components/properties/types';

	let { data, form } = $props();
	const e = $derived(data.entry);
	const kind = $derived(KINDS[e.ref.kind]);
	const big = $derived(e.ref.kind === 'character' || e.ref.kind === 'location');
	// An uploaded picture replaces the generated art in the header. It is shown
	// as the GM set it up (#lib/entry-figure): beside the summary and details
	// (left/right), above the text (center/full width), or not at all (hidden;
	// cards, search and links still use it).
	const hasPicture = $derived(!!e.ref.picture);
	const fig = $derived(e.figure);
	const showFigure = $derived(!!(e.ref.picture && fig && fig.layout !== 'hidden'));
	const beside = $derived(showFigure && (fig?.layout === 'left' || fig?.layout === 'right'));
	const isPortrait = $derived(!hasPicture && e.ref.image?.type === 'portrait');
	const heroClass = $derived(isPortrait ? 'hero-portrait' : big ? 'hero-scene' : 'hero-emblem');
	const glance = $derived(beside && (e.facts.length > 0 || e.eventDates.length > 0 || data.properties.pinned.length > 0 || !!e.summary));

	// ----- the entry's picture (GMs) -----
	let pictureInput = $state<HTMLInputElement>();
	let picturePending = $state(false);
	let pictureStatus = $state('');
	async function pickPicture(ev: Event) {
		const input = ev.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		picturePending = true;
		pictureStatus = 'Uploading picture…';
		const r = await uploadImage(file, '?/picture', 'file', { keepOriginal: true });
		picturePending = false;
		if ('error' in r) {
			pictureStatus = r.error;
			return;
		}
		await invalidateAll();
		pictureStatus = 'Picture saved.';
	}
	let status = $state('');
	let pending = $state(false);

	// GM's Left open editor (session pages only)
	const lf = $derived(data.leftOpenForm);
	let editing = $state(false);
	let loPending = $state(false);
	let loStatus = $state('');

	let addingReminder = $state(false);
	const notice = $derived(page.url.searchParams.has('created') ? 'Entry created.' : page.url.searchParams.has('saved') ? 'Changes saved.' : page.url.searchParams.has('restored') ? 'Older version restored. The text before it is kept in History.' : '');
	const fm = $derived((form ?? null) as Record<string, unknown> | null);

	// Properties and "Mentioned in" share a row under the text. The side column
	// is only there when it has something in it; without it the text and its
	// infobox get the full width.
	const hasProperties = $derived(!!(data.properties.count || data.properties.canConfigure || data.properties.groups.length));
	const hasMentions = $derived(e.backlinks.length > 0 || !e.sessionTrail.length);
	const remindersShown = $derived(data.reminders.length > 0 || !!(e.isGm && data.editing?.calendars.length && e.ref.kind !== 'calendar'));
	const hasSide = $derived((data.properties.pinned.length > 0 && !beside) || remindersShown || data.onTimelines.length > 0 || data.relations.length > 0 || e.people.length > 0 || e.sessionTrail.length > 0);

	// ----- Read / Edit: the text opens for reading; a GM can switch it to the Markdown editor -----
	const canWrite = $derived(e.isGm && !!data.editing);
	let writing = $state(false);
	let draft = $state('');
	let saved = $state('');
	let textPending = $state(false);
	let textStatus = $state('');
	let textError = $state('');
	let leaving = $state<null | 'read'>(null);
	let textForm = $state<HTMLFormElement>();
	let afterSave: 'stay' | 'read' = 'stay';
	const dirty = $derived(writing && draft !== saved);

	function setModeParam(edit: boolean) {
		const url = new URL(page.url.href);
		if (edit) url.searchParams.set('mode', 'edit');
		else url.searchParams.delete('mode');
		url.searchParams.delete('saved');
		url.searchParams.delete('created');
		replaceState(url, page.state);
	}
	async function startWriting() {
		if (!canWrite || writing) return;
		needPicks();
		draft = saved = data.editing?.source ?? '';
		textStatus = textError = '';
		writing = true;
		setModeParam(true);
		await tick();
		document.getElementById('entry-md')?.focus();
	}
	// The entries the GM's editors offer (links, relation-type properties,
	// reminders, timeline elements) are not sent with the page: they load on
	// the GM's first interaction with it (pick.json), and again after a change.
	let picks = $state<PickEntry[] | null>(null);
	let picksFor: unknown = null;
	let picksLoading = false;
	function needPicks() {
		if (!data.editing || picks || picksLoading) return;
		const forData = data.editing;
		picksLoading = true;
		fetch(`/c/${data.campaign.slug}/pick.json`)
			.then((r) => (r.ok ? r.json() : { entries: [] }))
			.then((j: { entries: PickEntry[] }) => {
				if (picksFor === forData) picks = j.entries;
			})
			.catch(() => {})
			.finally(() => (picksLoading = false));
	}
	$effect(() => {
		if (picksFor === data.editing) return;
		picksFor = data.editing;
		picks = null;
		if (writing || addingReminder) needPicks();
	});
	const tools = $derived(data.editing ? { ...data.editing, entries: picks ?? [] } : null);

	function stopWriting(force = false) {
		if (dirty && !force) {
			leaving = 'read';
			return;
		}
		leaving = null;
		writing = false;
		setModeParam(false);
	}
	function save(then: 'stay' | 'read') {
		afterSave = then;
		textForm?.requestSubmit();
	}
	$effect(() => {
		if (canWrite && page.url.searchParams.get('mode') === 'edit' && !writing) startWriting();
	});
	beforeNavigate((nav) => {
		if (dirty && nav.type !== 'leave' && nav.to && nav.to.url.pathname !== page.url.pathname && !confirm('Leave without saving your changes to the text?')) nav.cancel();
	});
</script>

<svelte:window
	onbeforeunload={(ev) => {
		if (dirty) ev.preventDefault();
	}}
/>

<svelte:head><title>{e.ref.name} · {data.campaign.name}</title></svelte:head>

<nav class="crumbs" aria-label="Breadcrumb">
	<a href="/c/{data.campaign.slug}">Dashboard</a>
	<span aria-hidden="true">/</span>
	{#if data.kindList}
		<a href="/c/{data.campaign.slug}/k/{e.ref.kind}">{kind.label}</a>
	{:else}
		<a href="/c/{data.campaign.slug}/w">World</a>
		{#each data.trail as d (d.id)}<span aria-hidden="true">/</span><a href="/c/{data.campaign.slug}/w/{d.slug}">{d.name}</a>{/each}
	{/if}
</nav>

<article class="entry" class:big={big && !hasPicture} class:portrait={isPortrait} class:is-writing={writing} onpointerdown={e.isGm ? needPicks : undefined} onfocusin={e.isGm ? needPicks : undefined}>
	<header class="head">
		{#if e.ref.image && !hasPicture}
			<Art art={e.ref.image} label={isPortrait ? `Portrait of ${e.ref.name}` : ''} class="hero {heroClass}" />
		{/if}
		<div class="head-text">
			<p class="kicker">
				{kind.singular}
				{#if e.ref.visibility === 'gm'}<span class="chip gm">GM only</span>{/if}
			</p>
			<h1>{e.ref.name}</h1>
			{#if !beside}<p class="summary">{e.summary}</p>{/if}
			<div class="tools">
				<form
					method="POST"
					action="?/bookmark"
					use:enhance={() => {
						pending = true;
						return async ({ result, update }) => {
							await update({ reset: false });
							pending = false;
							if (result.type === 'success') status = result.data?.bookmarked ? 'Bookmarked. Find it under Bookmarks.' : 'Bookmark removed.';
							else status = 'Could not save the bookmark. Try again.';
						};
					}}
				>
					<button class="btn" class:primary={e.bookmarked} aria-pressed={e.bookmarked} disabled={pending}>
						<Icon name={e.bookmarked ? 'bookmark-fill' : 'bookmark'} size="md" />
						{e.bookmarked ? 'Bookmarked' : 'Bookmark'}
					</button>
				</form>
				{#if canWrite}
					<div class="mode" role="group" aria-label="Page mode">
						<button type="button" aria-pressed={!writing} onclick={() => stopWriting()}>Read</button>
						<button type="button" aria-pressed={writing} onclick={startWriting}><Icon name="pencil" size="sm" /> Edit</button>
					</div>
					<Fold label="Manage" icon="sliders-horizontal" class="manage">
					<span class="picture-tools">
						<button type="button" class="details-link linkish" disabled={picturePending} onclick={() => pictureInput?.click()}>
							<Icon name="image" size="sm" />
							{e.ref.picture ? 'Change picture' : 'Add picture'}
						</button>
						<input bind:this={pictureInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange={pickPicture} aria-label="Picture for {e.ref.name}" />
						{#if e.ref.picture}
							<a class="details-link" href="/c/{data.campaign.slug}/e/{entryKey(e.ref)}/edit#entry-image">Picture settings</a>
							<form
								method="POST"
								action="?/picture"
								use:enhance={() => {
									picturePending = true;
									return async ({ result, update }) => {
										await update({ reset: false });
										picturePending = false;
										pictureStatus = result.type === 'success' ? 'Picture removed.' : 'Could not remove the picture. Try again.';
									};
								}}
							>
								<button class="details-link linkish" name="clear" value="1" disabled={picturePending}>Remove picture</button>
							</form>
						{/if}
					</span>
					<a class="details-link" href="/c/{data.campaign.slug}/e/{entryKey(e.ref)}/edit">Name, summary and settings</a>
					{#if data.can.history}<a class="details-link" href="/c/{data.campaign.slug}/e/{entryKey(e.ref)}/history">History</a>{/if}
					</Fold>
				{/if}
				<span class="edited">Edited {e.updatedLabel}{e.editor ? ` by ${e.editor}` : ''}</span>
			</div>
			{#if data.publishing}
				{@const pub = data.publishing}
				<Fold label={pub.live ? 'On the public site' : pub.on ? 'Published, not showing' : 'Members only'} icon={pub.on ? 'globe' : 'lock'} open={!!fm?.publishError}>
				<form method="POST" action="?/publish" class="publish" class:live={pub.live} use:enhance>
					<Icon name={pub.on ? 'globe' : 'lock'} size="sm" />
					<span>
						{#if pub.live}<strong>On the public site.</strong> Anyone can read it without signing in. <a href={pub.url}>See what they see</a>
						{:else if pub.on}<strong>Published, but not showing.</strong> {pub.problem ?? 'The public site is switched off.'}
						{:else}<strong>Members only.</strong> {pub.problem ?? 'Publishing shows its text, summary, pictures and shared fields to anyone, signed in or not. GM notes and secrets stay private.'}{/if}
					</span>
					{#if pub.can && (pub.on || !pub.problem)}
						<input type="hidden" name="on" value={pub.on ? 'false' : 'true'} />
						<button class="btn small">{pub.on ? 'Take off the public site' : 'Publish to public site'}</button>
					{/if}
				</form>
				{#if fm?.publishError}<p class="form-error" role="alert">{fm.publishError}</p>{/if}
				</Fold>
			{/if}
			{#if notice && !status}<p class="status" role="status">{notice}</p>{/if}
			{#if pictureStatus}<p class="status" role="status">{pictureStatus}</p>{/if}
			<p class="status" role="status">{status || (form?.bookmarked !== undefined && !status ? (form.bookmarked ? 'Bookmarked.' : 'Bookmark removed.') : '')}</p>
		</div>
	</header>

	{#if showFigure && fig && e.ref.picture}
		{#if beside}
			<section class="ledger-entry-infobox infobox side-{fig.layout} size-{fig.size}" class:alone={!glance} aria-label="{e.ref.name} at a glance">
				<div class="infobox-figure"><EntryFigure slug={data.campaign.slug} file={e.ref.picture} figure={fig} name={e.ref.name} eager /></div>
				{#if glance}
					<div class="infobox-info">
						{#if e.summary}<p class="summary">{e.summary}</p>{/if}
						{#if e.facts.length || e.eventDates.length}
							<Fold label="Details" count={e.facts.length + e.eventDates.length} icon="info">
							<dl class="facts in-box">
								{#each e.facts as f}
									<div>
										<dt>{f.label}</dt>
										<dd>{#if f.ref}<EntryLink ref={f.ref} thumb />{:else}{f.value}{/if}</dd>
									</div>
								{/each}
								{#each e.eventDates as d}
									<div>
										<dt><EntryLink ref={d.calendar} /></dt>
										<dd>{d.date} · {d.weekday}</dd>
									</div>
								{/each}
							</dl>
							</Fold>
						{/if}
						{#if data.properties.pinned.length}
							<Fold label="At a glance" count={data.properties.pinned.length} icon="pin">
								<PinnedProperties pinned={data.properties.pinned} editable={data.properties.canEditValues} gm={e.isGm} />
							</Fold>
						{/if}
					</div>
				{/if}
			</section>
		{:else}
			<div class="wide-figure layout-{fig.layout} size-{fig.size}">
				<EntryFigure slug={data.campaign.slug} file={e.ref.picture} figure={fig} name={e.ref.name} eager />
			</div>
		{/if}
	{/if}

	<div class="cols" class:writing class:has-side={hasSide}>
		<div class="main">
			{#if !beside && (e.facts.length || e.eventDates.length)}
				<Fold label="Details" count={e.facts.length + e.eventDates.length} icon="info">
				<dl class="facts">
					{#each e.facts as f}
						<div>
							<dt>{f.label}</dt>
							<dd>{#if f.ref}<EntryLink ref={f.ref} thumb />{:else}{f.value}{/if}</dd>
						</div>
					{/each}
					{#each e.eventDates as d}
						<div>
							<dt><EntryLink ref={d.calendar} /></dt>
							<dd>{d.date} · {d.weekday}</dd>
						</div>
					{/each}
				</dl>
				</Fold>
			{/if}

			{#if e.leftOpen && !editing}
				<LeftOpenLine lo={e.leftOpen} />
			{/if}

			{#if lf}
				{#if editing}
					<form
						class="lo-form"
						method="POST"
						action="?/leftOpen"
						use:enhance={() => {
							loPending = true;
							return async ({ result, update }) => {
								await update({ reset: false });
								loPending = false;
								if (result.type === 'success') {
									editing = false;
									loStatus = result.data?.leftOpenSaved === 'cleared' ? 'Left open line removed.' : 'Left open line saved.';
								} else loStatus = '';
							};
						}}
					>
						<p class="kicker"><Icon name="flag" size="sm" /> What did the party leave open?</p>
						<label for="lo-clue">Open question or clue</label>
						<input id="lo-clue" name="clue" value={lf.clue} maxlength="200" placeholder="Who paid the stranger who tailed Pell?" autocomplete="off" />
						<div class="lo-picks">
							<div>
								<label for="lo-known">Who knows</label>
								<select id="lo-known" name="knownBy" value={lf.knownById}>
									<option value="">Nobody yet</option>
									{#each lf.characters as c (c.id)}<option value={c.id}>{c.name}{c.gmOnly ? ' (GM only)' : ''}</option>{/each}
								</select>
							</div>
							<div>
								<label for="lo-where">Follow up at</label>
								<select id="lo-where" name="followUpAt" value={lf.followUpAtId}>
									<option value="">Not sure yet</option>
									{#each lf.locations as l (l.id)}<option value={l.id}>{l.name}{l.gmOnly ? ' (GM only)' : ''}</option>{/each}
								</select>
							</div>
						</div>
						<label class="check"><input type="checkbox" name="shared" checked={lf.shared} /> Show this line to players</label>
						{#if form?.leftOpenError}<p class="error" role="alert">{form.leftOpenError}</p>{/if}
						<div class="lo-actions">
							<button class="btn primary" disabled={loPending}>Save</button>
							<button class="btn ghost" type="button" onclick={() => (editing = false)}>Cancel</button>
							{#if lf.clue}<button class="btn ghost" name="clear" value="1" disabled={loPending}>Remove</button>{/if}
						</div>
					</form>
				{:else}
					<p class="lo-tools">
						<button class="btn ghost" onclick={() => ((editing = true), (loStatus = ''))}>
							<Icon name="flag" size="sm" />
							{lf.clue ? 'Edit what’s left open' : 'Note what the party left open'}
						</button>
						<span class="status" role="status">{loStatus}</span>
					</p>
				{/if}
			{/if}

			{#if writing && data.editing}
				<form
					class="text-editor"
					method="POST"
					action="?/text"
					bind:this={textForm}
					use:enhance={() => {
						textPending = true;
						textStatus = '';
						const sent = draft;
						return async ({ result, update }) => {
							await update({ reset: false, invalidateAll: true });
							textPending = false;
							if (result.type === 'success') {
								saved = sent;
								textError = '';
								textStatus = `Saved at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
								if (afterSave === 'read' && draft === saved) stopWriting(true);
							} else if (result.type === 'failure') textError = String(result.data?.textError ?? 'Could not save the text. Try again.');
							else textError = 'Could not save the text. Try again.';
						};
					}}
				>
					<MarkdownEditor id="entry-md" name="body" bind:value={draft} entries={tools?.entries ?? []} slug={data.campaign.slug} uploadAction="?/upload" label="Text of {e.ref.name}" subject={e.ref.name} onsave={() => save('stay')} />
					{#if textError}<p class="form-error" role="alert">{textError}</p>{/if}
					{#if leaving}
						<div class="leave panel" role="alertdialog" aria-labelledby="leave-q">
							<p id="leave-q">You have unsaved changes to the text.</p>
							<button type="button" class="btn primary small" disabled={textPending} onclick={() => save('read')}>Save and read</button>
							<button type="button" class="btn small" onclick={() => stopWriting(true)}>Discard changes</button>
							<button type="button" class="btn ghost small" onclick={() => (leaving = null)}>Keep editing</button>
						</div>
					{/if}
					<div class="text-actions phone-savebar">
						<button class="btn primary" disabled={textPending || !dirty} onclick={() => (afterSave = 'stay')}>Save</button>
						<button type="button" class="btn" disabled={textPending} onclick={() => (dirty ? save('read') : stopWriting(true))}>{dirty ? 'Save and read' : 'Done'}</button>
						<span class="status" role="status">{textPending ? 'Saving…' : dirty ? 'Unsaved changes' : textStatus}</span>
					</div>
				</form>
			{:else}
				<div class="lore body">
					<RichText body={e.body} />
					{#if canWrite && !e.body.length}
						<p class="empty-text">No text yet. <button type="button" class="linkish" onclick={startWriting}>Start writing</button></p>
					{/if}
				</div>
			{/if}

			{#if data.calendar}
				<CalendarView cal={data.calendar} calendarId={e.ref.id} gm={e.isGm} editing={tools} form={fm} />
			{/if}

			{#if hasProperties || hasMentions}
				<div class="below">
					<div class="below-row" class:pair={hasProperties && hasMentions}>
					{#if hasProperties}
						<Fold label="Properties" count={data.properties.count} icon="list" class="folded-props" open={!!fm?.propError}>
							<PropertiesPanel props={data.properties} entries={tools?.entries ?? []} kits={data.editing?.kits ?? []} formError={(fm?.propError as string) ?? null} />
						</Fold>
					{/if}
					{#if hasMentions}
						<Fold label="Mentioned in" count={e.backlinks.length} icon="link" class="mentions">
						<section aria-labelledby="back-h">
							<SectionHeading id="back-h" title="Mentioned in" count={e.backlinks.length} />
							{#if e.backlinks.length}
								<ul class="mini">
									{#each e.backlinks as b (b.id)}<li><EntryLink ref={b} thumb /></li>{/each}
								</ul>
							{:else}
								<p class="empty">No other entry mentions this yet.</p>
							{/if}
						</section>
						</Fold>
					{/if}
					</div>
				</div>
			{/if}

			{#if e.gmNote}
				<aside class="gm-note" aria-label="GM note">
					<p class="kicker"><Icon name="eye-off" size="sm" /> GM note · players never see this</p>
					<p>{e.gmNote}</p>
				</aside>
			{/if}
		</div>

		{#if hasSide}
			<div class="side">
				{#if data.properties.pinned.length && !beside}
					<Fold label="At a glance" count={data.properties.pinned.length} icon="pin">
						<PinnedProperties pinned={data.properties.pinned} editable={data.properties.canEditValues} gm={e.isGm} />
					</Fold>
				{/if}
				{#if remindersShown}
					<Fold label="On the calendar" count={data.reminders.length} icon="calendar-days">
					<section aria-labelledby="rem-h">
						<SectionHeading id="rem-h" level={3} title="On the calendar" count={data.reminders.length} />
						{#if data.reminders.length}
							<ul class="mini rems">
								{#each data.reminders as r (r.id)}
									<li style:--c={r.color ?? 'var(--accent)'}>
										<span class="rem-t"><span class="dot" aria-hidden="true"></span>{r.title}{#if r.gmOnly}<span class="chip gm">GM only</span>{/if}</span>
										<span class="when">{r.next ? `${r.next.date} · ${r.next.relative}` : r.start}{r.recurrence !== 'none' ? ` · every ${r.recurrence.replace('ly', '').replace('dai', 'day')}` : ''}</span>
										<span class="when"><EntryLink ref={r.calendar} /></span>
									</li>
								{/each}
							</ul>
						{/if}
						{#if e.isGm && data.editing?.calendars.length && e.ref.kind !== 'calendar'}
							<button class="btn small" onclick={() => (addingReminder = true)}><Icon name="plus" size="sm" /> Add a reminder</button>
						{/if}
					</section>
					</Fold>
				{/if}
				{#if data.onTimelines.length}
					<Fold label="On timelines" count={data.onTimelines.length} icon="history">
					<section aria-labelledby="tlm-h">
						<SectionHeading id="tlm-h" level={3} title="On timelines" count={data.onTimelines.length} />
						<ul class="mini trail">
							{#each data.onTimelines as t (t.id)}
								<li><span class="when">{t.year}</span><span>{t.name} · <EntryLink ref={t.timeline} /></span></li>
							{/each}
						</ul>
					</section>
					</Fold>
				{/if}
				{#if data.relations.length}
					<Fold label="Relations" count={data.relations.length} icon="network">
					<section aria-labelledby="rel-h">
						<SectionHeading id="rel-h" level={3} title="Relations" count={data.relations.length} />
						<ul class="mini rels">
							{#each data.relations as r (r.id)}
								{@const out = r.from.id === e.ref.id}
								<li class="tone-{r.tone}">
									{#if out || r.reverseLabel}
										<span class="rel-text">{out ? r.label : r.reverseLabel}</span>
										<EntryLink ref={out ? r.to : r.from} thumb />
									{:else}
										<EntryLink ref={r.from} thumb />
										<span class="rel-text">{r.label} {e.ref.name}</span>
									{/if}
									{#if !r.playersSee}<span class="chip gm" title="Players don’t see this relation">GM only</span>{/if}
									{#if r.details.length || r.description}
										<span class="rel-more">{r.details.map((d) => `${d.label}: ${d.value}`).join(' · ')}{r.details.length && r.description ? ' · ' : ''}{r.description}</span>
									{/if}
								</li>
							{/each}
						</ul>
						<a class="web-link" href="/c/{data.campaign.slug}/relations/web?focus={e.ref.id}"><Icon name="network" size="sm" /> See in the relations web</a>
					</section>
					</Fold>
				{/if}
				{#if e.people.length}
					<Fold label={e.ref.kind === 'faction' ? 'Members' : 'People here'} count={e.people.length} icon="users">
					<section aria-labelledby="people-h">
						<SectionHeading id="people-h" level={3} title={e.ref.kind === 'faction' ? 'Members' : 'People here'} count={e.people.length} />
						<ul class="mini">
							{#each e.people as p (p.id)}<li><EntryLink ref={p} thumb thumbSize="md" /></li>{/each}
						</ul>
					</section>
					</Fold>
				{/if}
				{#if e.sessionTrail.length}
					<Fold label="Session trail" count={e.sessionTrail.length} icon="book-open">
					<section aria-labelledby="trail-h">
						<SectionHeading id="trail-h" level={3} title="Session trail" count={e.sessionTrail.length} />
						<ol class="mini trail">
							{#each e.sessionTrail as t (t.ref.id)}
								<li>
									<span class="when">{t.number !== null ? `#${t.number}` : ''}{t.playedOn ? ` · ${formatDate(t.playedOn)}` : ''}</span>
									<EntryLink ref={t.ref} />
								</li>
							{/each}
						</ol>
					</section>
					</Fold>
				{/if}
			</div>
		{/if}
	</div>
	{#if data.timeline}
		<TimelineView tl={data.timeline} editing={tools} error={(fm?.tlError as string) ?? null} />
	{/if}
</article>

{#if canWrite && !writing}
	<button type="button" class="phone-edit" onclick={startWriting}><Icon name="pencil" size="md" /> Edit</button>
{/if}

{#if addingReminder && data.editing}
	<Modal open={addingReminder} title="Add a reminder about {e.ref.name}" onClose={() => (addingReminder = false)}>
		<ReminderForm calendars={data.editing.calendars} entries={tools?.entries ?? []} entryId={e.ref.id} error={(fm?.reminderError as string) ?? null} onDone={() => (addingReminder = false)} />
	</Modal>
{/if}

<style>
	.rems li {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}
	.rem-t {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 700;
	}
	.dot {
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		background: var(--c);
		flex: none;
	}
	.rems .when {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.rels li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
		padding-left: 0.6rem;
		border-left: 2px solid var(--tone-neutral);
	}
	.rels li.tone-ally {
		border-left: 3.5px solid var(--tone-ally);
	}
	.rels li.tone-rival {
		border-left: 2.5px dashed var(--tone-rival);
	}
	.rel-text {
		font-family: var(--font-lore);
		font-style: italic;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	.web-link {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		margin-top: 0.5rem;
		font-size: 0.9rem;
		font-weight: 700;
	}
	.crumbs {
		display: flex;
		gap: 0.5rem;
		font-size: 0.875rem;
		color: var(--ink-3);
		margin-bottom: 1rem;
	}
	.entry {
		max-width: 72rem;
	}
	.head {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 1.5rem;
		align-items: end;
		padding-bottom: 1.25rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.head :global(.hero) {
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.head :global(.hero-emblem) {
		width: 6rem;
		height: 6rem;
	}
	.head :global(.hero-portrait) {
		width: clamp(9rem, 22vw, 15rem);
		aspect-ratio: 1;
	}
	.big:not(.portrait) .head {
		grid-template-columns: minmax(0, 1fr);
	}
	.head :global(.hero-scene) {
		width: 100%;
		aspect-ratio: 16 / 6;
	}
	.head-text {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
	}
	.kicker {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	h1 {
		font-size: calc(clamp(2rem, 4vw, 3rem) * var(--heading-scale, 1));
	}
	.summary {
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.15rem;
		color: var(--ink-2);
		max-width: var(--measure);
	}
	.tools {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.35rem;
	}
	.publish {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		max-width: 46rem;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--rule-strong);
		background: var(--surface-2);
		font-size: 0.875rem;
	}
	.publish span {
		flex: 1 1 18rem;
	}
	.publish.live {
		border-left-color: var(--tone-ally);
	}
	.edited {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.mode {
		display: inline-flex;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		overflow: hidden;
	}
	.mode button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 2.5rem;
		padding: 0.35rem 0.9rem;
		border: 0;
		background: var(--surface);
		color: var(--ink);
		font: 600 0.9375rem var(--font-ui);
		cursor: pointer;
	}
	.mode button + button {
		border-left: var(--border-w, 1px) solid var(--rule-strong);
	}
	.mode button[aria-pressed='true'] {
		background: var(--accent-fill);
		color: var(--on-accent, #fff);
	}
	.mode button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -3px;
	}
	.details-link {
		font-size: 0.875rem;
	}
	.picture-tools {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	.picture-tools form {
		display: contents;
	}
	.picture-tools .linkish {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.875rem;
	}
	.picture-tools .linkish:disabled {
		opacity: 0.6;
		cursor: progress;
	}
	.text-editor {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}
	.text-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.leave {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.7rem 0.9rem;
	}
	.leave p {
		flex-basis: 100%;
		font-weight: 600;
	}
	.empty-text {
		color: var(--ink-3);
		font-style: italic;
	}
	.linkish {
		border: 0;
		background: none;
		padding: 0;
		color: var(--link, var(--accent));
		font: inherit;
		font-style: normal;
		text-decoration: underline;
		cursor: pointer;
	}
	.status {
		font-size: 0.875rem;
		color: var(--ink-2);
		min-height: 1.3em;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2.5rem;
		margin-top: 1.5rem;
	}
	.cols.has-side:not(.writing) {
		grid-template-columns: minmax(0, 1fr) 18rem;
	}
	/* no side column: an infobox on the right moves to the page's edge, and the text beside it keeps a readable line */
	.cols:not(.has-side) .lore:has(> :global(.rich-text > .rt-infobox.side-right)):not(:has(> :global(.rich-text > .rt-infobox.side-left))) {
		max-width: none;
	}
	.cols:not(.has-side) .lore:has(> :global(.rich-text > .rt-infobox.side-right)):not(:has(> :global(.rich-text > .rt-infobox.side-left))) > :global(.rich-text > :not(.rt-infobox)) {
		max-width: var(--measure);
	}
	/* Properties and "Mentioned in", side by side where both fit */
	.below {
		container: entry-below / inline-size;
	}
	.below-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.5rem 2.5rem;
		align-items: start;
	}
	@container entry-below (min-width: 40rem) {
		.below-row {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.below-row:not(.pair) > :global(.folded-props > .fold-body > .props) {
			grid-column: 1 / -1;
		}
		/* the two headings' rules line up, with or without a button */
		.below-row.pair :global(.section-heading) {
			min-height: 2.875rem;
		}
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		min-width: 0;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 0.25rem 1.5rem;
		margin: 0;
		padding: 0.9rem 1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
		max-width: var(--measure);
	}
	.facts div {
		padding: 0.3rem 0;
	}
	dt {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ink-3);
	}
	dd {
		margin: 0.15rem 0 0;
		font-weight: 700;
	}
	.gm-note {
		max-width: var(--measure);
		padding: 0.9rem 1rem;
		border-left: 4px solid var(--hidden);
		background: color-mix(in srgb, var(--hidden) 8%, var(--surface));
		border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
	}
	.gm-note .kicker {
		color: var(--hidden);
		margin-bottom: 0.3rem;
	}
	.side {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}
	.mini {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.mini li {
		padding: 0.35rem 0;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.trail li {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}
	.trail .when {
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--ink-3);
	}
	.lo-tools {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	.lo-form {
		max-width: var(--measure);
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.9rem 1rem;
		background: var(--surface);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.lo-form .kicker {
		color: var(--ink-2);
	}
	.lo-form label {
		font-weight: 700;
	}
	.lo-form input:not([type='checkbox']),
	.lo-form select {
		width: 100%;
		padding: 0.5rem 0.6rem;
		border: var(--border-w, 1px) solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--field);
		color: var(--ink);
		font: inherit;
	}
	.lo-picks {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: 0.6rem 1rem;
	}
	.lo-picks div {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}
	.lo-form .check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 400;
	}
	.lo-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.3rem;
	}
	.error {
		color: var(--hidden);
		font-weight: 700;
	}
	@media (max-width: 900px) {
		.cols.has-side:not(.writing) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 600px) {
		.head {
			grid-template-columns: minmax(0, 1fr);
		}
		.head :global(.hero-portrait) {
			width: 9rem;
		}
	}
	/* ----- the featured picture ----- */
	.infobox {
		--fig-w: 19rem;
		display: grid;
		grid-template-columns: var(--fig-w) minmax(0, 1fr);
		gap: 1.25rem 2rem;
		align-items: start;
		margin-top: 1.5rem;
		padding-bottom: 1.5rem;
		border-bottom: var(--border-w, 1px) solid var(--rule);
	}
	.infobox.size-small {
		--fig-w: 14rem;
	}
	.infobox.size-large {
		--fig-w: 25rem;
	}
	.infobox.side-right {
		grid-template-columns: minmax(0, 1fr) var(--fig-w);
	}
	.infobox.side-right .infobox-figure {
		order: 2;
	}
	.infobox.alone {
		grid-template-columns: var(--fig-w);
	}
	.infobox.alone.side-right {
		justify-content: end;
	}
	.infobox-info {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
		padding: 1rem 1.1rem;
		background: color-mix(in srgb, var(--surface) var(--card-opacity, 100%), transparent);
		border: var(--border-w, 1px) solid var(--rule);
		border-radius: var(--radius);
	}
	.infobox-info .summary {
		max-width: none;
	}
	.facts.in-box {
		max-width: none;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 0;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
	}
	.wide-figure {
		margin: 1.5rem auto 0;
	}
	.wide-figure.layout-center {
		width: min(100%, 32rem);
	}
	.wide-figure.layout-center.size-small {
		width: min(100%, 22rem);
	}
	.wide-figure.layout-center.size-large {
		width: min(100%, 45rem);
	}
	.wide-figure.layout-full {
		width: 100%;
	}
	@media (max-width: 1100px) {
		.infobox.size-large {
			--fig-w: 20rem;
		}
	}
	@media (max-width: 900px) {
		.infobox {
			--fig-w: 15rem;
		}
		.infobox.size-small {
			--fig-w: 12rem;
		}
	}
	/* phones: the picture above, then the summary and details */
	@media (max-width: 640px) {
		.infobox,
		.infobox.side-right,
		.infobox.alone {
			grid-template-columns: minmax(0, 1fr);
		}
		.infobox.side-right .infobox-figure {
			order: 0;
		}
		.infobox-figure {
			width: min(100%, 22rem);
			justify-self: center;
		}
	}
	.rel-more {
		font-size: 0.8125rem;
		color: var(--ink-3);
	}
	.phone-edit {
		display: none;
	}
	@media (max-width: 860px), (max-width: 960px) and (max-height: 500px) {
		.crumbs {
			flex-wrap: wrap;
			align-items: center;
			gap: 0 0.5rem;
			margin: -0.6rem 0 0.35rem;
		}
		/* Dashboard is a tab */
		.crumbs > :first-child,
		.crumbs > :first-child + span {
			display: none;
		}
		.crumbs a {
			padding: 0.65rem 0;
		}
		/* the text starts on the first screen: a small picture beside the name, actions in one row */
		.head,
		.big:not(.portrait) .head {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.9rem;
			padding-bottom: 0;
			border-bottom: 0;
		}
		.portrait .head,
		.entry:not(.big) .head:has(> :global(.hero)) {
			grid-template-columns: auto minmax(0, 1fr);
			align-items: start;
		}
		.head :global(.hero-portrait),
		.head :global(.hero-emblem) {
			width: 4.5rem;
			height: 4.5rem;
			border-radius: 10px;
		}
		.head :global(.hero-scene) {
			aspect-ratio: 16 / 5;
			border-radius: 10px;
		}
		.head-text {
			display: contents;
		}
		.head-text > .kicker {
			display: none;
		}
		.head:not(:has(> :global(.hero))) h1 {
			grid-column: 1 / -1;
		}
		.head-text > :global(*) {
			grid-column: 1 / -1;
		}
		.head:has(> :global(.hero-portrait), > :global(.hero-emblem)) h1 {
			grid-column: 2;
			align-self: center;
		}
		h1 {
			font-size: calc(1.75rem * var(--heading-scale, 1));
			overflow-wrap: anywhere;
		}
		.summary {
			font-family: var(--font-lore);
			font-style: normal;
			font-size: 1.0625rem;
			line-height: 1.45;
		}
		.tools {
			gap: 0.25rem 0.75rem;
			margin: 0;
		}
		.tools :global(.manage) {
			border-top: 0;
		}
		.tools :global(.manage.open) {
			flex: 1 0 100%;
		}
		.edited {
			flex-basis: 100%;
		}
		.tools :global(.manage .details-link) {
			display: flex;
			align-items: center;
			min-height: 2.75rem;
			font-size: 1rem;
		}
		.tools :global(.manage .fold-body) {
			gap: 0;
		}
		.picture-tools {
			gap: 0 1.25rem;
		}
		.mode {
			display: none;
		}
		.publish {
			padding: 0;
			border: 0;
			background: none;
		}
		.publish > :global(svg) {
			display: none;
		}
		.head-text > .status {
			min-height: 0;
			margin: 0;
		}
		.head-text > .status:empty {
			display: none;
		}
		.infobox {
			margin-top: 1rem;
			padding-bottom: 0;
			border-bottom: 0;
		}
		.infobox-info {
			gap: 0;
			padding: 0;
			background: none;
			border: 0;
		}
		.infobox-info .summary {
			margin-bottom: 0.9rem;
		}
		.facts {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
			max-width: none;
			padding: 0;
			background: none;
			border: 0;
		}
		.facts div {
			display: grid;
			grid-template-columns: minmax(6.5rem, 30%) minmax(0, 1fr);
			align-items: center;
			gap: 0.75rem;
			min-height: 2.5rem;
		}
		dt {
			letter-spacing: 0;
			text-transform: none;
			font-size: 0.8125rem;
			font-weight: 400;
		}
		.cols,
		.cols.has-side:not(.writing) {
			grid-template-columns: minmax(0, 1fr);
			gap: 1rem;
			margin-top: 0;
		}
		/* room for the Edit button under the last row */
		.cols:not(.writing) {
			padding-bottom: 3.5rem;
		}
		.main {
			gap: 1rem;
		}
		/* one unbroken list of rows under the text */
		.below {
			margin-bottom: -1rem;
		}
		.below-row {
			display: block;
		}
		.side {
			gap: 0;
		}
		.mini li {
			padding-block: 0.6rem;
		}
		.phone-edit {
			position: fixed;
			right: 1rem;
			bottom: calc(var(--bottom) + 1rem);
			z-index: 25;
			display: inline-flex;
			align-items: center;
			gap: 0.45rem;
			min-height: 3.25rem;
			padding: 0 1.2rem;
			border: 0;
			border-radius: 14px;
			background: var(--button-bg, var(--accent-fill));
			color: var(--on-button, var(--on-accent));
			box-shadow: 0 0 0 3px var(--paper);
			font: 700 1rem/1 var(--font-ui);
			cursor: pointer;
		}
		/* while writing, the page is the text: its name, the editor and the bar with Save */
		.crumbs:has(+ .is-writing),
		.is-writing .head > :global(.hero),
		.is-writing .head-text > :global(:not(h1)),
		.is-writing .infobox,
		.is-writing .wide-figure,
		.is-writing .side,
		.is-writing .main > :global(:not(.text-editor)) {
			display: none;
		}
		.is-writing .head h1 {
			grid-column: 1 / -1;
			font-size: 1.25rem;
		}
		.text-editor :global(.md-editor) {
			margin-inline: calc(-1 * var(--main-pad-x));
			border-width: 1px 0;
			border-radius: 0;
		}
		.text-actions .status {
			order: -1;
			flex: 1;
			min-width: 0;
		}
		.text-actions .primary {
			order: 1;
		}
		.leave {
			position: fixed;
			inset: auto 0.75rem calc(var(--kb) + 4.75rem + env(safe-area-inset-bottom));
			z-index: 32;
			border-color: var(--rule-strong);
		}
	}
</style>
