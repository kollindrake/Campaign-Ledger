import { canViewDirectory, everyoneSeesDirectory } from '../access';
import { canImportInto, canImportOver } from './access';
import fs from 'node:fs';
import path from 'node:path';
import type { Campaign, EntryKind, LedgerData, PageTemplate, TemplateField, User } from '#lib/types';
import type { ImportContext, ImportDestination, ImportField, ImportLimits } from '#lib/import/schema';
import { VISIBILITY_VALUES } from '#lib/import/schema';
import { KINDS } from '#lib/nav';
import { DIR_CHILD_MAX, DIR_DEPTH_MAX, directoriesOf, directoryPath } from '../directories';
import { BODY_MAX, NAME_MAX, SUMMARY_MAX, TAG_MAX } from '../entries';
import { defaultDirectoryFor } from '../pages';
import { templatesOf } from '../templates';
import { typesOf } from '../relationship-types';
import { uploadsDir } from '../store';
import { importLimitSettings } from './limits';

// What an import can write to, read from the campaign's real structure every
// time: the entry kinds, the world's live page templates and their fields,
// directories (with the Directory Manager limits), calendars, players and
// relationship types. Templates are generated from the same list, so they
// change when a template's fields change.

const KIND_DESTINATIONS: { kind: EntryKind; label: string; description: string; icon: string }[] = [
	{ kind: 'character', label: 'Characters', description: 'People and creatures: player characters, allies and NPCs.', icon: 'users' },
	{ kind: 'location', label: 'Locations', description: 'Places: regions, settlements, buildings, dungeons.', icon: 'map-pin' },
	{ kind: 'faction', label: 'Organizations', description: 'Factions, guilds, governments and other groups.', icon: 'flag' },
	{ kind: 'article', label: 'Lore and articles', description: 'History, religion, culture and anything else written up.', icon: 'scroll' },
	{ kind: 'event', label: 'Events', description: 'Dated happenings, placed on one of the campaign calendars.', icon: 'clock' },
	{ kind: 'session', label: 'Session notes', description: 'Session logs with their number and the date they were played.', icon: 'book-open' }
];

/** Common kinds of page that are articles with a tag, offered when the world has no template for them. */
const ARTICLE_PRESETS = [
	{ id: 'items', label: 'Items and equipment', description: 'Weapons, armour, artefacts and gear (articles tagged Item).', icon: 'backpack', tag: 'Item', match: /^(items?|equipment|gear)$/i },
	{ id: 'quests', label: 'Quests', description: 'Quests, jobs and plot threads (articles tagged Quest).', icon: 'list-checks', tag: 'Quest', match: /^(quests?|missions?|jobs?)$/i }
];

const f = (key: string, label: string, type: ImportField['type'], help: string, aliases: string[], example: string, extra: Partial<ImportField> = {}): ImportField => ({
	key,
	label,
	type,
	required: false,
	help,
	aliases,
	example,
	group: 'core',
	...extra
});

