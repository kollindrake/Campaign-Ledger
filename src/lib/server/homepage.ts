import { dateFor, relativeDays } from '#lib/calendar';
import { allBlocks, normalizeLayout, presetLayout } from '#lib/home/layout';
import { BLOCK_MAP, type LinkItem, type MapMarker, type PrimerItem, type GalleryImage, videoEmbed } from '#lib/home/registry';
import type { BlockView, CardData, CardPage, HomepageView, ResolvedBlock, ResolvedLink, ResolvedRow, TimelineItem } from '#lib/home/view';
import { KINDS } from '#lib/nav';
import { doc, refIds } from '#lib/richtext';
import type { Campaign, CardVariant, DocNode, Entry, EntryKind, HomeBlock, HomepageLayout, LedgerData, User } from '#lib/types';
import { isPublicViewer, may, visibleEntries, visibleRelationCount } from './access';
import { categoryEntries, findFolder, folderEntries, legacyCategory, worldTree } from './directory';
import { presentDay } from './calendars';
import { relationsFor } from './relations';
import { mutate } from './store';
import { assetBase, lastSession, renderDoc, segmentsOf, sessionRows, toRef, userName } from './views';
import { timelineView } from './timelines';
import { entryKey } from '#lib/entry-url';

// The World Presentation homepage: storage (published layout plus one private
// draft per GM) and the resolver that turns a layout into what one viewer may
// see. Every entry goes through visibleEntries (canView), GM-only rows and
// blocks are dropped for players, and block settings never leave the server.

// ---------- storage ----------

/** Ids for a layout that is computed rather than stored, so they are the same on every request. */
function stableIds(layout: HomepageLayout): HomepageLayout {
	layout.rows.forEach((r, i) => {
		r.id = `r${i + 1}`;
		r.columns.forEach((c, j) => {
			c.id = `r${i + 1}c${j + 1}`;
			c.blocks.forEach((b, k) => {
				b.id = `r${i + 1}c${j + 1}b${k + 1}`;
				b.columns?.forEach((nc, m) => {
					nc.id = `${b.id}n${m + 1}`;
					nc.blocks.forEach((x, q) => (x.id = `${b.id}n${m + 1}b${q + 1}`));
				});
			});
		});
	});
	return layout;
}

/** The default homepage for a campaign that never saved one. */
export function defaultHomepage(): HomepageLayout {
	return stableIds(presetLayout('encyclopedia'));
}

export function publishedHomepage(campaign: Campaign): HomepageLayout {
	const p = campaign.homepage?.published;
	return p ? normalizeLayout(p.layout) : defaultHomepage();
}

export function homepageDraft(campaign: Campaign, userId: string): HomepageLayout | null {
	const d = campaign.homepage?.drafts.find((x) => x.userId === userId);
	return d ? normalizeLayout(d.layout) : null;
}

export function homepageEditorState(campaign: Campaign, userId: string) {
	const draft = homepageDraft(campaign, userId);
	return {
		layout: draft ?? publishedHomepage(campaign),
		hasDraft: !!draft,
		published: publishedHomepage(campaign),
		isDefault: !campaign.homepage?.published,
		publishedAt: campaign.homepage?.published?.publishedAt ?? null,
		publishedBy: campaign.homepage?.published?.publishedBy ?? null
	};
}

export function saveHomepageDraft(campaignId: string, user: User, input: unknown): HomepageLayout {
	const layout = normalizeLayout(input);
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		const h = (c.homepage ??= { published: null, drafts: [] });
		h.drafts = h.drafts.filter((x) => x.userId !== user.id);
		h.drafts.push({ userId: user.id, layout, updatedAt: new Date().toISOString() });
	});
	return layout;
}

export function publishHomepage(campaignId: string, user: User, input: unknown): HomepageLayout {
	const layout = normalizeLayout(input);
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		const h = (c.homepage ??= { published: null, drafts: [] });
		h.published = { layout, publishedAt: new Date().toISOString(), publishedBy: user.name };
		h.drafts = h.drafts.filter((x) => x.userId !== user.id);
	});
	return layout;
}

