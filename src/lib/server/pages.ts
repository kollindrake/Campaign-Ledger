import { slugify } from '#lib/slug';
import { duplicateIdentifierMessage, readIdentifier, suggestIdentifier, uniqueIdentifier } from '#lib/identifier';
import { CREATABLE } from '#lib/relations';
import type { Campaign, Entry, EntryKind, LedgerData, SlugRedirect, Visibility, World } from '#lib/types';
import { entryEvent } from './entries';
import { newId } from './relations';
import { mutate } from './store';
import { emit } from './webhooks';
import { defaultTemplateFor, setPageTemplate, templatesOf } from './templates';
import { campaignScopedByDefault } from './worldify';

// Pages are entries (the universal Page of the world architecture). This
// module owns what data version 8 added to them: world and campaign scope,
// slugs and their redirects, the directory a page lives in and its parent
// page. Identity is always the id: a slug, directory or parent can change
// without touching links, relations, properties or bookmarks.

export type PageScope = 'world' | 'campaign';

export type PagePlacement = Pick<Entry, 'worldId' | 'campaignId' | 'slug' | 'directoryId' | 'parentId'>;

export function slugTaken(data: LedgerData, worldId: string, slug: string, exceptId?: string): boolean {
	return data.entries.some((e) => e.worldId === worldId && e.slug === slug && e.id !== exceptId);
}

/** The directory a new page of this kind goes to: the first live directory that has it as default. */
export function defaultDirectoryFor(data: LedgerData, worldId: string, kind: EntryKind): string | null {
	return (
		data.directories
			.filter((d) => d.worldId === worldId && !d.archivedAt && d.defaultKind === kind)
			.sort((a, b) => a.order - b.order)[0]?.id ?? null
	);
}

/** World, campaign, slug, directory and parent for a page created from a campaign. */
export function placeNewPage(
	data: LedgerData,
	campaign: Campaign,
	page: Pick<Entry, 'kind' | 'name' | 'character'>,
	opts: { scope?: PageScope | null; directoryId?: string | null; parentId?: string | null; identifier?: string | null } = {}
): PagePlacement {
	const worldId = campaign.worldId;
	const scope = opts.scope ?? (campaignScopedByDefault(page) ? 'campaign' : 'world');
	const dir = opts.directoryId && data.directories.some((d) => d.id === opts.directoryId && d.worldId === worldId) ? opts.directoryId : null;
	const parent = opts.parentId && data.entries.some((e) => e.id === opts.parentId && e.worldId === worldId) ? opts.parentId : null;
	return {
		worldId,
		campaignId: scope === 'campaign' ? campaign.id : null,
		// a chosen identifier was checked by the form; otherwise one is suggested from the name
		slug: opts.identifier || uniqueIdentifier(suggestIdentifier(page.name), (s) => slugTaken(data, worldId, s)),
		// null is a choice (the World root); only a missing choice falls back to the kind's default directory
		directoryId: opts.directoryId === null ? null : (dir ?? defaultDirectoryFor(data, worldId, page.kind)),
		parentId: parent
	};
}

/** Would making `parentId` the parent of `id` create a loop? */
export function parentLoop(data: LedgerData, id: string, parentId: string | null): boolean {
	const byId = new Map(data.entries.map((e) => [e.id, e]));
	for (let p = parentId, n = 0; p && n < 1000; n++) {
		if (p === id) return true;
		p = byId.get(p)?.parentId ?? null;
	}
	return false;
}

/** An entry's unique identifier from a form (see #lib/identifier). */
export function readSlug(raw: string): string | { error: string } {
	return readIdentifier(raw);
}

/** Remember an old slug so its address keeps working, and drop redirects the new slug now owns. */
export function rememberSlug(d: LedgerData, worldId: string, type: SlugRedirect['type'], oldSlug: string, newSlug: string, targetId: string) {
	d.slugRedirects = d.slugRedirects.filter((r) => !(r.worldId === worldId && r.type === type && (r.slug === newSlug || (r.slug === oldSlug && r.targetId !== targetId))));
	if (oldSlug !== newSlug && !d.slugRedirects.some((r) => r.worldId === worldId && r.type === type && r.slug === oldSlug))
		d.slugRedirects.push({ worldId, type, slug: oldSlug, targetId, createdAt: new Date().toISOString() });
}