function coreFields(kind: EntryKind | null): ImportField[] {
	return [
		f('name', 'Name', 'text', 'The entry title, one line.', ['title', 'entry', 'entry name', 'page', 'page name', 'heading', 'subject', 'character name', 'location name'], 'New Vegas', { required: true, max: NAME_MAX }),
		...(kind ? [] : [f('kind', 'Kind', 'kind', 'Character, Location, Organization, Article, Event or Session.', ['type', 'entry type', 'category type', 'record type'], 'Location', { required: true, accepted: ['Character', 'Location', 'Organization', 'Article', 'Event', 'Session'] })]),
		f('summary', 'Summary', 'text', 'One or two sentences shown in lists and cards.', ['short description', 'blurb', 'tagline', 'excerpt', 'abstract', 'synopsis', 'one liner'], 'Independent settlement on the Mojave trade routes', { max: SUMMARY_MAX }),
		f('identifier', 'Unique Identifier', 'identifier', 'The entry’s address, e.g. red_olive_grove: lowercase letters, numbers and underscores. Empty: made from the name.', ['identifier', 'unique identifier', 'unique id', 'slug', 'url slug', 'permalink', 'handle'], 'new_vegas', { max: 80 }),
		f('body', 'Description', 'markdown', 'The full text, in Markdown. HTML is converted. ((Name)) links to another entry (the older [[Name]] works too).', ['description', 'body', 'content', 'text', 'details', 'markdown', 'article', 'entry text', 'contents', 'notes text'], 'A walled city built around the old Strip.', { max: BODY_MAX }),
		f('directory', 'Directory', 'directory', 'Full path in Directory Manager, e.g. World / Locations / Cities. Leave empty to use the default.', ['folder', 'path', 'category', 'section', 'directory path', 'location path'], 'World / Locations'),
		f('parentDirectory', 'Parent Directory', 'directory', 'Top part of the path (World or a top-level directory), when the path is split in two columns.', ['parent folder', 'parent category'], 'World'),
		f('childDirectory', 'Child Directory', 'directory', 'The directory inside the parent directory.', ['child folder', 'subdirectory', 'subfolder', 'subcategory', 'sub category'], 'Locations'),
		f('tags', 'Tags', 'tags', `Separated by commas, up to ${TAG_MAX}.`, ['keywords', 'labels', 'tag', 'categories'], 'Settlement, Trade'),
		f('visibility', 'Visibility', 'visibility', 'GM (hidden from players) or Players. Empty uses the import default (GM).', ['access', 'visible to', 'audience', 'permissions', 'privacy', 'shared', 'gm only'], 'Players', { accepted: VISIBILITY_VALUES }),
		f('image', 'Image', 'image', 'File name of an image already uploaded to this campaign; it is placed at the top of the text.', ['picture', 'img', 'photo', 'portrait', 'cover', 'thumbnail', 'image file'], ''),
		f('gmNotes', 'GM Notes', 'markdown', 'Private notes only members with View GM-only Content see.', ['notes', 'gm notes', 'private notes', 'secret notes', 'dm notes', 'secrets', 'gm'], 'Example location', { max: 20_000 }),
		f('parent', 'Parent Page', 'reference', 'Name, Source ID or ID of the page this one sits under.', ['parent', 'parent page', 'parent entry', 'part of', 'belongs to'], ''),
		f('related', 'Related', 'references', 'Links to other entries: “Type: Name; Name”. Names can be records in this file.', ['relations', 'relationships', 'links', 'related to', 'connections', 'see also'], 'Member of: Brotherhood of Steel'),
		f('scope', 'Scope', 'scope', 'World (shared) or Campaign (this campaign only). Empty uses the default for the kind.', ['shared', 'world or campaign'], '', { accepted: ['World', 'Campaign'] }),
		f('externalId', 'Source ID', 'id', 'The record’s ID in the file or app it came from. Other rows can point at it, and later imports recognise it.', ['external id', 'source id', 'uid', 'uuid', 'key', '_key', 'record id', 'obsidian id', 'import id'], 'loc-001'),
		f('id', 'Campaign Ledger ID', 'id', 'Only to update an existing entry: its ID in Campaign Ledger.', ['ledger id', 'entry id', 'campaign ledger id', 'cl id'], '')
	];
}

