import type { LedgerData } from '#lib/types';

// Tests only. Turns data version 8 or 9 back into the version 7 shape: no worlds,
// directories or redirects, every row owned by a campaign again. Used to build
// older fixtures from the current seed, and to check that the v7 -> v8
// upgrade loses nothing (upgrade, then strip again, and compare).

type Obj = Record<string, unknown>;

export function toV7(data: LedgerData): Obj {
	const home = new Map<string, string>(); // worldId -> its first campaign
	for (const c of data.campaigns) if (!home.has(c.worldId)) home.set(c.worldId, c.id);
	const own = (o: { worldId: string; campaignId: string | null }) => o.campaignId ?? home.get(o.worldId)!;
	const strip = <T extends Obj>(o: T, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
	const { worlds: _w, directories: _d, slugRedirects: _s, relationshipTypes: _t, revisions: _r, templates: _p, maps: _m1, mapFolders: _m2, mapMarkerCategories: _m3, mapMarkers: _m4, roles: _r2, ...rest } = structuredClone(data) as LedgerData & Obj;
	return {
		...rest,
		version: 7,
		// account types, roles and the note each upgrade writes came with version 19
		users: rest.users.map((u) => strip(u as never, 'accountType', 'roleIds')),
		auditLog: rest.auditLog.filter((a) => a.action !== 'account.type-migrated'),
		campaigns: rest.campaigns.map((c) => strip(c as never, 'worldId')),
		entries: rest.entries.map((e) => ({ ...strip(e as never, 'worldId', 'slug', 'directoryId', 'parentId', 'order'), campaignId: own(e) })),
		relations: rest.relations.map((r) => ({ ...strip(r as never, 'worldId', 'typeId', 'description', 'metadata'), campaignId: own(r) })),
		properties: rest.properties.map((p) => ({ ...strip(p as never, 'worldId'), campaignId: own(p) })),
		timelineEras: rest.timelineEras.map((x) => ({ ...strip(x as never, 'worldId'), campaignId: own(x) })),
		timelineElements: rest.timelineElements.map((x) => ({ ...strip(x as never, 'worldId'), campaignId: own(x) })),
		reminders: rest.reminders.map((r) => strip(r as never, 'worldId'))
	};
}

/** Data version 8: the current data without what version 9 added. */
export function toV8(data: LedgerData): Obj {
	const { relationshipTypes: _t, revisions: _r, templates: _p, maps: _m1, mapFolders: _m2, mapMarkerCategories: _m3, mapMarkers: _m4, roles: _r2, ...rest } = structuredClone(data) as LedgerData & Obj;
	return {
		...rest,
		version: 8,
		relations: rest.relations.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !['typeId', 'description', 'metadata'].includes(k))))
	};
}