export interface PageMove {
	slug?: string;
	directoryId?: string | null;
	parentId?: string | null;
	scope?: { campaignId: string | null };
}

/**
 * Change where a page lives or its address. Checks the world boundary, slug
 * uniqueness and parent loops; keeps the old slug as a redirect. Relations,
 * properties and timeline rows that point at the page follow a scope change.
 */
export function updatePagePlacement(data: LedgerData, actorId: string, id: string, change: PageMove): { error: string } | Entry {
	const page = data.entries.find((e) => e.id === id);
	if (!page) return { error: 'That page no longer exists.' };
	if (change.slug !== undefined) {
		const s = readSlug(change.slug);
		if (typeof s !== 'string') return s;
		if (slugTaken(data, page.worldId, s, id)) return { error: duplicateIdentifierMessage(s) };
		change.slug = s;
	}
	if (change.directoryId) {
		const dir = data.directories.find((d) => d.id === change.directoryId);
		if (!dir || dir.worldId !== page.worldId) return { error: 'That directory is not in this world.' };
	}
	if (change.parentId) {
		const parent = data.entries.find((e) => e.id === change.parentId);
		if (!parent || parent.worldId !== page.worldId || parent.deletedAt) return { error: 'That parent page is not in this world.' };
		if (parentLoop(data, id, change.parentId)) return { error: 'A page cannot sit inside itself or one of its own child pages.' };
	}
	if (change.scope && change.scope.campaignId !== null) {
		const c = data.campaigns.find((x) => x.id === change.scope!.campaignId);
		if (!c || c.worldId !== page.worldId) return { error: 'That campaign is not in this world.' };
		const other = (eid: string | null) => {
			const o = eid && eid !== id ? data.entries.find((e) => e.id === eid) : undefined;
			return o && o.campaignId && o.campaignId !== c.id ? o : undefined;
		};
		const clash =
			data.relations.filter((r) => r.fromId === id || r.toId === id).map((r) => other(r.fromId) ?? other(r.toId)).find(Boolean) ??
			data.timelineElements.filter((x) => x.timelineId === id || x.entryId === id).map((x) => other(x.timelineId) ?? other(x.entryId)).find(Boolean);
		if (clash) return { error: `“${page.name}” is connected to “${clash.name}”, which belongs to another campaign. Remove that connection first.` };
	}
	return mutate((d) => {
		const e = d.entries.find((x) => x.id === id)!;
		if (change.slug !== undefined && change.slug !== e.slug) {
			rememberSlug(d, e.worldId, 'page', e.slug, change.slug, e.id);
			e.slug = change.slug;
		}
		if (change.directoryId !== undefined) e.directoryId = change.directoryId;
		if (change.parentId !== undefined) e.parentId = change.parentId;
		if (change.scope && change.scope.campaignId !== e.campaignId) {
			e.campaignId = change.scope.campaignId;
			rescopeDependents(d, e.id);
		}
		e.updatedAt = new Date().toISOString();
		e.updatedBy = actorId;
		return structuredClone(e);
	});
}

/** After a page changes scope, rows that point at it take the scope of all the pages they touch. */
function rescopeDependents(d: LedgerData, pageId: string) {
	const scopeOf = (...ids: (string | null)[]) =>
		ids.map((x) => (x ? d.entries.find((e) => e.id === x)?.campaignId : null)).find((c) => !!c) ?? null;
	for (const r of d.relations) if (r.fromId === pageId || r.toId === pageId) r.campaignId = scopeOf(r.fromId, r.toId);
	for (const p of d.properties) if (p.entryId === pageId) p.campaignId = scopeOf(p.entryId);
	for (const x of d.timelineEras) if (x.timelineId === pageId) x.campaignId = scopeOf(x.timelineId);
	for (const x of d.timelineElements) if (x.timelineId === pageId || x.entryId === pageId) x.campaignId = scopeOf(x.timelineId, x.entryId);
}

