import { blankTemplate, epochFor, gregorianTemplate, partsFor, toCampaignDay, validateCalendar, validateDate } from '#lib/calendar';
import { KINDS } from '#lib/nav';
import { docFromShorthand, refIds, toShorthand } from '#lib/richtext';
import type { CalendarDetail, Campaign, Entry, EntryBanner, EntryFigure, EntryKind, LedgerData, User, Visibility } from '#lib/types';
import { compactBanner } from '#lib/entry-banner';
import { compactFigure, normalizeFigure } from '#lib/entry-figure';
import { canView, everyoneSeesEntry, heldBack, inScope, may, placementBlocked, seesHidden, visibleEntries } from './access';
import { canSeeFolder, folderOptions } from './directory';
import { placeNewPage, rememberSlug, type PageScope } from './pages';
import { chooseIdentifier, entryHref, withIdLinks } from './identifiers';
import { newId, pickableEntries } from './relations';
import { kitsFor } from './properties';
import { changed, db, mutate } from './store';
import { recordRevision } from './revisions';
import { defaultTemplateFor, setPageTemplate, templatesOf } from './templates';
import { emit } from './webhooks';
import { audit } from './auth/accounts';

// Entry mutation services. Every create, edit and delete of an entry goes
// through here: the form is validated in one place, the write happens in one
// mutate, and the webhook event is queued only after the write succeeded.

export const NAME_MAX = 120;
export const SUMMARY_MAX = 400;
export const BODY_MAX = 50_000;
export const TAG_MAX = 12;

export function entryPath(campaign: Campaign, e: Pick<Entry, 'id' | 'slug'>) {
	return entryHref(campaign, e);
}

export function entryEvent(campaign: Campaign, e: Entry) {
	return { type: 'entry', id: e.id, identifier: e.slug, name: e.name, kind: e.kind, path: entryPath(campaign, e), visibility: everyoneSeesEntry(e) ? ('members' as const) : ('gm' as const), tags: e.tags ?? [] };
}

const str = (form: FormData, k: string) => String(form.get(k) ?? '').trim();
const int = (form: FormData, k: string) => {
	const v = str(form, k);
	return v === '' ? NaN : Number(v);
};

export function parseTags(raw: string): string[] {
	const seen = new Set<string>();
	return raw
		.split(',')
		.map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 30))
		.filter((t) => t && !seen.has(t.toLocaleLowerCase()) && seen.add(t.toLocaleLowerCase()))
		.slice(0, TAG_MAX);
}

// ---------- calendar configuration form ----------
// Months, weekdays, leap rules, seasons and moons are edited as one line each,
// which keeps the form usable on a phone and readable by screen readers.

