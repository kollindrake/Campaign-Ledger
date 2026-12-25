import { KINDS } from '#lib/nav';
import { uniqueSlug } from '#lib/slug';
import type { Campaign, Directory as CurrentDirectory, Entry, EntryKind, EntryProperty, Relation, Reminder, TimelineElement, TimelineEra, World, WorldMember, Visibility } from '#lib/types';

/** Directories as version 8 made them; version 19 replaced visibility with permissions. */
type Directory = Omit<CurrentDirectory, 'permissions'> & { visibility: Visibility };

// Data version 7 -> 8: worlds. See docs/architecture/world-architecture.md,
// section 8. Nothing is renumbered and no field is removed:
//
// - each campaign becomes the only campaign of its own world (w-<slug>);
// - every entry gets worldId, a slug unique in its world, a directory and no
//   parent page;
// - sessions and player characters stay campaign-level; everything else
//   becomes world-level (campaignId null). With one campaign per world nobody
//   sees anything different, and a second campaign added later shares the lore;
// - relations, properties and timeline rows follow their entries: world-level
//   when every entry they touch is, otherwise the campaign they came from;
// - reminders, kits, webhooks, bookmarks and themes stay with their campaign;
// - one directory per kind in use, with that kind as its default.

type V7Entry = Omit<Entry, 'worldId' | 'slug' | 'directoryId' | 'parentId' | 'campaignId'> & { campaignId: string } & Partial<Entry>;

/** Kinds that stay campaign-level on upgrade (and default to it when created). */
export function campaignScopedByDefault(e: Pick<Entry, 'kind' | 'character'>): boolean {
	return e.kind === 'session' || (e.kind === 'character' && e.character?.role === 'pc');
}

export const DIRECTORY_NAMES: Record<EntryKind, string> = {
	character: 'Characters',
	location: 'Locations',
	faction: 'Factions',
	article: 'Lore',
	calendar: 'Calendars',
	event: 'Events',
	session: 'Sessions',
	timeline: 'Timelines'
};

export const worldIdFor = (campaignSlug: string) => `w-${campaignSlug}`;

export function emptyDoc() {
	return { type: 'doc' as const, content: [] };
}

export function worldify(d: Record<string, unknown>, now = new Date().toISOString()): Record<string, unknown> {
	const campaigns = d.campaigns as (Campaign & { worldId?: string })[];
	const worlds: World[] = [];
	const worldOf = new Map<string, string>();
	for (const c of campaigns) {
		const id = c.worldId ?? worldIdFor(c.slug);
		worldOf.set(c.id, id);
		if (worlds.some((w) => w.id === id)) continue;
		const gms = c.members.filter((m) => m.role === 'gm');
		const members: WorldMember[] = c.members.map((m) => ({
			userId: m.userId,
			role: m.role === 'player' ? 'member' : m.userId === gms[0]?.userId ? 'owner' : 'gm'
		}));
		worlds.push({ id, slug: c.slug, name: c.name, summary: c.tagline ?? '', members, createdAt: now, updatedAt: now, archivedAt: null });
	}

	// directories: one per kind in use, in sidebar order
	const entries = d.entries as V7Entry[];
	const directories: Directory[] = [];
	const dirFor = new Map<string, string>(); // `${worldId}/${kind}` -> directory id
	const order = Object.keys(KINDS) as EntryKind[];
	for (const w of worlds) {
		const kinds = new Set(entries.filter((e) => (e.worldId ?? worldOf.get(e.campaignId)) === w.id).map((e) => e.kind));
		let i = 0;
		for (const kind of order.filter((k) => kinds.has(k))) {
			const id = `d-${w.slug}-${kind}`;
			dirFor.set(`${w.id}/${kind}`, id);
			directories.push({
				id,
				worldId: w.id,
				parentId: null,
				name: DIRECTORY_NAMES[kind],
				slug: DIRECTORY_NAMES[kind].toLowerCase(),
				icon: KINDS[kind].icon,
				color: null,
				description: '',
				landing: emptyDoc(),
				showIndex: true,
				sort: kind === 'session' ? 'created' : 'name',
				order: i++,
				defaultKind: kind,
				visibility: 'members',
				archivedAt: null,
				createdAt: now,
				updatedAt: now,
				updatedBy: 'system'
			});
		}
	}

	// entries
	const taken = new Map<string, Set<string>>();
	const scopeOf = new Map<string, string | null>(); // entry id -> new campaignId
	const nextEntries: Entry[] = entries.map((e) => {
		const worldId = e.worldId ?? worldOf.get(e.campaignId)!;
		const slugs = taken.get(worldId) ?? taken.set(worldId, new Set()).get(worldId)!;
		const slug = uniqueSlug(e.name || e.id, (s) => slugs.has(s));
		slugs.add(slug);
		const campaignId = campaignScopedByDefault(e) ? e.campaignId : null;
		scopeOf.set(e.id, campaignId);
		return {
			...e,
			worldId,
			campaignId,
			slug,
			directoryId: dirFor.get(`${worldId}/${e.kind}`) ?? null,
			parentId: null
		} as Entry;
	});

	// rows that point at entries follow them
	const follow = (_original: string | null, ...entryIds: (string | null | undefined)[]) =>
		entryIds.map((id) => (id ? scopeOf.get(id) : null)).find((c) => !!c) ?? null;
	const relations = ((d.relations as Relation[]) ?? []).map((r) => ({ ...r, worldId: r.worldId ?? worldOf.get(r.campaignId!)!, campaignId: follow(r.campaignId!, r.fromId, r.toId) }));
	const properties = ((d.properties as EntryProperty[]) ?? []).map((p) => ({ ...p, worldId: p.worldId ?? worldOf.get(p.campaignId!)!, campaignId: follow(p.campaignId!, p.entryId) }));
	const timelineEras = ((d.timelineEras as TimelineEra[]) ?? []).map((x) => ({ ...x, worldId: x.worldId ?? worldOf.get(x.campaignId!)!, campaignId: follow(x.campaignId!, x.timelineId) }));
	const timelineElements = ((d.timelineElements as TimelineElement[]) ?? []).map((x) => ({
		...x,
		worldId: x.worldId ?? worldOf.get(x.campaignId!)!,
		campaignId: follow(x.campaignId!, x.timelineId, x.entryId)
	}));
	const reminders = ((d.reminders as Reminder[]) ?? []).map((r) => ({ ...r, worldId: r.worldId ?? worldOf.get(r.campaignId)! }));

	return {
		...d,
		version: 8,
		worlds,
		directories,
		slugRedirects: [],
		campaigns: campaigns.map((c) => ({ ...c, worldId: worldOf.get(c.id)! })),
		entries: nextEntries,
		relations,
		properties,
		timelineEras,
		timelineElements,
		reminders
	};
}

/** Rows as written before data version 8 (the seed builders and the v3–v7 migrations produce these). */
export type Pre8<T> = Omit<T, 'worldId' | 'campaignId' | 'slug' | 'directoryId' | 'parentId'> & { campaignId: string };
export type Pre8Campaign = Omit<Campaign, 'worldId'>;
