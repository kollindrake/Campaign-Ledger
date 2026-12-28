import { duplicateIdentifierMessage, readIdentifier, suggestIdentifier, uniqueIdentifier } from '#lib/identifier';
import type { Campaign, Entry, LedgerData, User } from '#lib/types';
import { nameLookup, resolveTitleLinks, toNameLinks, type LinkTarget } from '#lib/wikilinks';
import { canViewDirectory, visibleEntries } from './access';
import { directoryPath } from './directories';
import { generation } from './store';

// Entry unique identifiers on the server (see #lib/identifier for the rules):
// the v17 -> v18 upgrade that gives every entry one, the lookups that turn a
// URL's identifier back into the entry, and the checks that keep them unique
// within a world. Identifiers are stored in Entry.slug; old ones (and the
// dashed addresses from before) are kept in slugRedirects as type 'page'.
// The data upgrade that introduced them is ./identifiers-upgrade.

// ---------- lookups ----------

type Index = {
	gen: number;
	data: LedgerData;
	byId: Map<string, Entry>;
	bySlug: Map<string, Entry>;
};
let index: Index | null = null;

/** Entries by id and by world + identifier, built once per ledger generation. */
export function entryIndex(data: LedgerData): Pick<Index, 'byId' | 'bySlug'> {
	const gen = generation();
	if (index && index.gen === gen && index.data === data && index.byId.size === data.entries.length) return index;
	const byId = new Map<string, Entry>();
	const bySlug = new Map<string, Entry>();
	for (const e of data.entries) {
		byId.set(e.id, e);
		bySlug.set(`${e.worldId}\u0000${e.slug}`, e);
	}
	index = { gen, data, byId, bySlug };
	return index;
}

/**
 * The entry a URL names, by identifier (the address), by id (links from
 * before identifiers) or by an old identifier. `canonical` is false when the
 * URL should move to the entry's current identifier. Visibility is the
 * caller's check.
 */
export function findEntry(data: LedgerData, campaign: Pick<Campaign, 'worldId'>, key: string): { entry: Entry; canonical: boolean } | null {
	const { byId, bySlug } = entryIndex(data);
	const live = bySlug.get(`${campaign.worldId}\u0000${key}`);
	if (live) return { entry: live, canonical: true };
	const byKey = byId.get(key);
	if (byKey && byKey.worldId === campaign.worldId) return { entry: byKey, canonical: false };
	const r = data.slugRedirects.find((x) => x.worldId === campaign.worldId && x.type === 'page' && x.slug === key);
	const target = r && byId.get(r.targetId);
	return target ? { entry: target, canonical: false } : null;
}

/** The path of an entry inside a campaign. */
export const entryHref = (campaign: Pick<Campaign, 'slug'>, e: Pick<Entry, 'id' | 'slug'>) => `/c/${campaign.slug}/e/${e.slug || e.id}`;

/** Is this identifier used by another entry in the world, or kept as an old address of another entry? */
export function identifierTaken(data: LedgerData, worldId: string, ident: string, exceptId?: string): boolean {
	const hit = entryIndex(data).bySlug.get(`${worldId}\u0000${ident}`);
	if (hit && hit.id !== exceptId) return true;
	return data.entries.some((e) => e.worldId === worldId && e.slug === ident && e.id !== exceptId);
}

/** An identifier from a form: tidied and checked for duplicates. Unset or blank: a suggestion from the name. */
export function chooseIdentifier(data: LedgerData, worldId: string, raw: string | null | undefined, name: string, exceptId?: string): string | { error: string } {
	if (raw == null || !raw.trim()) return uniqueIdentifier(suggestIdentifier(name), (x) => identifierTaken(data, worldId, x, exceptId));
	const s = readIdentifier(raw);
	if (typeof s !== 'string') return s;
	if (identifierTaken(data, worldId, s, exceptId)) return { error: duplicateIdentifierMessage(s) };
	return s;
}

// ---------- editors ----------

/** The entries a link may point at for this author, with their identifiers and directory paths. */
export function linkTargets(data: LedgerData, viewer: User, campaign: Campaign, visible = visibleEntries(data, viewer, campaign)): LinkTarget[] {
	const paths = folderPaths(data, viewer, campaign);
	return visible.map((e) => ({
		id: e.id,
		name: e.name,
		slug: e.slug,
		path: paths(e.directoryId)
	}));
}

/** Directory paths ("Places / Harbours") by directory id, computed once per directory. A directory above that this viewer can't open is left out, so its name isn't given away. */
export function folderPaths(data: LedgerData, viewer: User, campaign: Campaign) {
	const memo = new Map<string, string>();
	return (dirId: string | null | undefined): string => {
		if (!dirId) return '';
		let p = memo.get(dirId);
		if (p === undefined) {
			p = directoryPath(data, dirId)
				.filter((d) => canViewDirectory(viewer, campaign, d.id))
				.map((d) => d.name)
				.join(' / ');
			memo.set(dirId, p);
		}
		return p;
	};
}

/** For toNameLinks: what this author sees of each linked entry. */
export function editorLookup(data: LedgerData, viewer: User, campaign: Campaign) {
	return nameLookup(
		visibleEntries(data, viewer, campaign).map((e) => ({
			id: e.id,
			name: e.name,
			slug: e.slug
		}))
	);
}

// ---------- routes ----------

/** The entry a route's key names (identifier, id or old identifier), or undefined. */
export function entryByKey(data: LedgerData, campaign: Pick<Campaign, 'worldId'>, key: string): Entry | undefined {
	return findEntry(data, campaign, key)?.entry;
}

/**
 * A page opened by its id or an old identifier moves to the current address
 * (permanently, keeping the rest of the path and the query). Call it only
 * after checking the viewer may see the entry, so an address never confirms
 * that a hidden entry exists.
 */
export function canonicalEntryUrl(url: URL, key: string, entry: Pick<Entry, 'slug'>): string | null {
	if (!entry.slug || key === entry.slug) return null;
	const at = url.pathname.indexOf(`/e/${encodeURIComponent(key)}`);
	if (at < 0) return null;
	const rest = url.pathname.slice(at + 3 + encodeURIComponent(key).length);
	return `${url.pathname.slice(0, at)}/e/${entry.slug}${rest}${url.search}`;
}

/** `((Entry name))` links (and the older `[[…]]`) become id links to the entries this author can see. */
export function withIdLinks(data: LedgerData, viewer: User, campaign: Campaign, markdown: string): string {
	if (!markdown.includes('[[') && !markdown.includes('((')) return markdown;
	const targets = visibleEntries(data, viewer, campaign).map((e) => ({
		id: e.id,
		name: e.name,
		slug: e.slug
	}));
	return resolveTitleLinks(markdown, targets).text;
}

/** Stored text (ids) as an editor shows it: `((Entry name))` links. */
export function withNameLinks(data: LedgerData, viewer: User, campaign: Campaign, markdown: string, lookup?: ReturnType<typeof editorLookup>): string {
	return markdown.includes('[[') ? toNameLinks(markdown, lookup ?? editorLookup(data, viewer, campaign)) : markdown;
}