export function calendarToForm(c: CalendarDetail, campaignDay: number) {
	const today = partsFor(c, campaignDay);
	const own = c.currentDay ?? null;
	return {
		months: c.months.map((m) => `${m.name}: ${m.days}`).join('\n'),
		weekdays: c.weekdays.join('\n'),
		leapRules: (c.leapRules ?? []).map((r) => `${r.month}, ${r.days}, ${r.every}, ${r.offset}`).join('\n'),
		seasons: (c.seasons ?? []).map((s) => `${s.name}: ${s.month}/${s.day}${s.color ? ` ${s.color}` : ''}`).join('\n'),
		moons: (c.moons ?? []).map((m) => `${m.name}: ${m.cycle}, ${m.offset}${m.color ? `, ${m.color}` : ''}`).join('\n'),
		alignYear: today.year,
		alignMonth: today.month,
		alignDay: today.day,
		alignWeekday: ((c.weekdayAtEpoch + campaignDay) % c.weekdays.length + c.weekdays.length) % c.weekdays.length,
		format: c.format,
		formatStyle: c.formatStyle ?? 'braces',
		era: c.era,
		suffix: c.suffix ?? '',
		yearZero: c.yearZero !== false,
		parentId: c.parentId ?? '',
		firstWeekday: c.firstWeekday ?? 0,
		ownDate: own !== null,
		currentYear: own !== null ? partsFor(c, own).year : today.year,
		currentMonth: own !== null ? partsFor(c, own).month : today.month,
		currentDayOfMonth: own !== null ? partsFor(c, own).day : today.day,
		autoAdvance: !!c.autoAdvance?.enabled
	};
}

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** Read the calendar editor. `campaignDay` is the campaign's today, which the alignment date is pinned to. */
export function calendarFromForm(form: FormData, campaignDay: number, previous: CalendarDetail | undefined, validParent: (id: string) => boolean): { calendar: CalendarDetail } | { error: string } {
	const template = str(form, 'template');
	if (!previous && template && template !== 'custom') {
		const c = template === 'gregorian' ? gregorianTemplate() : blankTemplate();
		if (template === 'gregorian') {
			// align 1 January 2000 + n with the real date of the campaign's today
			const now = new Date();
			const real = { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() };
			Object.assign(c, epochFor(c, real, campaignDay));
			const msPerDay = 86_400_000;
			const weekday = (Math.floor((Date.UTC(real.year, real.month - 1, real.day) - Date.UTC(2000, 0, 1)) / msPerDay) + 5) % 7;
			c.weekdayAtEpoch = (((weekday - campaignDay) % 7) + 7) % 7;
		} else Object.assign(c, epochFor(c, { year: 1, month: 1, day: 1 }, campaignDay));
		return { calendar: c };
	}

	const months: CalendarDetail['months'] = [];
	for (const l of lines(str(form, 'months'))) {
		const m = /^(.*?)\s*[:=]\s*(\d+)$/.exec(l);
		if (!m) return { error: `Write each month as "Name: days" (problem: "${l}").` };
		months.push({ name: m[1].slice(0, 40), days: Number(m[2]) });
	}
	const weekdays = lines(str(form, 'weekdays')).map((w) => w.slice(0, 30));
	const leapRules: NonNullable<CalendarDetail['leapRules']> = [];
	for (const l of lines(str(form, 'leapRules'))) {
		const parts = l.split(/[,\s]+/).filter(Boolean).map(Number);
		if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return { error: `Write each leap rule as "month, days, every, offset" (problem: "${l}").` };
		leapRules.push({ month: parts[0], days: parts[1], every: parts[2], offset: parts[3] });
	}
	const seasons: NonNullable<CalendarDetail['seasons']> = [];
	for (const l of lines(str(form, 'seasons'))) {
		const m = /^(.*?)\s*:\s*(\d+)\s*\/\s*(\d+)(?:\s+(#[0-9a-f]{6}))?$/i.exec(l);
		if (!m) return { error: `Write each season as "Name: month/day" (problem: "${l}").` };
		seasons.push({ name: m[1].slice(0, 40), month: Number(m[2]), day: Number(m[3]), ...(m[4] ? { color: m[4] } : {}) });
	}
	const moons: NonNullable<CalendarDetail['moons']> = [];
	for (const l of lines(str(form, 'moons'))) {
		const m = /^(.*?)\s*:\s*([\d.]+)\s*(?:,\s*(-?[\d.]+))?\s*(?:,\s*(#[0-9a-f]{6}))?$/i.exec(l);
		if (!m) return { error: `Write each moon as "Name: cycle, offset" (problem: "${l}").` };
		moons.push({ name: m[1].slice(0, 40), cycle: Number(m[2]), offset: Number(m[3] ?? 0), ...(m[4] ? { color: m[4] } : {}) });
	}
	const parentId = str(form, 'parentId') || null;
	if (parentId && !validParent(parentId)) return { error: 'That parent calendar would make a loop, or isn’t in this campaign.' };
	const fmtStyle = str(form, 'formatStyle') === 'kanka' ? 'kanka' : 'braces';
	const c: CalendarDetail = {
		months,
		weekdays,
		yearAtEpoch: 0,
		dayOfYearAtEpoch: 0,
		weekdayAtEpoch: 0,
		format: str(form, 'format').slice(0, 80) || (fmtStyle === 'kanka' ? 'd M y' : '{day} {month} {year}'),
		formatStyle: fmtStyle,
		era: str(form, 'era').slice(0, 60),
		suffix: str(form, 'suffix').slice(0, 20),
		yearZero: form.get('yearZero') === 'on',
		parentId,
		leapRules,
		seasons,
		moons,
		firstWeekday: Math.max(0, Math.min(weekdays.length - 1, int(form, 'firstWeekday') || 0)),
		currentDay: null,
		autoAdvance: { enabled: form.get('autoAdvance') === 'on', lastAdvancedOn: previous?.autoAdvance?.lastAdvancedOn ?? null }
	};
	// structural problems first, before dates can be checked against it
	const structural = validateCalendar({ ...c, yearAtEpoch: 1, dayOfYearAtEpoch: 0, weekdayAtEpoch: 0, yearZero: true });
	if (structural.length) return { error: structural[0] };

	const align = { year: int(form, 'alignYear'), month: int(form, 'alignMonth'), day: int(form, 'alignDay') };
	const alignErr = validateDate(c, align);
	if (alignErr) return { error: `Today’s date: ${alignErr}` };
	Object.assign(c, epochFor(c, align, campaignDay));
	const wd = int(form, 'alignWeekday');
	if (!Number.isInteger(wd) || wd < 0 || wd >= weekdays.length) return { error: 'Pick today’s weekday.' };
	c.weekdayAtEpoch = (((wd - campaignDay) % weekdays.length) + weekdays.length) % weekdays.length;

	if (form.get('ownDate') === 'on') {
		const own = { year: int(form, 'currentYear'), month: int(form, 'currentMonth'), day: int(form, 'currentDayOfMonth') };
		const err = validateDate(c, own);
		if (err) return { error: `Present date: ${err}` };
		c.currentDay = toCampaignDay(c, own);
	}
	const all = validateCalendar(c);
	if (all.length) return { error: all[0] };
	return { calendar: c };
}

/** True when making `parentId` the parent of `calendarId` would create a loop. */
export function wouldLoop(data: LedgerData, calendarId: string, parentId: string): boolean {
	let id: string | null | undefined = parentId;
	for (let i = 0; id && i < 100; i++) {
		if (id === calendarId) return true;
		id = data.entries.find((e) => e.id === id)?.calendar?.parentId;
	}
	return !!id;
}

// ---------- the entry form ----------

export interface EntryInput {
	kind: EntryKind;
	name: string;
	summary: string;
	body: Entry['body'];
	visibility: Visibility;
	tags: string[];
	detail: Partial<Pick<Entry, 'character' | 'calendar' | 'event' | 'session' | 'timeline'>>;
	/** new entries only: shared by the whole world, or this campaign only (default by kind) */
	scope?: PageScope | null;
	directoryId?: string | null;
	/** new entries only: a template id, 'none', or unset for the directory's default */
	templateId?: string | null;
	/** the unique identifier (checked, free in the world); unset keeps the current one or suggests one from the name */
	identifier?: string | null;
}

export function readEntryForm(data: LedgerData, viewer: User, campaign: Campaign, form: FormData, existing?: Entry): EntryInput | { error: string } {
	const kind = (existing?.kind ?? str(form, 'kind')) as EntryKind;
	if (!(kind in KINDS)) return { error: 'Pick what kind of entry this is.' };
	const name = str(form, 'name').replace(/\s+/g, ' ');
	const summary = str(form, 'summary').replace(/\s+/g, ' ');
	const bodyText = String(form.get('body') ?? '');
	if (!name) return { error: 'Give the entry a name.' };
	if (name.length > NAME_MAX) return { error: `Keep the name under ${NAME_MAX} characters.` };
	if (summary.length > SUMMARY_MAX) return { error: `Keep the summary under ${SUMMARY_MAX} characters.` };
	if (bodyText.length > BODY_MAX) return { error: 'The text is too long.' };
	const visible = linkable(data, viewer, campaign, existing);
	const body = docFromShorthand(withIdLinks(data, viewer, campaign, bodyText), visible);
	// only someone who reads GM-only content can make something GM only (they would lose sight of it otherwise)
	const hides = existing ? seesHidden(viewer, campaign, existing) : may(viewer, campaign, 'view_hidden', str(form, 'directoryId') || null);
	const visibility: Visibility = str(form, 'visibility') === 'gm' ? 'gm' : 'members';
	if (visibility === 'gm' && !hides) return { error: 'You need View GM-only Content to make an entry GM only.' };
	const tags = parseTags(str(form, 'tags'));
	const today = campaign.currentDay ?? 0;
	const detail: EntryInput['detail'] = {};

	switch (kind) {
		case 'character': {
			const role = (['pc', 'ally', 'npc'] as const).find((r) => r === str(form, 'role')) ?? 'npc';
			const playerId = str(form, 'playerId');
			if (playerId && !campaign.members.some((m) => m.userId === playerId)) return { error: 'That player isn’t in this campaign.' };
			const affiliationId = str(form, 'affiliationId');
			if (affiliationId && !visible(affiliationId)) return { error: 'That faction isn’t available.' };
			detail.character = { role, title: str(form, 'title').slice(0, 60) || undefined, playerId: playerId || undefined, affiliationId: affiliationId || undefined };
			break;
		}
		case 'session': {
			const number = int(form, 'number');
			const playedOn = str(form, 'playedOn');
			if (!Number.isInteger(number) || number < 0) return { error: 'Give the session a number.' };
			if (!/^\d{4}-\d{2}-\d{2}$/.test(playedOn)) return { error: 'Give the date the session was played.' };
			detail.session = { ...(existing?.session ?? {}), number, playedOn };
			break;
		}
		case 'event': {
			const calendarId = str(form, 'calendarId');
			const cal = data.entries.find((e) => e.id === calendarId && e.calendar && visible(e.id));
			if (!cal) return { error: 'Pick the calendar this event is dated in.' };
			const date = { year: int(form, 'year'), month: int(form, 'month'), day: int(form, 'day') };
			const err = validateDate(cal.calendar!, date);
			if (err) return { error: err };
			const extra = form.getAll('alsoIn').map(String).filter((id) => id !== cal.id && data.entries.some((e) => e.id === id && e.calendar && visible(e.id)));
			detail.event = { day: toCampaignDay(cal.calendar!, date), calendarIds: [cal.id, ...extra] };
			break;
		}
		case 'calendar': {
			const self = existing?.id ?? '__new__';
			const r = calendarFromForm(form, today, existing?.calendar, (pid) => pid !== self && visible(pid) && !!data.entries.find((e) => e.id === pid)?.calendar && !wouldLoop(data, self, pid));
			if ('error' in r) return r;
			detail.calendar = r.calendar;
			break;
		}
		case 'timeline': {
			const relatedIds = form.getAll('relatedIds').map(String).filter(visible).slice(0, 50);
			detail.timeline = { type: str(form, 'timelineType').slice(0, 60), relatedIds };
			break;
		}
	}
	const scopeRaw = str(form, 'scope');
	const scope: PageScope | null = scopeRaw === 'world' || scopeRaw === 'campaign' ? scopeRaw : null;
	const tpl = str(form, 'templateId');
	if (tpl && tpl !== 'none' && !templatesOf(data, campaign.worldId, { kind }).some((t) => t.id === tpl)) return { error: 'That template is not available for this kind of page.' };
	// The directory selector: '' files the entry at the World root. Left out of
	// the form, a new entry goes to the default directory for its kind and an
	// existing one stays where it is.
	let directoryId: string | null | undefined = undefined;
	if (form.has('directoryId')) {
		directoryId = str(form, 'directoryId') || null;
		if (directoryId && directoryId !== existing?.directoryId) {
			const dir = data.directories.find((d) => d.id === directoryId && d.worldId === campaign.worldId);
			if (!dir || !canSeeFolder(campaign, viewer, dir)) return { error: 'That directory is not available.' };
			if (existing && !may(viewer, campaign, 'create_entries', dir.id)) return { error: 'You can’t move entries to that directory.' };
			if (dir.archivedAt) return { error: `“${dir.name}” is archived. Restore it in Directory Manager first, or pick another directory.` };
		}
	}
	if (existing && directoryId === null && existing.directoryId) {
		const blocked = placementBlocked(viewer, campaign, null);
		if (blocked) return { error: blocked };
	}
	// The unique identifier: blank on a new entry means "suggest one from the name"; an existing entry keeps its own.
	let identifier: string | null = null;
	const identRaw = str(form, 'identifier');
	if (identRaw && identRaw !== existing?.slug) {
		const r = chooseIdentifier(data, existing?.worldId ?? campaign.worldId, identRaw, name, existing?.id);
		if (typeof r !== 'string') return r;
		identifier = r;
	}
	return { kind, name, summary, body, visibility, tags, detail, scope, directoryId, templateId: tpl || null, identifier };
}

/**
 * Which references the author's text may keep: entries they can see, and
 * those the entry already had (so an edit by someone who can't see one
 * doesn't cut it).
 */
function linkable(data: LedgerData, viewer: User, campaign: Campaign, existing?: Entry): (id: string) => boolean {
	const had = new Set(existing ? refIds(existing.body, true) : []);
	return (id) => {
		if (had.has(id)) return true;
		const t = data.entries.find((e) => e.id === id);
		return !!t && canView(viewer, campaign, t);
	};
}

/** Why this viewer may not create the entry where it would land, or null. Checked before createEntry. */
export function creationBlocked(data: LedgerData, campaign: Campaign, viewer: User, input: EntryInput): string | null {
	const at = placeNewPage(data, campaign, { kind: input.kind, name: input.name, character: input.detail.character }, { directoryId: input.directoryId });
	return placementBlocked(viewer, campaign, at.directoryId);
}

export function createEntry(campaign: Campaign, viewer: User, input: EntryInput, data: LedgerData = db()): Entry {
	const now = new Date().toISOString();
	const entry: Entry = {
		id: newId(campaign.slug.slice(0, 2)),
		...placeNewPage(data, campaign, { kind: input.kind, name: input.name, character: input.detail.character }, { scope: input.scope, directoryId: input.directoryId, identifier: input.identifier }),
		kind: input.kind,
		name: input.name,
		summary: input.summary,
		body: input.body,
		visibility: input.visibility,
		deletedAt: null,
		tags: input.tags,
		...input.detail,
		createdAt: now,
		updatedAt: now,
		updatedBy: viewer.id
	};
	mutate((d) => d.entries.push(entry), { tracked: 'create entry' });
	const templateId = input.templateId === 'none' ? null : (input.templateId ?? defaultTemplateFor(data, entry.worldId, entry.kind, entry.directoryId));
	if (templateId) {
		setPageTemplate(db(), viewer.id, entry.id, templateId);
		// a template that starts its pages GM-only wins over the form's "everyone"; never the other way round
		if (db().templates.find((t) => t.id === templateId)?.visibility === 'gm') mutate((d) => (d.entries.find((e) => e.id === entry.id)!.visibility = 'gm'));
		Object.assign(entry, db().entries.find((e) => e.id === entry.id));
	}
	emit({ campaignId: campaign.id, event: 'entry.created', actorId: viewer.id, subject: entryEvent(campaign, entry) });
	return entry;
}

export function updateEntry(campaign: Campaign, viewer: User, id: string, input: EntryInput): Entry {
	const updated = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign))!;
		const before = { name: e.name, summary: e.summary, body: e.body, updatedAt: e.updatedAt, updatedBy: e.updatedBy };
		Object.assign(e, { name: input.name, summary: input.summary, body: input.body, visibility: input.visibility, tags: input.tags, ...input.detail, updatedAt: new Date().toISOString(), updatedBy: viewer.id });
		// Moving keeps the id, so links, backlinks, relations, properties, bookmarks and timeline,
		// calendar and Foundry references all still point at it. What players may see follows
		// the new directory at once (see canView in ./access).
		if (input.directoryId !== undefined) e.directoryId = input.directoryId;
		// GM only also takes it off the public site, and it stays off if it is shared again
		if (e.visibility === 'gm') e.published = null;
		// A new identifier is the new address; the old one keeps working as a redirect.
		if (input.identifier && input.identifier !== e.slug) {
			rememberSlug(d, e.worldId, 'page', e.slug, input.identifier, e.id);
			e.slug = input.identifier;
		}
		changed('entries', e);
		recordRevision(d, before, e, viewer.id);
		return structuredClone(e);
	}, { tracked: 'edit entry' });
	emit({ campaignId: campaign.id, event: 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, updated) });
	return updated;
}

