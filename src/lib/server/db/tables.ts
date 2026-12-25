import type { LedgerData } from '#lib/types';

// How each LedgerData collection maps onto a PostgreSQL table.
//
// `rows` turns the in-memory collection into table rows (projection columns
// plus the full object in `doc`), `position` keeps array order, which the app
// uses for display order. Loading reads `doc` back in position order, so a
// round trip returns the same objects. In most tables position is the array
// index; in the history tables (stableOrder) it is a stable sort key with
// gaps, so only the rows that changed are written.
//
// campaign_members is derived: it is written from campaigns[].members (so
// accounts, sign-in and authorization can join on it) but never read back;
// the campaign's own doc stays the source the app uses.

export type Row = Record<string, unknown>;

export interface TableSpec {
	table: string;
	/** primary key columns */
	key: string[];
	/** LedgerData field it stores, or null for a derived table */
	field: keyof Omit<LedgerData, 'version'> | null;
	rows(data: LedgerData): Row[];
	/**
	 * `position` is a stable sort key, not the array index: a row keeps the
	 * position it was saved with while it stays in the same order, so removing
	 * the oldest rows (pruning) or appending one rewrites nothing else. See
	 * stablePositions in ./ledger. Only for append-mostly history tables.
	 */
	stableOrder?: boolean;
	/** The row key (as keyOf gives it) of one object of `field`; primary tables only. */
	docKey?: (o: never) => string;
	/** The row of one object of `field` at `position`, as `rows` would give it; primary tables only. */
	rowOf?: (o: never, position: number) => Row;
}

type Obj = Record<string, unknown>;
const list = <T>(v: T[] | undefined): T[] => v ?? [];

function primary(table: string, field: TableSpec['field'] & string, key: string[], cols: (o: Obj) => Row): TableSpec {
	return {
		table,
		key,
		field,
		rows: (data) => list((data as unknown as Record<string, Obj[]>)[field]).map((o, i) => ({ ...cols(o), position: i, doc: o })),
		rowOf: (o: Obj, position: number) => ({ ...cols(o), position, doc: o }),
		docKey: (o: Obj) => {
			const c = cols(o);
			return key.map((k) => String(c[k])).join('\u0000');
		}
	};
}

const str = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v));

