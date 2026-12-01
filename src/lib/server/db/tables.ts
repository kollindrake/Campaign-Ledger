import type { LedgerData } from '#lib/types';

// How each LedgerData collection maps onto a PostgreSQL table.
//
// `rows` turns the in-memory collection into table rows (projection columns
// plus the full object in `doc`), `position` keeps array order, which the app
// uses for display order. Loading reads `doc` back in position order, so a
// round trip returns the same objects.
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
}

type Obj = Record<string, unknown>;
const list = <T>(v: T[] | undefined): T[] => v ?? [];

function primary(table: string, field: TableSpec['field'] & string, key: string[], cols: (o: Obj) => Row): TableSpec {
	return {
		table,
		key,
		field,
		rows: (data) => list((data as unknown as Record<string, Obj[]>)[field]).map((o, i) => ({ ...cols(o), position: i, doc: o }))
	};
}

const str = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v));

/** Parents before children, so the order also reads naturally in reports. */
export const TABLES: TableSpec[] = [
	primary('users', 'users', ['id'], (o) => ({ id: o.id, name: o.name ?? '', handle: o.handle ?? '' })),
	primary('campaigns', 'campaigns', ['id'], (o) => ({ id: o.id, slug: o.slug, name: o.name ?? '' })),
	{
		table: 'campaign_members',
		key: ['campaign_id', 'user_id'],
		field: null,
		rows: (data) =>
			data.campaigns.flatMap((c) => list(c.members).map((m, i) => ({ campaign_id: c.id, user_id: m.userId, role: m.role, position: i })))
	},
	primary('entries', 'entries', ['id'], (o) => ({
		id: o.id,
		campaign_id: o.campaignId,
		kind: o.kind,
		name: o.name ?? '',
		visibility: o.visibility,
		deleted_at: str(o.deletedAt)
	})),
	primary('entry_places', 'entryPlaces', ['entry_id', 'location_id'], (o) => ({ entry_id: o.entryId, location_id: o.locationId })),
	primary('gm_notes', 'gmNotes', ['entry_id'], (o) => ({ entry_id: o.entryId })),
	primary('bookmarks', 'bookmarks', ['user_id', 'entry_id'], (o) => ({ user_id: o.userId, campaign_id: o.campaignId, entry_id: o.entryId })),
	primary('campaign_themes', 'themes', ['campaign_id'], (o) => ({ campaign_id: o.campaignId })),
	primary('relations', 'relations', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, from_id: o.fromId, to_id: o.toId, visibility: o.visibility })),
	primary('property_kits', 'propertyKits', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId })),
	primary('entry_properties', 'properties', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, entry_id: o.entryId, visibility: o.visibility })),
	primary('reminders', 'reminders', ['id'], (o) => ({
		id: o.id,
		campaign_id: o.campaignId,
		calendar_id: o.calendarId,
		entry_id: str(o.entryId),
		visibility: o.visibility
	})),
	primary('timeline_eras', 'timelineEras', ['id'], (o) => ({ id: o.id, campaign_id: o.campaignId, timeline_id: o.timelineId, visibility: o.visibility })),
	primary('timeline_elements', 'timelineElements', ['id'], (o) => ({
		id: o.id,
		campaign_id: o.campaignId,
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
	}))
];

export const keyOf = (spec: TableSpec, row: Row) => spec.key.map((k) => String(row[k])).join('\u0000');