export { withIdLinks, withNameLinks } from './identifiers';

/**
 * Save only an entry's text, from Markdown (the in-page editor's Save). The
 * author's references are kept only if they can see the target, as with the
 * full editor. Returns an error message, or null when saved.
 */
export function saveEntryText(data: LedgerData, campaign: Campaign, viewer: User, id: string, markdown: string): string | null {
	if (markdown.length > BODY_MAX) return 'The text is too long.';
	const body = docFromShorthand(withIdLinks(data, viewer, campaign, markdown), linkable(data, viewer, campaign, data.entries.find((e) => e.id === id)));
	const updated = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
		if (!e) return null;
		const before = { name: e.name, summary: e.summary, body: e.body, updatedAt: e.updatedAt, updatedBy: e.updatedBy };
		Object.assign(e, { body, updatedAt: new Date().toISOString(), updatedBy: viewer.id });
		changed('entries', e);
		recordRevision(d, before, e, viewer.id);
		return structuredClone(e);
	}, { tracked: 'save entry text' });
	if (!updated) return 'This entry no longer exists.';
	emit({ campaignId: campaign.id, event: 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, updated) });
	return null;
}

/**
 * Change an entry's featured picture and/or how it is described and shown.
 * `picture: null` removes the picture and its description; leave a field out
 * to keep it. Returns an error message, or null.
 */
