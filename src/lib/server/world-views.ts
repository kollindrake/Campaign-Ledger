import { detailsOf } from './relationship-types';
import { displayValue, evaluateProperties } from '#lib/properties';
import { doc, refIds } from '#lib/richtext';
import { renderRich } from '#lib/render-doc';
import type { DocNode, Entry, EntryRef, LedgerData, RichBlock, User, World, WorldRole } from '#lib/types';
import { directoryPath, directoryTreeOf, sortPages } from './directories';
import { canViewDirectory, everyoneSeesDirectory } from './access';
import { propertiesOf } from './properties';
import { toRef } from './views';
import { campaignFor, campaignsOfWorld, canViewInWorld, isWorldGm, seesHiddenInWorld, visibleInWorld } from './worlds';
import { entryKey } from '#lib/entry-url';

// View models for the world pages (/worlds/...), built for one viewer.
// Everything goes through canViewInWorld, so a reader never receives a page,
// relation, property, backlink or GM secret they may not see.

export interface WorldCtx {
	data: LedgerData;
	viewer: User;
	world: World;
	role: WorldRole;
	gm: boolean;
	visible: Entry[];
	byId: Map<string, Entry>;
}

export function worldCtx(data: LedgerData, viewer: User, world: World, role: WorldRole): WorldCtx {
	const visible = visibleInWorld(data, viewer, world);
	return { data, viewer, world, role, gm: isWorldGm(role), visible, byId: new Map(visible.map((e) => [e.id, e])) };
}

const opens = (ctx: WorldCtx, dirId: string) => campaignsOfWorld(ctx.data, ctx.world.id).some((c) => canViewDirectory(ctx.viewer, c, dirId));
const openDirs = (ctx: WorldCtx) => new Set(ctx.data.directories.filter((d) => opens(ctx, d.id)).map((d) => d.id));

export function renderWorldDoc(ctx: WorldCtx, d: DocNode, gm = ctx.gm): RichBlock[] {
	return renderRich(d, {
		resolve: (id) => {
			const t = ctx.byId.get(id);
			return t ? toRef(t) : null;
		},
		asset: (file) => `/worlds/${ctx.world.slug}/assets/${file}`,
		gm,
		summary: (id) => ctx.byId.get(id)?.summary ?? ''
	});
}

export function worldHome(ctx: WorldCtx) {
	const { data, world, viewer } = ctx;
	const { tree, loose } = directoryTreeOf(data, world.id, ctx.visible, { open: openDirs(ctx) });
	const campaigns = data.campaigns
		.filter((c) => c.worldId === world.id)
		.map((c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, member: c.members.some((m) => m.userId === viewer.id), cover: c.cover }));
	const recent = [...ctx.visible]
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
		.slice(0, 8)
		.map((e) => ({ ref: toRef(e), summary: e.summary, updatedAt: e.updatedAt }));
	return { tree, loose: loose.slice(0, 50), campaigns, recent, pageCount: ctx.visible.length };
}

function crumbs(ctx: WorldCtx, directoryId: string | null) {
	return directoryPath(ctx.data, directoryId)
		.filter((d) => opens(ctx, d.id))
		.map((d) => ({ name: d.name, slug: d.slug, icon: d.icon }));
}

export function directoryView(ctx: WorldCtx, dirId: string) {
	const dir = ctx.data.directories.find((d) => d.id === dirId)!;
	const { tree } = directoryTreeOf(ctx.data, ctx.world.id, ctx.visible, { open: openDirs(ctx), includeArchived: true });
	const find = (nodes: typeof tree): (typeof tree)[number] | undefined => {
		for (const n of nodes) {
			if (n.id === dirId) return n;
			const f = find(n.children);
			if (f) return f;
		}
	};
	const node = find(tree);
	const pages = sortPages(dir, ctx.visible.filter((e) => e.directoryId === dirId && !e.parentId));
	return {
		id: dir.id,
		name: dir.name,
		slug: dir.slug,
		icon: dir.icon,
		color: dir.color,
		description: dir.description,
		gmOnly: !everyoneSeesDirectory(dir.id),
		archived: !!dir.archivedAt,
		landing: renderWorldDoc(ctx, dir.landing),
		showIndex: dir.showIndex,
		crumbs: crumbs(ctx, dir.parentId),
		children: (node?.children ?? []).map((c) => ({ name: c.name, slug: c.slug, icon: c.icon, color: c.color, description: c.description, total: c.total, gmOnly: c.gmOnly, archived: c.archived })),
		pages: pages.map((e) => ({ ref: toRef(e), summary: e.summary, children: ctx.visible.filter((c) => c.parentId === e.id).length }))
	};
}