/** Resolve a published page address: a live slug first, then an old slug (redirect). */
export function pageBySlug(data: LedgerData, worldId: string, slug: string): { page: Entry; redirected: boolean } | null {
	const live = data.entries.find((e) => e.worldId === worldId && e.slug === slug);
	if (live) return { page: live, redirected: false };
	const r = data.slugRedirects.find((x) => x.worldId === worldId && x.type === 'page' && x.slug === slug);
	const target = r && data.entries.find((e) => e.id === r.targetId);
	return target ? { page: target, redirected: true } : null;
}

export { slugify };

/** Kinds a page can be created as from world administration (the others need a campaign's full form). */
export const WORLD_CREATABLE: EntryKind[] = [...CREATABLE, 'timeline'];

export interface WorldPageInput {
	name: string;
	summary: string;
	kind: EntryKind;
	directoryId: string | null;
	parentId: string | null;
	campaignId: string | null;
	visibility: Visibility;
	/** a template id, 'none', or null for the directory's default */
	templateId: string | null;
}

export function readWorldPageForm(data: LedgerData, world: World, form: FormData): WorldPageInput | { error: string } {
	const s = (k: string) => String(form.get(k) ?? '').trim();
	const name = s('name').replace(/\s+/g, ' ');
	const summary = s('summary').replace(/\s+/g, ' ');
	const kind = s('kind') as EntryKind;
	if (!name) return { error: 'Give the page a name.' };
	if (name.length > 120) return { error: 'Keep the name under 120 characters.' };
	if (summary.length > 400) return { error: 'Keep the summary under 400 characters.' };
	if (!WORLD_CREATABLE.includes(kind)) return { error: 'Pick what kind of page this is.' };
	const directoryId = s('directoryId') || null;
	if (directoryId && !data.directories.some((d) => d.id === directoryId && d.worldId === world.id)) return { error: 'That directory is not in this world.' };
	const parentId = s('parentId') || null;
	if (parentId && !data.entries.some((e) => e.id === parentId && e.worldId === world.id && !e.deletedAt)) return { error: 'That parent page is not in this world.' };
	const scope = s('scope');
	const campaignId = scope && scope !== 'world' ? scope : null;
	if (campaignId && !data.campaigns.some((c) => c.id === campaignId && c.worldId === world.id)) return { error: 'That campaign is not in this world.' };
	const templateId = s('templateId') || null;
	if (templateId && templateId !== 'none' && !templatesOf(data, world.id, { kind }).some((t) => t.id === templateId)) return { error: 'That template is not available for this kind of page.' };
	return { name, summary, kind, directoryId, parentId, campaignId, visibility: s('visibility') === 'members' ? 'members' : 'gm', templateId };
}

/** A new page made from world administration: a name and summary to start from, edited further in a campaign. */
export function createWorldPage(data: LedgerData, world: World, actorId: string, input: WorldPageInput): Entry {
	const now = new Date().toISOString();
	const entry: Entry = {
		id: newId(world.slug.slice(0, 2)),
		worldId: world.id,
		campaignId: input.campaignId,
		slug: uniqueIdentifier(suggestIdentifier(input.name), (x) => slugTaken(data, world.id, x)),
		directoryId: input.directoryId ?? defaultDirectoryFor(data, world.id, input.kind),
		parentId: input.parentId,
		kind: input.kind,
		name: input.name,
		summary: input.summary,
		body: { type: 'doc', content: input.summary ? [{ type: 'paragraph', content: [{ type: 'text', text: input.summary }] }] : [] },
		visibility: input.visibility,
		deletedAt: null,
		tags: [],
		...(input.kind === 'character' ? { character: { role: 'npc' as const } } : {}),
		...(input.kind === 'timeline' ? { timeline: { type: '', relatedIds: [] } } : {}),
		createdAt: now,
		updatedAt: now,
		updatedBy: actorId
	};
	mutate((d) => d.entries.push(entry));
	const templateId = input.templateId === 'none' ? null : (input.templateId ?? defaultTemplateFor(data, world.id, entry.kind, entry.directoryId));
	if (templateId) setPageTemplate(data, actorId, entry.id, templateId);
	// every campaign that can see the new page hears about it
	for (const c of data.campaigns.filter((x) => x.worldId === world.id && (!entry.campaignId || x.id === entry.campaignId)))
		emit({ campaignId: c.id, event: 'entry.created', actorId, subject: entryEvent(c, entry) });
	return entry;
}