export function setEntryFigure(campaign: Campaign, viewer: User, id: string, change: { picture?: string | null; figure?: EntryFigure }): string | null {
	const updated = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
		if (!e) return null;
		if (change.picture === null) {
			delete e.picture;
			delete e.figure;
		} else if (change.picture) e.picture = change.picture;
		if (change.figure && e.picture) {
			const stored = compactFigure(normalizeFigure(change.figure, e.kind), e.kind);
			if (stored) e.figure = stored as EntryFigure;
			else delete e.figure;
		}
		e.updatedAt = new Date().toISOString();
		e.updatedBy = viewer.id;
		changed('entries', e);
		return structuredClone(e);
	}, { tracked: 'entry picture' });
	if (!updated) return 'This entry no longer exists.';
	emit({ campaignId: campaign.id, event: 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, updated) });
	return null;
}

/** Change the banner at the top of an entry's page. Returns an error message, or null. */
export function setEntryBanner(campaign: Campaign, viewer: User, id: string, banner: EntryBanner): string | null {
	const updated = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
		if (!e) return null;
		const stored = compactBanner(banner);
		if (stored) e.banner = stored;
		else delete e.banner;
		e.updatedAt = new Date().toISOString();
		e.updatedBy = viewer.id;
		changed('entries', e);
		return structuredClone(e);
	}, { tracked: 'entry banner' });
	if (!updated) return 'This entry no longer exists.';
	emit({ campaignId: campaign.id, event: 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, updated) });
	return null;
}