function kindFields(kind: EntryKind): ImportField[] {
	const k = (key: string, label: string, type: ImportField['type'], help: string, aliases: string[], example: string, extra: Partial<ImportField> = {}) => f(key, label, type, help, aliases, example, { group: 'kind', ...extra });
	switch (kind) {
		case 'character':
			return [
				k('role', 'Role', 'choice', 'PC, Ally or NPC (NPC when empty).', ['character role', 'character type', 'pc npc', 'type of character'], 'NPC', { accepted: ['PC', 'Ally', 'NPC'] }),
				k('title', 'Title', 'text', 'Short title or position, e.g. Captain of the Watch.', ['position', 'rank', 'occupation', 'job', 'profession', 'class'], 'Paladin', { max: 60 }),
				k('player', 'Player', 'text', 'Username of the player who plays this character.', ['player name', 'played by', 'owner', 'username'], ''),
				k('affiliation', 'Affiliation', 'reference', 'The organization this character belongs to (name, Source ID or ID).', ['faction', 'organization', 'organisation', 'group', 'guild', 'allegiance'], 'Brotherhood of Steel', { refKinds: ['faction'] })
			];
		case 'session':
			return [
				k('number', 'Session Number', 'number', 'Whole number.', ['session', 'session no', 'no', 'episode', 'session #', '#'], '12', { required: true }),
				k('playedOn', 'Played On', 'date', 'Real-world date the session was played (YYYY-MM-DD).', ['date', 'played', 'session date', 'played date', 'real date'], '2026-12-05', { required: true })
			];
		case 'event':
			return [
				k('calendar', 'Calendar', 'text', 'Name of the campaign calendar the date is in.', ['calendar name'], '', { required: true }),
				k('date', 'Date', 'text', 'Year-month-day in that calendar, e.g. 1452-3-14 or 14 Frostfall 1452.', ['in world date', 'in-world date', 'when', 'event date', 'day'], '1452-3-14', { required: true })
			];
		default:
			return [];
	}
}

function templateFields(t: PageTemplate): ImportField[] {
	return t.fields
		.filter((x: TemplateField) => x.type !== 'section' && x.type !== 'formula')
		.map((x) => {
			const type: ImportField['type'] = x.type === 'number' ? 'number' : x.type === 'checkbox' ? 'boolean' : x.type === 'dropdown' ? 'choice' : x.type === 'entry' ? 'reference' : 'text';
			return f(`prop:${x.key}`, x.name, type, x.description || `Template field (${x.type}).`, [], x.type === 'dropdown' ? (x.options[0] ?? '') : x.type === 'number' ? '10' : x.type === 'checkbox' ? 'Yes' : '', {
				group: 'template',
				accepted: x.type === 'dropdown' ? x.options : x.type === 'checkbox' ? ['Yes', 'No'] : undefined,
				max: x.type === 'paragraph' ? 5000 : x.type === 'text' ? 500 : undefined
			});
		});
}

export function destinationsFor(data: LedgerData, campaign: Campaign): ImportDestination[] {
	const worldId = campaign.worldId;
	const templates = templatesOf(data, worldId);
	const out: ImportDestination[] = [];
	for (const d of KIND_DESTINATIONS)
		out.push({
			key: `kind:${d.kind}`,
			label: d.label,
			description: d.description,
			icon: d.icon,
			kind: d.kind,
			templateId: null,
			defaultTags: [],
			defaultDirectoryId: defaultDirectoryFor(data, worldId, d.kind),
			fields: [...coreFields(d.kind), ...kindFields(d.kind)]
		});
	for (const p of ARTICLE_PRESETS) {
		if (templates.some((t) => p.match.test(t.name))) continue;
		out.push({
			key: `preset:${p.id}`,
			label: p.label,
			description: p.description,
			icon: p.icon,
			kind: 'article',
			templateId: null,
			defaultTags: [p.tag],
			defaultDirectoryId: defaultDirectoryFor(data, worldId, 'article'),
			fields: coreFields('article')
		});
	}
	for (const t of templates) {
		const dir = data.directories.find((d) => d.worldId === worldId && !d.archivedAt && d.defaultTemplateId === t.id);
		out.push({
			key: `template:${t.id}`,
			label: t.name,
			description: t.description || `${KINDS[t.kind].singular} page template with ${t.fields.filter((x) => x.type !== 'section').length} fields.`,
			icon: KINDS[t.kind].icon,
			kind: t.kind,
			templateId: t.id,
			defaultTags: [],
			defaultDirectoryId: dir?.id ?? defaultDirectoryFor(data, worldId, t.kind),
			fields: [...coreFields(t.kind), ...kindFields(t.kind), ...templateFields(t)]
		});
	}
	out.push({
		key: 'mixed',
		label: 'Directory entries (mixed)',
		description: 'Characters, locations, organizations and articles in one file, with a Kind column.',
		icon: 'folder',
		kind: null,
		templateId: null,
		defaultTags: [],
		defaultDirectoryId: null,
		fields: coreFields(null)
	});
	return out;
}