export function discardHomepageDraft(campaignId: string, user: User) {
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaignId)!;
		if (c.homepage) c.homepage.drafts = c.homepage.drafts.filter((x) => x.userId !== user.id);
	});
}

// ---------- resolving for one viewer ----------

interface Ctx {
	data: LedgerData;
	viewer: User;
	campaign: Campaign;
	isGm: boolean;
	/** the public site's visitor: links and images use the public addresses */
	isPublic: boolean;
	visible: Entry[];
	byId: Map<string, Entry>;
	today: string;
	base: string;
}

export function homeContext(data: LedgerData, viewer: User, campaign: Campaign, today = new Date().toISOString().slice(0, 10)): Ctx {
	const visible = visibleEntries(data, viewer, campaign);
	const isPublic = isPublicViewer(viewer);
	return { data, viewer, campaign, isGm: may(viewer, campaign, 'view_hidden'), isPublic, visible, byId: new Map(visible.map((e) => [e.id, e])), today, base: isPublic ? '' : `/c/${campaign.slug}` };
}

export function card(ctx: Ctx, e: Entry, subtitle: string | null = null): CardData {
	const player = ctx.isPublic ? null : userName(ctx.data, e.character?.playerId);
	return {
		ref: toRef(e),
		summary: e.summary,
		subtitle: subtitle || e.character?.title || null,
		tags: e.tags ?? [],
		updatedAt: e.updatedAt,
		createdAt: e.createdAt,
		player
	};
}

const asStr = (v: unknown) => (typeof v === 'string' ? v : '');
const asNum = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
const asBool = (v: unknown) => v === true;
const asList = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

function richOf(block: HomeBlock, key: string): DocNode {
	const v = block.settings[key] as DocNode | null;
	if (v && v.type === 'doc') return v;
	const f = BLOCK_MAP[block.type].fields.find((x) => x.key === key);
	return doc(f && f.kind === 'rich' ? f.default : '');
}