/**
 * Soft delete: the row stays (deletedAt is set) so references to it keep
 * their label and simply stop resolving for everyone, the same as a hidden
 * entry. Properties, reminders and timeline elements pointing at it survive.
 */
export function deleteEntry(campaign: Campaign, viewer: User, id: string): boolean {
	const removed = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
		if (!e) return null;
		e.deletedAt = new Date().toISOString();
		e.updatedBy = viewer.id;
		// a restored entry comes back to members only; publishing it again is a new decision
		if (e.published) e.published = null;
		d.bookmarks = d.bookmarks.filter((b) => b.entryId !== id);
		if (d.campaigns.find((c) => c.id === campaign.id)?.calendarIds?.includes(id)) {
			const c = d.campaigns.find((x) => x.id === campaign.id)!;
			c.calendarIds = c.calendarIds!.filter((x) => x !== id);
		}
		return structuredClone(e);
	});
	if (!removed) return false;
	emit({ campaignId: campaign.id, event: 'entry.deleted', actorId: viewer.id, subject: entryEvent(campaign, removed) });
	return true;
}

/** Undo a delete (from the entry list, by someone who may delete there). */
export function restoreEntry(campaign: Campaign, viewer: User, id: string): boolean {
	const restored = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && x.deletedAt);
		if (!e) return null;
		e.deletedAt = null;
		e.updatedAt = new Date().toISOString();
		e.updatedBy = viewer.id;
		return structuredClone(e);
	});
	if (!restored) return false;
	emit({ campaignId: campaign.id, event: 'entry.created', actorId: viewer.id, subject: entryEvent(campaign, restored) });
	return true;
}