/** Relations of one page in the world view: shared ones, with both ends readable. */
function pageRelations(ctx: WorldCtx, id: string) {
	const { data, viewer } = ctx;
	const inMyCampaign = (cid: string | null) => cid === null || ctx.gm || data.campaigns.find((c) => c.id === cid)?.members.some((m) => m.userId === viewer.id);
	return data.relations
		.filter((r) => r.worldId === ctx.world.id && (r.fromId === id || r.toId === id))
		.filter((r) => (ctx.gm || r.visibility === 'members') && inMyCampaign(r.campaignId) && ctx.byId.has(r.fromId) && ctx.byId.has(r.toId))
		.map((r) => {
			const outgoing = r.fromId === id;
			const other = ctx.byId.get(outgoing ? r.toId : r.fromId)!;
			const t = r.typeId ? data.relationshipTypes.find((x) => x.id === r.typeId) : undefined;
			const details = detailsOf(t, r.metadata ?? {}).map((d) => `${d.label}: ${d.value}`);
			return { id: r.id, label: outgoing ? r.label : (r.reverseLabel ?? r.label), outgoing: outgoing || !!r.reverseLabel, other: toRef(other), tone: r.tone, gmOnly: r.visibility === 'gm', note: [...details, r.description ?? ''].filter(Boolean).join(' · ') };
		});
}

export function pageView(ctx: WorldCtx, page: Entry) {
	const { data, viewer } = ctx;
	const gm = seesHiddenInWorld(data, viewer, ctx.world, page);
	// parent pages, root first
	const parents: EntryRef[] = [];
	for (let p = page.parentId ? ctx.byId.get(page.parentId) : undefined, n = 0; p && n < 64; n++, p = p.parentId ? ctx.byId.get(p.parentId) : undefined) parents.unshift(toRef(p));
	const children = sortPages(null, ctx.visible.filter((e) => e.parentId === page.id)).map((e) => ({ ref: toRef(e), summary: e.summary }));
	const mentions = ctx.visible.filter((e) => e.id !== page.id && refIds(e.body, seesHiddenInWorld(data, viewer, ctx.world, e)).includes(page.id)).map(toRef);

	const all = propertiesOf(data, page.id);
	const see = (p: { visibility: string }) => gm || p.visibility === 'members';
	const evaluated = evaluateProperties(all, { entryName: page.name, canSee: see });
	const properties = all
		.filter((p) => see(p) && p.type !== 'section')
		.map((p) => {
			const ev = evaluated.get(p.id);
			const target = p.type === 'entry' && typeof p.value === 'string' ? ctx.byId.get(p.value) : undefined;
			return {
				id: p.id,
				name: p.name,
				display: p.type === 'entry' ? null : p.type === 'paragraph' ? null : displayValue(ev?.value ?? p.value),
				paragraph: p.type === 'paragraph' && typeof p.value === 'string' && p.value ? renderWorldDoc(ctx, doc(p.value), gm) : null,
				ref: target ? toRef(target) : null,
				gmOnly: p.visibility === 'gm'
			};
		})
		.filter((p) => p.display !== '' || p.ref || p.paragraph);

	const dir = page.directoryId ? data.directories.find((d) => d.id === page.directoryId) : null;
	const campaign = campaignFor(data, viewer, page);
	const scope = page.campaignId ? (data.campaigns.find((c) => c.id === page.campaignId)?.name ?? null) : null;
	return {
		ref: toRef(page),
		slug: page.slug,
		summary: page.summary,
		body: renderWorldDoc(ctx, page.body, gm),
		directory: dir && opens(ctx, dir.id) ? { name: dir.name, slug: dir.slug, icon: dir.icon } : null,
		crumbs: dir && opens(ctx, dir.id) ? crumbs(ctx, dir.id) : [],
		parents,
		children,
		mentions,
		relations: pageRelations(ctx, page.id),
		properties,
		tags: page.tags ?? [],
		scope,
		updatedAt: page.updatedAt,
		openInCampaign: campaign && campaign.members.some((m) => m.userId === viewer.id) ? `/c/${campaign.slug}/e/${entryKey(page)}` : null
	};
}

export { canViewInWorld };