function sortEntries(list: Entry[], sort: string): Entry[] {
	if (sort === 'updated') return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	if (sort === 'created') return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** The entries a collection block lists, in order, before paging. */
export function collectionEntries(ctx: Ctx, block: HomeBlock): Entry[] {
	const s = block.settings;
	switch (block.type) {
		case 'characterPortraits': {
			if (s.source === 'manual') return asList<string>(s.entryIds).map((id) => ctx.byId.get(id)).filter((e): e is Entry => !!e && e.kind === 'character');
			const role = asStr(s.role);
			return ctx.visible.filter((e) => e.kind === 'character' && (role === 'all' || e.character?.role === role)).sort((a, b) => a.name.localeCompare(b.name));
		}
		case 'recentUpdated':
		case 'recentCreated': {
			const kinds = asList<EntryKind>(s.kinds);
			const list = ctx.visible.filter((e) => !kinds.length || kinds.includes(e.kind));
			return sortEntries(list, block.type === 'recentUpdated' ? 'updated' : 'created');
		}
		case 'relatedEntries': {
			const id = asStr(s.entryId) || ctx.campaign.featureId || '';
			const target = ctx.byId.get(id);
			if (!target) return [];
			const ids = new Set<string>(refIds(target.body));
			for (const e of ctx.visible) if (e.id !== id && refIds(e.body).includes(id)) ids.add(e.id);
			for (const r of relationsFor(ctx.data, ctx.viewer, ctx.campaign)) {
				if (r.from.id === id) ids.add(r.to.id);
				if (r.to.id === id) ids.add(r.from.id);
			}
			ids.delete(id);
			return [...ids].map((x) => ctx.byId.get(x)).filter((e): e is Entry => !!e);
		}
		default: {
			const source = asStr(s.source);
			if (source === 'manual') return asList<string>(s.entryIds).map((id) => ctx.byId.get(id)).filter((e): e is Entry => !!e);
			let list: Entry[];
			if (source === 'kind') {
				const kinds = asList<EntryKind>(s.kinds);
				list = ctx.visible.filter((e) => kinds.includes(e.kind));
			} else if (source === 'tag') {
				const tags = asList<string>(s.tags);
				list = ctx.visible.filter((e) => (e.tags ?? []).some((t) => tags.includes(t.toLocaleLowerCase())));
			} else if (source === 'category') {
				// a directory from Directory Manager (its own entries), or a legacy encyclopedia category
				const folder = findFolder(ctx.data, ctx.viewer, ctx.campaign, asStr(s.categoryId));
				if (folder) list = folderEntries(folder.id, ctx.visible);
				else {
					const cat = legacyCategory(ctx.campaign, ctx.viewer, asStr(s.categoryId));
					list = cat ? categoryEntries(cat, ctx.visible, ctx.byId) : [];
				}
				return asStr(s.sort) === 'name' ? list : sortEntries([...list], asStr(s.sort));
			} else list = ctx.visible.filter((e) => e.kind !== 'calendar');
			return sortEntries([...list], asStr(s.sort) || 'name');
		}
	}
}

export function pageOf(ctx: Ctx, list: Entry[], page: number, size: number, sub?: (e: Entry) => string | null): CardPage {
	const start = Math.max(0, page) * size;
	const cards = list.slice(start, start + size).map((e) => card(ctx, e, sub?.(e) ?? null));
	// "Show more" asks the campaign for the next page, which visitors can't; they browse by kind instead
	return { cards, total: ctx.isPublic ? cards.length : list.length, pageSize: size };
}

function playerLine(ctx: Ctx, e: Entry, show: boolean): string | null {
	if (ctx.isPublic || !show || e.character?.role !== 'pc') return null;
	const p = userName(ctx.data, e.character?.playerId);
	return p ? `Played by ${p}` : 'Unassigned';
}

function link(ctx: Ctx, l: LinkItem): ResolvedLink | null {
	const t = l.target;
	switch (t.type) {
		case 'entry': {
			const e = ctx.byId.get(t.id);
			return e ? { label: l.label || e.name, href: `${ctx.base}/e/${entryKey(e)}`, icon: KINDS[e.kind].icon, style: l.style, external: false } : null;
		}
		case 'kind':
			return { label: l.label || KINDS[t.kind].label, href: `${ctx.base}/k/${t.kind}`, icon: KINDS[t.kind].icon, style: l.style, external: false };
		case 'category': {
			// directories are how members organise the campaign; the public site doesn't name them
			if (ctx.isPublic) return null;
			const f = findFolder(ctx.data, ctx.viewer, ctx.campaign, t.id);
			if (f && !f.archivedAt) return { label: l.label || f.name, href: `${ctx.base}/w/${f.slug}`, icon: f.icon, style: l.style, external: false };
			const c = legacyCategory(ctx.campaign, ctx.viewer, t.id);
			return c ? { label: l.label || c.name, href: `${ctx.base}/w/${c.id}`, icon: c.icon, style: l.style, external: false } : null;
		}
		case 'page': {
			if (ctx.isPublic && t.page !== 'search') return null;
			const pages = {
				directory: ['World', '/w', 'globe'],
				relations: ['Relations', '/relations', 'web'],
				bookmarks: ['Bookmarks', '/bookmarks', 'bookmark'],
				search: ['Search', '/search', 'search'],
				random: ['Random entry', '/random', 'dice']
			} as const;
			const [label, path, icon] = pages[t.page];
			return { label: l.label || label, href: ctx.base + path, icon, style: l.style, external: false };
		}
		case 'url':
			return { label: l.label || new URL(t.url).hostname, href: t.url, icon: 'external', style: l.style, external: true };
	}
}

function calendarFor(ctx: Ctx, id: string): Entry | undefined {
	const cal = id ? ctx.byId.get(id) : undefined;
	if (cal?.calendar) return cal;
	const preferred = ctx.campaign.calendarIds?.map((x) => ctx.byId.get(x)).find((e) => e?.calendar);
	return preferred ?? ctx.visible.find((e) => e.kind === 'calendar' && e.calendar);
}

function todayIn(ctx: Ctx, calId: string): string | null {
	const cal = calendarFor(ctx, calId);
	if (!cal?.calendar) return null;
	const d = dateFor(cal.calendar, presentDay(ctx.campaign, cal.calendar));
	return `${d.weekday}, ${d.label}`;
}

function eventsIn(ctx: Ctx, calId: string | null): Entry[] {
	return ctx.visible.filter((e) => e.kind === 'event' && e.event && (!calId || e.event.calendarIds.includes(calId)));
}

const asset = (ctx: Ctx, file: string) => (file ? `${assetBase(ctx.viewer, ctx.campaign)}/${file}` : null);

/** Pick a stable-for-today random entry from a pool (the preview card); the button picks a fresh one each time. */
function dailyPick<T>(pool: T[], seed: string): T | null {
	if (!pool.length) return null;
	let h = 0;
	for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
	return pool[Math.abs(h) % pool.length];
}

export function randomPool(ctx: Ctx, block: HomeBlock | null): Entry[] {
	const kinds = block ? asList<EntryKind>(block.settings.kinds) : [];
	const tags = block ? asList<string>(block.settings.tags) : [];
	return ctx.visible.filter(
		(e) => e.kind !== 'calendar' && (!kinds.length || kinds.includes(e.kind)) && (!tags.length || (e.tags ?? []).some((t) => tags.includes(t.toLocaleLowerCase())))
	);
}

function resolveBlock(ctx: Ctx, b: HomeBlock): BlockView {
	const s = b.settings;
	const c = ctx.campaign;
	switch (b.type) {
		case 'banner':
			return {
				type: 'banner',
				name: c.name,
				subtitle: asStr(s.subtitle) || c.tagline,
				author: asStr(s.author),
				date: s.showDate ? todayIn(ctx, asStr(s.calendarId)) : null,
				intro: asStr(s.intro),
				buttons: asList<LinkItem>(s.buttons)
					.map((l) => link(ctx, l))
					.filter((l): l is ResolvedLink => !!l)
					.slice(0, 4),
				width: s.width === 'container' ? 'container' : 'full',
				showLogo: asBool(s.showLogo),
				titleSize: asStr(s.titleSize)
			};
		case 'campaignHeader':
			return {
				type: 'campaignHeader',
				name: c.name,
				subtitle: asStr(s.subtitle) || c.tagline,
				author: asStr(s.author),
				date: s.showDate ? todayIn(ctx, asStr(s.calendarId)) : null,
				showLogo: asBool(s.showLogo),
				align: asStr(s.align)
			};
		case 'introduction': {
			const source = s.useCampaignIntro ? doc(c.intro) : richOf(b, 'doc');
			return { type: 'introduction', body: renderDoc(ctx.data, ctx.viewer, c, source), dropCap: asBool(s.dropCap), lead: asBool(s.lead) };
		}
		case 'richText':
			return { type: 'richText', body: renderDoc(ctx.data, ctx.viewer, c, richOf(b, 'doc')), measure: asStr(s.measure) };
		case 'heading':
			return { type: 'heading', text: asStr(s.text), subtitle: asStr(s.subtitle), level: Number(s.level) || 2, align: asStr(s.align), ornament: asStr(s.ornament) };
		case 'quote':
			return { type: 'quote', text: asStr(s.text), cite: asStr(s.cite), style: asStr(s.style) };
		case 'callout':
			return { type: 'callout', tone: asStr(s.tone), heading: asStr(s.heading), body: renderDoc(ctx.data, ctx.viewer, c, richOf(b, 'doc')) };
		case 'divider':
			return { type: 'divider', style: asStr(s.style) };
		case 'spoiler':
			return { type: 'spoiler', label: asStr(s.label), body: renderDoc(ctx.data, ctx.viewer, c, richOf(b, 'doc')) };
		case 'collapsible':
			return { type: 'collapsible', summary: asStr(s.summary), body: renderDoc(ctx.data, ctx.viewer, c, richOf(b, 'doc')), open: asBool(s.open) };
		case 'worldPrimer': {
			const leadEntry = ctx.byId.get(asStr(s.leadId) || c.featureId || '') ?? null;
			let items = asList<PrimerItem>(s.items)
				.map((i) => ({ e: ctx.byId.get(i.entryId), label: i.label }))
				.filter((x): x is { e: Entry; label: string } => !!x.e && x.e.id !== leadEntry?.id);
			if (!asList(s.items).length) {
				// Nothing picked yet: suggest one entry of each kind a newcomer needs.
				const order: [EntryKind, string][] = [['article', 'Background'], ['faction', 'Major powers'], ['location', 'Places'], ['character', 'People to know'], ['event', 'History'], ['faction', 'Factions'], ['location', 'Geography']];
				const used = new Set([leadEntry?.id]);
				items = [];
				for (const [kind, label] of order) {
					const e = ctx.visible.filter((x) => x.kind === kind && !used.has(x.id)).sort((a, z) => z.updatedAt.localeCompare(a.updatedAt))[0];
					if (e) {
						used.add(e.id);
						items.push({ e, label });
					}
				}
			}
			const lead = leadEntry ? { ...card(ctx, leadEntry, 'Start here'), excerpt: renderDoc(ctx.data, ctx.viewer, c, leadEntry.body).slice(0, 1) } : null;
			return { type: 'worldPrimer', intro: asStr(s.intro), lead, items: items.map((x) => card(ctx, x.e, x.label || KINDS[x.e.kind].singular)), variant: asStr(s.gridVariant) as CardVariant, columns: asNum(s.columns, 3) };
		}
		case 'featuredEntry': {
			const e = ctx.byId.get(asStr(s.entryId) || c.featureId || '');
			return {
				type: 'featuredEntry',
				card: e ? card(ctx, e, asStr(s.subtitle) || null) : null,
				excerpt: e && s.excerpt ? renderDoc(ctx.data, ctx.viewer, c, e.body).slice(0, 2) : [],
				variant: asStr(s.variant) as CardVariant
			};
		}
		case 'entryGallery':
		case 'entryList':
		case 'characterPortraits':
		case 'recentUpdated':
		case 'recentCreated':
		case 'relatedEntries': {
			const list = collectionEntries(ctx, b);
			const size = asNum(s.limit, 6);
			const sub = b.type === 'characterPortraits' ? (e: Entry) => playerLine(ctx, e, asBool(s.showPlayer)) ?? e.character?.title ?? null : undefined;
			return { type: b.type, page: pageOf(ctx, list, 0, size, sub), variant: asStr(s.variant) as CardVariant, columns: asNum(s.columns, b.type === 'characterPortraits' ? 4 : 3) };
		}
		case 'entryDirectory': {
			const size = asNum(s.perGroup, 8);
			const groups = asList<EntryKind>(s.kinds)
				.map((kind) => ({ kind, label: KINDS[kind].label, page: pageOf(ctx, sortEntries(ctx.visible.filter((e) => e.kind === kind), 'name'), 0, size) }))
				.filter((g) => g.page.total > 0);
			return { type: 'entryDirectory', groups };
		}
		case 'worldDirectory': {
			// the directories from Directory Manager (a legacy category id as the start still works)
			return {
				type: 'worldDirectory',
				title: 'World',
				enabled: true,
				nodes: worldTree(ctx.data, ctx.viewer, c, asStr(s.rootId) || null, ctx.visible),
				style: asStr(s.style),
				showCounts: asBool(s.showCounts),
				showDescriptions: asBool(s.showDescriptions)
			};
		}
		case 'randomEntry': {
			const pool = randomPool(ctx, b);
			const pick = s.preview ? dailyPick(pool, `${b.id}:${ctx.today}:${ctx.viewer.id}`) : null;
			return { type: 'randomEntry', href: `${ctx.base}/random?block=${encodeURIComponent(b.id)}`, label: asStr(s.buttonLabel), preview: pick ? card(ctx, pick) : null, pool: pool.length };
		}
		case 'image': {
			const target = ctx.byId.get(asStr(s.linkId));
			return {
				type: 'image',
				url: asset(ctx, asStr(s.file)),
				alt: asStr(s.alt),
				caption: asStr(s.caption),
				height: asNum(s.height, 0),
				focus: `${asNum(s.focusX, 50)}% ${asNum(s.focusY, 50)}%`,
				href: target ? `${ctx.base}/e/${entryKey(target)}` : null
			};
		}
		case 'imageGallery':
			return {
				type: 'imageGallery',
				images: asList<GalleryImage>(s.images).map((i) => ({ url: asset(ctx, i.file)!, alt: i.alt, caption: i.caption })),
				columns: asNum(s.columns, 3),
				shape: asStr(s.shape)
			};
		case 'map': {
			const target = ctx.byId.get(asStr(s.linkId));
			const markers = asList<MapMarker>(s.markers)
				.filter((m) => m.visibility !== 'gm' || ctx.isGm)
				.map((m) => {
					const e = m.entryId ? ctx.byId.get(m.entryId) : undefined;
					// A marker pointing at an entry this viewer can't see is dropped, so it can't reveal that the entry exists.
					if (m.entryId && !e) return null;
					return { id: m.id, x: m.x, y: m.y, label: m.label || e?.name || 'Marker', ref: e ? toRef(e) : null, gmOnly: m.visibility === 'gm' };
				})
				.filter((m): m is NonNullable<typeof m> => !!m);
			return {
				type: 'map',
				url: asset(ctx, asStr(s.file)),
				alt: asStr(s.alt),
				mode: asStr(s.mode),
				height: asNum(s.height, 420),
				href: target ? `${ctx.base}/e/${entryKey(target)}` : null,
				markers: s.mode === 'static' ? [] : markers
			};
		}
		case 'audio':
			return { type: 'audio', url: asStr(s.url), description: asStr(s.description), loop: asBool(s.loop) };
		case 'video': {
			const v = videoEmbed(asStr(s.url));
			return { type: 'video', embed: v?.embed ?? null, provider: v?.provider ?? null, caption: asStr(s.caption), aspect: asStr(s.aspect) };
		}
		case 'logo':
			return { type: 'logo', size: asStr(s.size), align: asStr(s.align), caption: asStr(s.caption) };
		case 'calendar': {
			const cal = calendarFor(ctx, asStr(s.calendarId));
			if (!cal?.calendar) return { type: 'calendar', cal: null, showMonth: asBool(s.showMonth) };
			// Calendars can keep their own date (data v7), so "today" is per calendar.
			const today = presentDay(c, cal.calendar);
			const t = dateFor(cal.calendar, today);
			const evs = eventsIn(ctx, cal.id);
			return {
				type: 'calendar',
				showMonth: asBool(s.showMonth),
				cal: {
					ref: toRef(cal),
					calendar: cal.calendar,
					today,
					todayLabel: t.label,
					todayWeekday: t.weekday,
					events: evs.map((e) => ({ day: e.event!.day, ref: toRef(e) })),
					upcoming: evs
						.filter((e) => e.event!.day >= today)
						.sort((a, z) => a.event!.day - z.event!.day)
						.slice(0, asNum(s.upcoming, 4))
						.map((e) => ({ ref: toRef(e), date: dateFor(cal.calendar!, e.event!.day).label, relative: relativeDays(e.event!.day - today) }))
				}
			};
		}
		case 'timeline': {
			if (s.source === 'timeline') {
				const tv = asStr(s.timelineId) ? timelineView(ctx.data, ctx.viewer, c, asStr(s.timelineId)) : null;
				const items: TimelineItem[] = [];
				for (const g of tv?.groups ?? [])
					g.elements.forEach((el, i) =>
						items.push({
							key: el.id,
							ref: el.ref && el.ref !== 'removed' ? el.ref : null,
							name: el.name,
							day: items.length,
							date: [el.yearLabel, el.calendarLabel].filter(Boolean).join(' · '),
							summary: segmentsOf(el.description)
								.map((x) => (x.t === 'text' ? x.text : x.t === 'link' ? x.label : x.t === 'hidden' ? (x.label ?? 'Unknown') : x.t === 'br' ? ' ' : ''))
								.join('')
								.slice(0, 220),
							past: null,
							era: i === 0 && tv!.groups.length > 1 ? g.name + (g.range ? ` (${g.range})` : '') : undefined,
							gmOnly: el.gmOnly
						})
					);
				return {
					type: 'timeline',
					era: '',
					calendarName: null,
					orientation: asStr(s.orientation),
					href: tv ? `${ctx.base}/e/${entryKey(tv.ref)}` : `${ctx.base}/k/timeline`,
					items: items.slice(0, asNum(s.limit, 8))
				};
			}
			const cal = calendarFor(ctx, asStr(s.calendarId));
			const today = cal?.calendar ? presentDay(c, cal.calendar) : (c.currentDay ?? 0);
			const tags = asList<string>(s.tags);
			let evs = eventsIn(ctx, null).filter((e) => !tags.length || (e.tags ?? []).some((t) => tags.includes(t.toLocaleLowerCase())));
			if (s.range === 'past') evs = evs.filter((e) => e.event!.day < today);
			if (s.range === 'future') evs = evs.filter((e) => e.event!.day >= today);
			evs.sort((a, z) => a.event!.day - z.event!.day);
			const limit = asNum(s.limit, 8);
			// Keep the events nearest "today" when there are more than fit.
			if (evs.length > limit) {
				const after = evs.findIndex((e) => e.event!.day >= today);
				const start = Math.max(0, Math.min(evs.length - limit, (after < 0 ? evs.length : after) - Math.ceil(limit / 2)));
				evs = evs.slice(start, start + limit);
			}
			return {
				type: 'timeline',
				era: asStr(s.era) || cal?.calendar?.era || '',
				calendarName: cal?.name ?? null,
				orientation: asStr(s.orientation),
				href: `${ctx.base}/k/event`,
				items: evs.map((e) => ({
					key: e.id,
					ref: toRef(e),
					name: e.name,
					day: e.event!.day,
					date: cal?.calendar ? dateFor(cal.calendar, e.event!.day).label : relativeDays(e.event!.day - today),
					summary: e.summary,
					past: e.event!.day < today
				}))
			};
		}
		case 'upcomingEvents': {
			const cal = calendarFor(ctx, asStr(s.calendarId));
			const today = cal?.calendar ? presentDay(c, cal.calendar) : (c.currentDay ?? 0);
			return {
				type: 'upcomingEvents',
				rows: eventsIn(ctx, null)
					.filter((e) => e.event!.day >= today)
					.sort((a, z) => a.event!.day - z.event!.day)
					.slice(0, asNum(s.limit, 5))
					.map((e) => ({ ref: toRef(e), date: cal?.calendar ? dateFor(cal.calendar, e.event!.day).label : '', relative: relativeDays(e.event!.day - today) }))
			};
		}
		case 'recentSessions':
			return { type: 'recentSessions', rows: sessionRows(ctx.data, ctx.viewer, c).slice(0, asNum(s.limit, 3)), showSummary: asBool(s.showSummary) };
		case 'previouslyOn':
			return { type: 'previouslyOn', session: lastSession(ctx.data, ctx.viewer, c, ctx.today) };
		case 'statistics': {
			const kinds = asList<EntryKind>(s.kinds);
			const stats = kinds.map((k) => ({ label: KINDS[k].label, count: ctx.visible.filter((e) => e.kind === k).length, icon: KINDS[k].icon as string, href: `${ctx.base}/k/${k}` as string | null }));
			if (s.relations && !ctx.isPublic) stats.push({ label: 'Relations', count: visibleRelationCount(ctx.data, ctx.viewer, c), icon: 'web', href: `${ctx.base}/relations` });
			return { type: 'statistics', stats, style: asStr(s.style) };
		}
		case 'quickLinks':
			return {
				type: 'quickLinks',
				links: asList<LinkItem>(s.links)
					.map((l) => link(ctx, l))
					.filter((l): l is ResolvedLink => !!l),
				style: asStr(s.style)
			};
		case 'tableOfContents':
			return { type: 'tableOfContents', items: [], style: asStr(s.style) };
		case 'columns':
			return {
				type: 'columns',
				gap: asStr(s.gap),
				widths: b.widths ?? [1, 1],
				columns: (b.columns ?? []).map((c) => ({ id: c.id, blocks: resolveBlocks(ctx, c.blocks) }))
			};
	}
}

/** Blocks the public site leaves out: they show the campaign's own calendar, directories or member pages. */
const MEMBER_BLOCKS = new Set<HomeBlock['type']>(['calendar', 'upcomingEvents', 'worldDirectory', 'randomEntry']);
const onPublicSite = (b: HomeBlock) => !MEMBER_BLOCKS.has(b.type) && !(b.type === 'timeline' && b.settings.source !== 'timeline');

/** Resolve a column's blocks for this viewer: GM-only blocks are dropped for players, member-only ones for visitors. */
function resolveBlocks(ctx: Ctx, blocks: HomeBlock[]): ResolvedBlock[] {
	return blocks
		.filter((b) => (b.visibility === 'members' || ctx.isGm) && (!ctx.isPublic || onPublicSite(b)))
		.map(
			(b): ResolvedBlock => ({
				id: b.id,
				type: b.type,
				title: b.title,
				showTitle: b.showTitle,
				gmOnly: b.visibility === 'gm',
				showOn: b.showOn,
				collapsible: b.collapsible,
				startCollapsed: b.startCollapsed,
				view: resolveBlock(ctx, b)
			})
		);
}

/** Resolved blocks in reading order, nested ones included. */
function flatResolved(rows: ResolvedRow[]): ResolvedBlock[] {
	const out: ResolvedBlock[] = [];
	const walk = (bs: ResolvedBlock[]) => {
		for (const b of bs) {
			out.push(b);
			if (b.view.type === 'columns') for (const c of b.view.columns) walk(c.blocks);
		}
	};
	for (const r of rows) for (const c of r.columns) walk(c.blocks);
	return out;
}

/** Resolve a layout for one viewer. GM-only rows and blocks are dropped for players; visitors get only the rows marked for the public site. */
export function resolveHomepage(data: LedgerData, viewer: User, campaign: Campaign, layout: HomepageLayout, today?: string): HomepageView {
	const ctx = homeContext(data, viewer, campaign, today);
	const rows: ResolvedRow[] = layout.rows
		.filter((r) => (ctx.isPublic ? r.public === true && r.visibility === 'members' : r.visibility === 'members' || ctx.isGm))
		.map((r) => ({
			...r,
			gmOnly: r.visibility === 'gm',
			columns: r.columns.map((col) => ({ id: col.id, blocks: resolveBlocks(ctx, col.blocks) }))
		}));
	// Table of contents: every titled block on the page, in reading order.
	const all = flatResolved(rows);
	const titled = all.filter((b) => b.showTitle && b.title && b.type !== 'tableOfContents' && b.type !== 'columns');
	for (const b of all) if (b.view.type === 'tableOfContents') b.view.items = titled.map((t) => ({ id: t.id, title: t.title }));
	return { rows, spacing: layout.spacing, width: layout.width };
}

/** Find a block by id in a layout, nested blocks included. */
export function findBlock(layout: HomepageLayout, id: string): HomeBlock | null {
	for (const { block } of allBlocks(layout)) if (block.id === id) return block;
	return null;
}

/** Find a block only if this viewer may see it: its row, any containing block, and itself. */
export function findVisibleBlock(layout: HomepageLayout, id: string, isGm: boolean): HomeBlock | null {
	for (const { block, row, parent } of allBlocks(layout)) {
		if (block.id !== id) continue;
		const ok = isGm || (row.visibility === 'members' && block.visibility === 'members' && (!parent || parent.visibility === 'members'));
		return ok ? block : null;
	}
	return null;
}