// ---------- what the entry editor needs ----------


export function entryFormOptions(data: LedgerData, viewer: User, campaign: Campaign, kind: EntryKind, selfId?: string) {
	const currentDir = selfId ? (data.entries.find((e) => e.id === selfId)?.directoryId ?? null) : null;
	const entries = pickableEntries(data, viewer, campaign, undefined, { withPaths: kind === 'timeline' });
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	const calendars = entries
		.filter((e) => e.kind === 'calendar' && e.id !== selfId)
		.map((e) => {
			const c = byId.get(e.id)!.calendar!;
			return { id: e.id, name: e.name, months: c.months.map((m) => m.name), weekdays: c.weekdays, today: partsFor(c, c.currentDay ?? campaign.currentDay ?? 0), loops: selfId ? wouldLoop(data, selfId, e.id) : false };
		});
	return {
		// every entry, for links in the text: sent with the page only when it
		// opens as a timeline (whose elements are a form field); otherwise the
		// form fetches pick.json once it has loaded
		entries: kind === 'timeline' ? entries : [],
		entriesLater: kind !== 'timeline',
		calendars,
		factions: entries.filter((e) => e.kind === 'faction'),
		players: campaign.members.map((m) => ({ id: m.userId, name: data.users.find((u) => u.id === m.userId)?.name ?? m.userId })),
		kits: kitsFor(data, viewer, campaign, kind).map((k) => ({ id: k.id, name: k.name, count: k.properties.length })),
		templates: templatesOf(data, campaign.worldId, { kind }).map((t) => ({ id: t.id, name: t.name, count: t.fields.filter((f) => f.type !== 'section').length, visibility: t.visibility ?? null })),
		folders: folderOptions(data, viewer, campaign).filter((f) => f.id === currentDir || (!f.archived && may(viewer, campaign, 'create_entries', f.id))),
		campaignDay: campaign.currentDay ?? 0
	};
}

