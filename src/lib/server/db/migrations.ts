import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// PostgreSQL schema migrations (DDL). These are separate from the ledger
// *data* version (#lib/server/migrations, CURRENT_VERSION), which reshapes the
// stored objects. See docs/production/architecture.md.
//
// Rules:
// - Never edit a migration that has shipped; add a new one.
// - Each migration runs in a transaction. Kysely's Migrator takes a lock on
//   its lock table first, so two containers starting at once cannot run
//   migrations concurrently.
// - Every table keeps the full domain object in `doc` (jsonb). The other
//   columns are projections of it used for keys, constraints and indexes, and
//   are rewritten from the object on every save, so they never drift.
// - Foreign keys are DEFERRABLE INITIALLY DEFERRED: one save writes a whole
//   consistent change set, and rows inside it may arrive in any order.
// - Campaign isolation is a database rule: rows that point at entries carry
//   campaign_id and reference entries(campaign_id, id), so a relation,
//   property, reminder or timeline row can never point into another campaign.

const deferred = 'deferrable initially deferred';

async function exec(db: Kysely<unknown>, text: string) {
	await sql.raw(text).execute(db);
}

const m0001: Migration = {
	async up(db) {
		await exec(
			db,
			`
create table ledger_meta (
	key text primary key,
	value jsonb not null,
	updated_at timestamptz not null default now()
);

create table users (
	id text primary key,
	name text not null,
	handle text not null,
	position integer not null,
	doc jsonb not null
);

create table campaigns (
	id text primary key,
	slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
	name text not null,
	position integer not null,
	doc jsonb not null
);

create table campaign_members (
	campaign_id text not null references campaigns(id) on delete cascade ${deferred},
	user_id text not null references users(id) on delete cascade ${deferred},
	role text not null check (role in ('gm', 'player')),
	position integer not null,
	primary key (campaign_id, user_id)
);
create index campaign_members_user on campaign_members(user_id);

create table entries (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	kind text not null,
	name text not null,
	visibility text not null check (visibility in ('members', 'gm')),
	deleted_at timestamptz,
	position integer not null,
	doc jsonb not null,
	unique (campaign_id, id)
);
create index entries_campaign_kind on entries(campaign_id, kind) where deleted_at is null;

create table entry_places (
	entry_id text not null references entries(id) ${deferred},
	location_id text not null references entries(id) ${deferred},
	position integer not null,
	doc jsonb not null,
	primary key (entry_id, location_id)
);

create table gm_notes (
	entry_id text primary key references entries(id) ${deferred},
	position integer not null,
	doc jsonb not null
);

create table bookmarks (
	user_id text not null references users(id) ${deferred},
	campaign_id text not null references campaigns(id) ${deferred},
	entry_id text not null,
	position integer not null,
	doc jsonb not null,
	primary key (user_id, entry_id),
	foreign key (campaign_id, entry_id) references entries(campaign_id, id) ${deferred}
);

create table campaign_themes (
	campaign_id text primary key references campaigns(id) ${deferred},
	position integer not null,
	doc jsonb not null
);

create table relations (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	from_id text not null,
	to_id text not null,
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (campaign_id, from_id) references entries(campaign_id, id) ${deferred},
	foreign key (campaign_id, to_id) references entries(campaign_id, id) ${deferred}
);
create index relations_campaign on relations(campaign_id);

create table property_kits (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	position integer not null,
	doc jsonb not null
);

create table entry_properties (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	entry_id text not null,
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (campaign_id, entry_id) references entries(campaign_id, id) ${deferred}
);
create index entry_properties_entry on entry_properties(entry_id);

create table reminders (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	calendar_id text not null,
	entry_id text,
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (campaign_id, calendar_id) references entries(campaign_id, id) ${deferred},
	foreign key (campaign_id, entry_id) references entries(campaign_id, id) ${deferred}
);
create index reminders_calendar on reminders(calendar_id);

create table timeline_eras (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	timeline_id text not null,
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (campaign_id, timeline_id) references entries(campaign_id, id) ${deferred}
);

create table timeline_elements (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	timeline_id text not null,
	era_id text references timeline_eras(id) ${deferred},
	entry_id text,
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (campaign_id, timeline_id) references entries(campaign_id, id) ${deferred},
	foreign key (campaign_id, entry_id) references entries(campaign_id, id) ${deferred}
);
create index timeline_elements_timeline on timeline_elements(timeline_id);

create table webhooks (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	enabled boolean not null,
	position integer not null,
	doc jsonb not null
);

create table webhook_deliveries (
	id text primary key,
	campaign_id text not null references campaigns(id) ${deferred},
	webhook_id text not null references webhooks(id) ${deferred},
	state text not null check (state in ('pending', 'success', 'failed')),
	next_attempt_at timestamptz,
	position integer not null,
	doc jsonb not null
);
create index webhook_deliveries_due on webhook_deliveries(next_attempt_at) where state = 'pending';
`
		);
	},
	async down(db) {
		await exec(
			db,
			`drop table if exists webhook_deliveries, webhooks, timeline_elements, timeline_eras, reminders, entry_properties, property_kits, relations, campaign_themes, bookmarks, gm_notes, entry_places, entries, campaign_members, campaigns, users, ledger_meta cascade;`
		);
	}
};

/** In code rather than files, so the bundled server and CLI carry them. Names sort in order. */
export const schemaMigrations: Record<string, Migration> = {
	'0001_ledger_tables': m0001
};