/** Image files uploaded to this campaign (the names an Image column may use). */
function campaignImages(campaignId: string): string[] {
	try {
		return fs
			.readdirSync(path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, '')))
			.filter((n) => /^[a-f0-9]{16,64}\.(png|jpe?g|webp|gif)$/i.test(n))
			.slice(0, 5000);
	} catch {
		return [];
	}
}

export function importLimits(): ImportLimits {
	const s = importLimitSettings();
	return {
		maxFileBytes: s.maxFileBytes,
		maxRecords: s.maxRecords,
		maxColumns: 500,
		zipMaxEntries: s.zipMaxEntries,
		zipMaxBytes: s.zipMaxBytes,
		zipMaxRatio: s.zipMaxRatio,
		dirChildMax: DIR_CHILD_MAX,
		dirDepthMax: DIR_DEPTH_MAX,
		nameMax: NAME_MAX,
		summaryMax: SUMMARY_MAX,
		bodyMax: BODY_MAX,
		tagMax: TAG_MAX,
		tagLength: 30,
		batchSize: 500
	};
}

/** Everything the wizard needs. GM-level data: only call after canImport. */
export function importContext(data: LedgerData, viewer: User, campaign: Campaign, canCreateDirectories: boolean): ImportContext {
	const worldId = campaign.worldId;
	const dirs = directoriesOf(data, worldId);
	const live = new Map<string | null, number>();
	for (const d of dirs) if (!d.archivedAt) live.set(d.parentId, (live.get(d.parentId) ?? 0) + 1);
	const tags = new Map<string, string>();
	const entries = data.entries.filter((e) => e.worldId === worldId && !e.deletedAt && canImportOver(viewer, campaign, e));
	for (const e of entries) for (const t of e.tags ?? []) if (!tags.has(t.toLocaleLowerCase())) tags.set(t.toLocaleLowerCase(), t);
	const users = new Map(data.users.map((u) => [u.id, u]));
	return {
		campaign: { id: campaign.id, slug: campaign.slug, name: campaign.name },
		destinations: destinationsFor(data, campaign),
		directories: dirs
			.filter((d) => canImportInto(viewer, campaign, d.id))
			.map((d) => {
			// a directory above that this viewer can't open is left out of the path
			const trail = directoryPath(data, d.id).filter((x) => canViewDirectory(viewer, campaign, x.id));
			return {
				id: d.id,
				name: d.name,
				parentId: d.parentId,
				path: trail.map((x) => x.name).join(' / '),
				depth: trail.length - 1,
				archived: !!d.archivedAt,
				gmOnly: !everyoneSeesDirectory(d.id),
				children: live.get(d.id) ?? 0
			};
		}),
		existing: entries
			.filter((e) => e.kind !== 'calendar' && e.kind !== 'timeline')
			.map((e) => ({
				id: e.id,
				name: e.name,
				kind: e.kind,
				directoryId: e.directoryId,
				externalId: e.source?.externalId ?? null,
				identifier: e.slug,
				summary: e.summary,
				tags: e.tags ?? [],
				visibility: e.visibility,
				updatedAt: e.updatedAt
			})),
		calendars: entries.filter((e) => e.kind === 'calendar' && e.calendar).map((e) => ({ id: e.id, name: e.name, detail: e.calendar! })),
		players: campaign.members
			.map((m) => users.get(m.userId))
			.filter((u): u is User => !!u)
			.map((u) => ({ id: u.id, handle: u.handle, name: u.name })),
		relationTypes: typesOf(data, worldId).map((t) => ({ id: t.id, name: t.name, inverseName: t.inverseName })),
		images: campaignImages(campaign.id),
		tags: [...tags.values()].sort((a, b) => a.localeCompare(b)),
		limits: importLimits(),
		canCreateDirectories
	};
}