/** Current values of an entry, shaped for the editor. */
export function entryFormValues(campaign: Campaign, e: Entry, nameLinks?: (md: string) => string) {
	const ev = e.event;
	return {
		kind: e.kind,
		name: e.name,
		identifier: e.slug,
		summary: e.summary,
		body: nameLinks ? nameLinks(toShorthand(e.body)) : toShorthand(e.body),
		visibility: e.visibility,
		directoryId: e.directoryId ?? '',
		tags: (e.tags ?? []).join(', '),
		role: e.character?.role ?? 'npc',
		title: e.character?.title ?? '',
		playerId: e.character?.playerId ?? '',
		affiliationId: e.character?.affiliationId ?? '',
		number: e.session?.number ?? '',
		playedOn: e.session?.playedOn ?? '',
		event: ev ? { day: ev.day, calendarIds: ev.calendarIds } : null,
		calendar: e.calendar ? calendarToForm(e.calendar, campaign.currentDay ?? 0) : null,
		timelineType: e.timeline?.type ?? '',
		relatedIds: e.timeline?.relatedIds ?? []
	};
}

/** Put an older version's name, summary and text back. The restore is itself a new version, so it can be undone. */
export function restoreRevision(campaign: Campaign, viewer: User, id: string, revisionId: string): Entry | null {
	const updated = mutate((d) => {
		const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
		const r = d.revisions.find((x) => x.id === revisionId && x.entryId === id);
		if (!e || !r) return null;
		const before = { name: e.name, summary: e.summary, body: e.body, updatedAt: e.updatedAt, updatedBy: e.updatedBy };
		Object.assign(e, { name: r.name, summary: r.summary, body: structuredClone(r.body), updatedAt: new Date().toISOString(), updatedBy: viewer.id });
		recordRevision(d, before, e, viewer.id, { restoredFrom: r.number });
		return structuredClone(e);
	});
	if (updated) emit({ campaignId: campaign.id, event: 'entry.updated', actorId: viewer.id, subject: entryEvent(campaign, updated) });
	return updated;
}

/** Why this entry can't be on the public site as it stands, or null. */
export function publishProblem(e: Entry): string | null {
	if (e.visibility === 'gm') return 'A GM-only entry can’t be public. Share it with members first.';
	if (heldBack(e)) return 'It sits under a GM-only parent page or in an archived directory, which keeps it off the public site.';
	return null;
}

/** Put an entry on the public site, or take it down. The caller checks Publish to Public Site. */
export function setPublished(campaign: Campaign, viewer: User, id: string, on: boolean): string | null {
	return mutate(
		(d) => {
			const e = d.entries.find((x) => x.id === id && inScope(x, campaign) && !x.deletedAt);
			if (!e) return 'That entry no longer exists.';
			const problem = on ? publishProblem(e) : null;
			if (problem || !!e.published === on) return problem;
			e.published = on ? { at: new Date().toISOString(), by: viewer.id } : null;
			changed('entries', e);
			audit(d, { actor: viewer, action: on ? 'entry.published' : 'entry.unpublished', targetName: e.name });
			return null;
		},
		{ tracked: 'publish entry' }
	);
}