/** Parents before children, so the order also reads naturally in reports. */
export const TABLES: TableSpec[] = [
	primary('users', 'users', ['id'], (o) => ({
		id: o.id,
		name: o.name ?? '',
		handle: o.handle ?? '',
		email: str(o.email),
		status: o.status ?? 'pending',
		account_type: o.accountType ?? 'standard_user'
	})),
	// ---- roles (schema 0010, data version 19) ----
	primary('roles', 'roles', ['id'], (o) => ({ id: o.id, name: o.name ?? '', rank: o.position })),
	// ---- accounts (schema 0004, data version 10) ----
	primary('user_credentials', 'credentials', ['user_id'], (o) => ({ user_id: o.userId })),
	primary('invitations', 'invitations', ['id'], (o) => ({
		id: o.id,
		user_id: o.userId,
		purpose: o.purpose,
		token_hash: o.tokenHash,
		expires_at: o.expiresAt,
		used_at: str(o.usedAt),
		revoked_at: str(o.revokedAt)
	})),
	primary('auth_sessions', 'sessions', ['id'], (o) => ({ id: o.id, user_id: o.userId, expires_at: o.expiresAt })),
	{
		...primary('audit_log', 'auditLog', ['id'], (o) => ({ id: o.id, at: o.at, actor_id: str(o.actorId), actor_role: str(o.actorRole), action: o.action, target_id: str(o.targetId) })),
		stableOrder: true
	},
	// ---- account security (schema 0007, data version 14) ----
	primary('user_mfa', 'mfa', ['user_id'], (o) => ({ user_id: o.userId, enabled_at: o.enabledAt })),
	primary('auth_throttles', 'authThrottles', ['key'], (o) => ({ key: o.key, last_at: o.lastAt, locked_until: str(o.lockedUntil) })),
	primary('security_settings', 'securitySettings', ['id'], (o) => ({ id: o.id })),
	primary('worlds', 'worlds', ['id'], (o) => ({ id: o.id, slug: o.slug, name: o.name ?? '', archived_at: str(o.archivedAt) })),
	{
		table: 'world_members',
		key: ['world_id', 'user_id'],
		field: null,
		rows: (data) => list(data.worlds).flatMap((w) => list(w.members).map((m, i) => ({ world_id: w.id, user_id: m.userId, role: m.role, position: i })))
	},
	primary('campaigns', 'campaigns', ['id'], (o) => ({ id: o.id, world_id: o.worldId, slug: o.slug, name: o.name ?? '' })),
	{
		table: 'campaign_members',
		key: ['campaign_id', 'user_id'],
		field: null,
		rows: (data) =>
			data.campaigns.flatMap((c) => list(c.members).map((m, i) => ({ campaign_id: c.id, user_id: m.userId, role: m.role, position: i })))
	},
	primary('directories', 'directories', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		parent_id: str(o.parentId),
		slug: o.slug,
		archived_at: str(o.archivedAt)
	})),
	primary('page_templates', 'templates', ['id'], (o) => ({ id: o.id, world_id: o.worldId, kind: o.kind, name: o.name ?? '', archived_at: str(o.archivedAt) })),
	primary('entries', 'entries', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		slug: o.slug,
		directory_id: str(o.directoryId),
		parent_id: str(o.parentId),
		template_id: str(o.templateId),
		kind: o.kind,
		name: o.name ?? '',
		visibility: o.visibility,
		deleted_at: str(o.deletedAt)
	})),
	primary('slug_redirects', 'slugRedirects', ['world_id', 'type', 'slug'], (o) => ({ world_id: o.worldId, type: o.type, slug: o.slug, target_id: o.targetId })),
	primary('entry_places', 'entryPlaces', ['entry_id', 'location_id'], (o) => ({ entry_id: o.entryId, location_id: o.locationId })),
	primary('gm_notes', 'gmNotes', ['entry_id'], (o) => ({ entry_id: o.entryId })),
	{
		...primary('bookmarks', 'bookmarks', ['user_id', 'entry_id'], () => ({})),
		rowOf: undefined, // rows need the campaign's world (below)
		rows: (data) => {
			const world = new Map(data.campaigns.map((c) => [c.id, c.worldId]));
			return list(data.bookmarks).map((o, i) => ({ user_id: o.userId, campaign_id: o.campaignId, world_id: world.get(o.campaignId) ?? null, entry_id: o.entryId, position: i, doc: o }));
		},
		docKey: (o: { userId: string; entryId: string }) => `${o.userId}\u0000${o.entryId}`
	},
	primary('relationship_types', 'relationshipTypes', ['id'], (o) => ({ id: o.id, world_id: o.worldId, name: o.name ?? '', archived_at: str(o.archivedAt) })),
	{
		...primary('revisions', 'revisions', ['id'], (o) => ({ id: o.id, world_id: o.worldId, entry_id: o.entryId, number: o.number, created_at: o.createdAt })),
		stableOrder: true
	},
	primary('campaign_themes', 'themes', ['campaign_id'], (o) => ({ campaign_id: o.campaignId })),
	primary('relations', 'relations', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		from_id: o.fromId,
		to_id: o.toId,
		type_id: str(o.typeId),
		visibility: o.visibility
	})),
	primary('property_kits', 'propertyKits', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId })),
	primary('entry_properties', 'properties', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		entry_id: o.entryId,
		visibility: o.visibility
	})),
	primary('reminders', 'reminders', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: o.campaignId,
		calendar_id: o.calendarId,
		entry_id: str(o.entryId),
		visibility: o.visibility
	})),
	primary('timeline_eras', 'timelineEras', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		timeline_id: o.timelineId,
		visibility: o.visibility
	})),
	primary('timeline_elements', 'timelineElements', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		timeline_id: o.timelineId,
		era_id: str(o.eraId),
		entry_id: str(o.entryId),
		visibility: o.visibility
	})),
	primary('webhooks', 'webhooks', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, enabled: !!o.enabled })),
	primary('webhook_deliveries', 'webhookDeliveries', ['id'], (o) => ({
		id: o.id,
		campaign_id: o.campaignId,
		webhook_id: o.webhookId,
		state: o.state,
		next_attempt_at: str(o.nextAttemptAt)
	})),
	// ---- world maps (schema 0006, data version 13) ----
	primary('map_folders', 'mapFolders', ['id'], (o) => ({ id: o.id, world_id: o.worldId, parent_id: str(o.parentId), name: o.name ?? '' })),
	primary('maps', 'maps', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		folder_id: str(o.folderId),
		kind: o.kind,
		name: o.name ?? '',
		visibility: o.visibility,
		archived_at: str(o.archivedAt)
	})),
	primary('map_marker_categories', 'mapMarkerCategories', ['id'], (o) => ({ id: o.id, world_id: o.worldId, name: o.name ?? '' })),
	primary('map_markers', 'mapMarkers', ['id'], (o) => ({
		id: o.id,
		world_id: o.worldId,
		campaign_id: str(o.campaignId),
		map_id: o.mapId,
		entry_id: str(o.entryId),
		category_id: str(o.categoryId),
		visibility: o.visibility
	})),
	// ---- data import (schema 0009, data version 17) ----
	primary('import_runs', 'imports', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, started_at: o.startedAt, status: o.status })),
	primary('import_presets', 'importPresets', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, name: o.name ?? '' }))
];

export const keyOf = (spec: TableSpec, row: Row) => spec.key.map((k) => String(row[k])).join('\u0000');

/** Ledger fields a derived table is built from: a change to any of them rewrites it. */
export const SOURCES: Record<string, (keyof LedgerData)[]> = {
	world_members: ['worlds'],
	campaign_members: ['campaigns'],
	bookmarks: ['bookmarks', 'campaigns']
};
