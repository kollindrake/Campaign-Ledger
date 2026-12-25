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

// 0002: worlds (data version 8). The hard isolation boundary moves from the
// campaign to the world: rows that point at entries reference
// entries(world_id, id), and a row's campaign must belong to its world
// (world_id, campaign_id) -> campaigns(world_id, id). campaign_id becomes
// optional on content (null = shared by the whole world).
//
// Existing rows are back-filled here (one world per campaign, w-<slug>, the
// same ids the data upgrade uses), so every constraint holds the moment this
// migration commits. The data upgrade that follows (upgradeStoredData) then
// rewrites every object with its full world fields, slugs and directories.
const m0002: Migration = {
	async up(db) {
		await exec(
			db,
			`
-- run each constraint check as it happens, so the ALTERs below never meet
-- deferred checks still pending from the UPDATEs before them
set constraints all immediate;

create table worlds (
	id text primary key,
	slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
	name text not null,
	archived_at timestamptz,
	position integer not null,
	doc jsonb not null
);

insert into worlds (id, slug, name, position, doc)
select 'w-' || slug, slug, name, position,
	jsonb_build_object('id', 'w-' || slug, 'slug', slug, 'name', name, 'summary', '', 'members', '[]'::jsonb, 'createdAt', now(), 'updatedAt', now(), 'archivedAt', null)
from campaigns;

create table world_members (
	world_id text not null references worlds(id) on delete cascade ${deferred},
	user_id text not null references users(id) on delete cascade ${deferred},
	role text not null check (role in ('owner', 'gm', 'member')),
	position integer not null,
	primary key (world_id, user_id)
);
create index world_members_user on world_members(user_id);

alter table campaigns add column world_id text references worlds(id) ${deferred};
update campaigns set world_id = 'w-' || slug;
alter table campaigns alter column world_id set not null;
alter table campaigns add constraint campaigns_world_id_id_key unique (world_id, id);
create index campaigns_world on campaigns(world_id);

create table directories (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	parent_id text,
	slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
	visibility text not null check (visibility in ('members', 'gm')),
	archived_at timestamptz,
	position integer not null,
	doc jsonb not null,
	unique (world_id, id),
	foreign key (world_id, parent_id) references directories(world_id, id) ${deferred},
	constraint directories_world_slug unique (world_id, slug) ${deferred},
	check (parent_id is null or parent_id <> id)
);

-- entries: world, optional campaign, slug, directory, parent page
alter table entries add column world_id text;
update entries e set world_id = c.world_id from campaigns c where c.id = e.campaign_id;
alter table entries alter column world_id set not null;
alter table entries add constraint entries_world_id_fkey foreign key (world_id) references worlds(id) ${deferred};
alter table entries add constraint entries_world_id_id_key unique (world_id, id);
alter table entries alter column campaign_id drop not null;
alter table entries add column slug text;
update entries set slug = id;
alter table entries alter column slug set not null;
alter table entries add constraint entries_world_slug unique (world_id, slug) ${deferred};
alter table entries add column directory_id text;
alter table entries add column parent_id text;
alter table entries add constraint entries_campaign_in_world foreign key (world_id, campaign_id) references campaigns(world_id, id) ${deferred};
alter table entries add constraint entries_directory_in_world foreign key (world_id, directory_id) references directories(world_id, id) ${deferred};
alter table entries add constraint entries_parent_in_world foreign key (world_id, parent_id) references entries(world_id, id) ${deferred};
alter table entries add constraint entries_not_own_parent check (parent_id is null or parent_id <> id);
create index entries_world_kind on entries(world_id, kind) where deleted_at is null;
create index entries_directory on entries(directory_id);
create index entries_parent on entries(parent_id) where parent_id is not null;

create table slug_redirects (
	world_id text not null references worlds(id) ${deferred},
	type text not null check (type in ('page', 'directory')),
	slug text not null,
	target_id text not null,
	position integer not null,
	doc jsonb not null,
	primary key (world_id, type, slug)
);
create index slug_redirects_target on slug_redirects(target_id);
`
		);
		// Content tables: add world_id, back-fill it from the campaign, and point
		// entry references at (world_id, id) instead of (campaign_id, id).
		const content: { table: string; optionalCampaign: boolean; refs: string[] }[] = [
			{ table: 'relations', optionalCampaign: true, refs: ['from_id', 'to_id'] },
			{ table: 'entry_properties', optionalCampaign: true, refs: ['entry_id'] },
			{ table: 'timeline_eras', optionalCampaign: true, refs: ['timeline_id'] },
			{ table: 'timeline_elements', optionalCampaign: true, refs: ['timeline_id', 'entry_id'] },
			{ table: 'reminders', optionalCampaign: false, refs: ['calendar_id', 'entry_id'] },
			{ table: 'bookmarks', optionalCampaign: false, refs: ['entry_id'] }
		];
		for (const t of content) {
			const parts = [
				`alter table ${t.table} add column world_id text`,
				`update ${t.table} x set world_id = c.world_id from campaigns c where c.id = x.campaign_id`,
				`alter table ${t.table} alter column world_id set not null`,
				`alter table ${t.table} add constraint ${t.table}_world_id_fkey foreign key (world_id) references worlds(id) ${deferred}`,
				`alter table ${t.table} add constraint ${t.table}_campaign_in_world foreign key (world_id, campaign_id) references campaigns(world_id, id) ${deferred}`,
				...t.refs.flatMap((col) => [
					`alter table ${t.table} drop constraint ${t.table}_campaign_id_${col}_fkey`,
					`alter table ${t.table} add constraint ${t.table}_${col}_in_world foreign key (world_id, ${col}) references entries(world_id, id) ${deferred}`
				]),
				`create index ${t.table}_world on ${t.table}(world_id)`
			];
			if (t.optionalCampaign) parts.push(`alter table ${t.table} alter column campaign_id drop not null`);
			await exec(db, parts.join(';\n') + ';');
		}
		// nothing references entries(campaign_id, id) any more
		await exec(db, `alter table entries drop constraint entries_campaign_id_id_key;`);
	},
	async down() {
		// Data version 8 rows cannot be represented in the 0001 schema (world-level
		// content has no campaign). Roll back by restoring a backup or importing an
		// export-json file taken before the upgrade.
		throw new Error('0002_worlds cannot be reverted in place; restore a backup taken before the upgrade.');
	}
};

// Phase 3 (data version 9): relationship types (relations may point at a type
// of their own world; the type's fields live in its doc), page templates and
// page revisions.
const m0003: Migration = {
	async up(db) {
		await exec(
			db,
			`
set constraints all immediate;

create table relationship_types (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	name text not null,
	archived_at timestamptz,
	position integer not null,
	doc jsonb not null,
	unique (world_id, id)
);
create index relationship_types_world on relationship_types(world_id);

alter table relations add column type_id text;
alter table relations add constraint relations_type_in_world foreign key (world_id, type_id) references relationship_types(world_id, id) ${deferred};
create index relations_type on relations(type_id) where type_id is not null;

create table page_templates (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	kind text not null,
	name text not null,
	archived_at timestamptz,
	position integer not null,
	doc jsonb not null,
	unique (world_id, id)
);
create index page_templates_world on page_templates(world_id);

alter table entries add column template_id text;
alter table entries add constraint entries_template_in_world foreign key (world_id, template_id) references page_templates(world_id, id) ${deferred};
create index entries_template on entries(template_id) where template_id is not null;

create table revisions (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	entry_id text not null,
	number integer not null,
	created_at timestamptz not null,
	position integer not null,
	doc jsonb not null,
	unique (entry_id, number),
	foreign key (world_id, entry_id) references entries(world_id, id) on delete cascade ${deferred}
);
`
		);
	},
	async down(db) {
		await exec(db, `drop table revisions; alter table entries drop column template_id; drop table page_templates; alter table relations drop column type_id; drop table relationship_types;`);
	}
};

// Accounts and sign-in (data version 10). Password hashes, invitation and
// session tokens are each in their own table, never in users.doc, and tokens
// are stored only as SHA-256 hashes. Usernames are unique case-insensitively
// in the app (data version 10 makes them lowercase and unique); emails are
// unique here too. Sessions and invitations go with their account.
const m0004: Migration = {
	async up(db) {
		await exec(
			db,
			`
set constraints all immediate;

alter table users add column email text;
alter table users add column status text not null default 'pending' check (status in ('pending', 'active', 'disabled'));
alter table users add column system_role text not null default 'player' check (system_role in ('admin', 'player'));
create unique index users_email_unique on users(lower(email)) where email is not null;
create index users_handle_lower on users(lower(handle));

create table user_credentials (
	user_id text primary key references users(id) on delete cascade ${deferred},
	position integer not null,
	doc jsonb not null
);

create table invitations (
	id text primary key,
	user_id text not null references users(id) on delete cascade ${deferred},
	purpose text not null check (purpose in ('activate', 'reset')),
	token_hash text not null unique,
	expires_at timestamptz not null,
	used_at timestamptz,
	revoked_at timestamptz,
	position integer not null,
	doc jsonb not null
);
create index invitations_user on invitations(user_id);

create table auth_sessions (
	id text primary key,
	user_id text not null references users(id) on delete cascade ${deferred},
	expires_at timestamptz not null,
	position integer not null,
	doc jsonb not null
);
create index auth_sessions_user on auth_sessions(user_id);

-- no foreign keys: the log outlives deleted accounts
create table audit_log (
	id text primary key,
	at timestamptz not null,
	actor_id text,
	action text not null,
	target_id text,
	position integer not null,
	doc jsonb not null
);
create index audit_log_at on audit_log(at);
`
		);
	},
	async down(db) {
		await exec(
			db,
			`drop table audit_log; drop table auth_sessions; drop table invitations; drop table user_credentials; drop index users_handle_lower; drop index users_email_unique; alter table users drop column system_role; alter table users drop column status; alter table users drop column email;`
		);
	}
};

// Game Master roles (data version 11): 'admin' becomes 'game_master' and
// 'assistant_game_master' is allowed. The users rows are relabelled here so
// the new check holds; the web app's data upgrade then rewrites each doc to
// match. Audit entries gain the actor's role at the time (actor_role).
const m0005: Migration = {
	async up(db) {
		await exec(
			db,
			`
alter table users drop constraint users_system_role_check;
update users set system_role = 'game_master' where system_role = 'admin';
alter table users add constraint users_system_role_check check (system_role in ('game_master', 'assistant_game_master', 'player'));
alter table audit_log add column actor_role text check (actor_role in ('game_master', 'assistant_game_master', 'player'));
`
		);
	},
	async down(db) {
		await exec(
			db,
			`
alter table audit_log drop column actor_role;
alter table users drop constraint users_system_role_check;
update users set system_role = 'admin' where system_role = 'game_master';
update users set system_role = 'player' where system_role = 'assistant_game_master';
alter table users add constraint users_system_role_check check (system_role in ('admin', 'player'));
`
		);
	}
};

// World maps (data version 13). Maps, map categories (folders) and marker
// categories belong to a world; markers belong to a map and may link to an
// entry of the same world (and, for a campaign row, the same campaign).
// Deleting a map deletes its markers.
const m0006: Migration = {
	async up(db) {
		await exec(
			db,
			`
create table map_folders (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	parent_id text references map_folders(id) ${deferred},
	name text not null,
	position integer not null,
	doc jsonb not null
);
create index map_folders_world on map_folders(world_id);

create table maps (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	campaign_id text references campaigns(id) ${deferred},
	folder_id text references map_folders(id) ${deferred},
	kind text not null check (kind in ('world', 'region', 'settlement', 'interior', 'dungeon', 'hex')),
	name text not null,
	visibility text not null check (visibility in ('members', 'gm')),
	archived_at timestamptz,
	position integer not null,
	doc jsonb not null
);
create index maps_world on maps(world_id);

create table map_marker_categories (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	name text not null,
	position integer not null,
	doc jsonb not null
);
create index map_marker_categories_world on map_marker_categories(world_id);

create table map_markers (
	id text primary key,
	world_id text not null references worlds(id) ${deferred},
	campaign_id text references campaigns(id) ${deferred},
	map_id text not null references maps(id) on delete cascade ${deferred},
	entry_id text,
	category_id text references map_marker_categories(id) ${deferred},
	visibility text not null check (visibility in ('members', 'gm')),
	position integer not null,
	doc jsonb not null,
	foreign key (world_id, entry_id) references entries(world_id, id) ${deferred}
);
create index map_markers_map on map_markers(map_id);
create index map_markers_entry on map_markers(entry_id) where entry_id is not null;
`
		);
	},
	async down(db) {
		await exec(db, `drop table map_markers; drop table map_marker_categories; drop table maps; drop table map_folders;`);
	}
};

// Account security (data version 14): authenticator two-factor enrolments
// (the secret is encrypted in the doc, recovery codes are hashes), persistent
// sign-in throttles (failure counters with temporary locks, so a restart
// doesn't reset them) and the security settings row.
const m0007: Migration = {
	async up(db) {
		await exec(
			db,
			`
create table user_mfa (
	user_id text primary key references users(id) on delete cascade ${deferred},
	enabled_at timestamptz not null,
	position integer not null,
	doc jsonb not null
);

-- no foreign key: "acct:<user id>" or "ip:<address>"
create table auth_throttles (
	key text primary key check (key ~ '^(acct|ip):'),
	last_at timestamptz not null,
	locked_until timestamptz,
	position integer not null,
	doc jsonb not null
);

create table security_settings (
	id text primary key check (id = 'security'),
	position integer not null,
	doc jsonb not null
);
`
		);
	},
	async down(db) {
		await exec(db, `drop table security_settings; drop table auth_throttles; drop table user_mfa;`);
	}
};

// The Campaign Owner (data version 15): a fourth role above Game Master,
// at most one per installation (a partial unique index), and the suspended
// status. The web app's data upgrade picks the owner and rewrites the docs.
const m0008: Migration = {
	async up(db) {
		await exec(
			db,
			`
alter table users drop constraint users_system_role_check;
alter table users add constraint users_system_role_check check (system_role in ('campaign_owner', 'game_master', 'assistant_game_master', 'player'));
create unique index users_one_owner on users ((true)) where system_role = 'campaign_owner';
alter table users drop constraint users_status_check;
alter table users add constraint users_status_check check (status in ('pending', 'active', 'suspended', 'disabled'));
alter table audit_log drop constraint audit_log_actor_role_check;
alter table audit_log add constraint audit_log_actor_role_check check (actor_role in ('campaign_owner', 'game_master', 'assistant_game_master', 'player'));
`
		);
	},
	async down(db) {
		await exec(
			db,
			`
update users set system_role = 'game_master' where system_role = 'campaign_owner';
update users set status = 'disabled' where status = 'suspended';
update audit_log set actor_role = 'game_master' where actor_role = 'campaign_owner';
drop index users_one_owner;
alter table users drop constraint users_system_role_check;
alter table users add constraint users_system_role_check check (system_role in ('game_master', 'assistant_game_master', 'player'));
alter table users drop constraint users_status_check;
alter table users add constraint users_status_check check (status in ('pending', 'active', 'disabled'));
alter table audit_log drop constraint audit_log_actor_role_check;
alter table audit_log add constraint audit_log_actor_role_check check (actor_role in ('game_master', 'assistant_game_master', 'player'));
`
		);
	}
};

// Data import (data version 17): one row per committed import (what it
// created and changed, with the previous values a rollback restores) and
// saved field-mapping presets. Both belong to a campaign. Entries an import
// created are not referenced by foreign key: a rollback or a later delete
// must never be blocked by the history row.
const m0009: Migration = {
	async up(db) {
		await exec(
			db,
			`
create table import_runs (
	id text primary key,
	campaign_id text not null references campaigns(id) on delete cascade ${deferred},
	started_at timestamptz not null,
	status text not null check (status in ('completed', 'completed-with-errors', 'failed', 'rolled-back', 'partly-rolled-back')),
	position integer not null,
	doc jsonb not null
);
create index import_runs_campaign on import_runs (campaign_id, started_at);

create table import_presets (
	id text primary key,
	campaign_id text not null references campaigns(id) on delete cascade ${deferred},
	name text not null,
	position integer not null,
	doc jsonb not null
);
`
		);
	},
	async down(db) {
		await exec(db, `drop table import_presets; drop table import_runs;`);
	}
};

// Account types and roles (data version 19): the four roles on an account
// become three account types, assignable roles get a table, and directories
// lose their players/GM-only column (each one's permissions are in its doc).
// The old campaign_owner is the Master User; everyone else starts as a
// Standard User here and the web app's data upgrade, which knows what each
// account could do, assigns the matching roles. The audit log keeps the role
// names it was written with.
const m0010: Migration = {
	async up(db) {
		await exec(
			db,
			`
drop index users_one_owner;
alter table users drop constraint users_system_role_check;
alter table users rename column system_role to account_type;
alter table users alter column account_type set default 'standard_user';
update users set account_type = case account_type when 'campaign_owner' then 'master_user' else 'standard_user' end;
alter table users add constraint users_account_type_check check (account_type in ('master_user', 'operator_user', 'standard_user'));
create unique index users_one_master on users ((true)) where account_type = 'master_user';
alter table audit_log drop constraint audit_log_actor_role_check;
alter table audit_log add constraint audit_log_actor_role_check check (actor_role in ('master_user', 'operator_user', 'standard_user', 'campaign_owner', 'game_master', 'assistant_game_master', 'player'));
alter table directories drop column visibility;
create table roles (
	id text primary key,
	name text not null,
	rank integer not null check (rank >= 0),
	position integer not null,
	doc jsonb not null
);
`
		);
	},
	// For a schema rollback only: the previous app version also needs data from before the upgrade (restore the backup).
	async down(db) {
		await exec(
			db,
			`
drop table roles;
alter table directories add column visibility text not null default 'gm' check (visibility in ('members', 'gm'));
alter table directories alter column visibility drop default;
update audit_log set actor_role = case actor_role when 'master_user' then 'campaign_owner' when 'operator_user' then 'game_master' else 'player' end where actor_role in ('master_user', 'operator_user', 'standard_user');
alter table audit_log drop constraint audit_log_actor_role_check;
alter table audit_log add constraint audit_log_actor_role_check check (actor_role in ('campaign_owner', 'game_master', 'assistant_game_master', 'player'));
drop index users_one_master;
alter table users drop constraint users_account_type_check;
update users set account_type = case account_type when 'master_user' then 'campaign_owner' when 'operator_user' then 'game_master' else 'player' end;
alter table users alter column account_type set default 'player';
alter table users rename column account_type to system_role;
alter table users add constraint users_system_role_check check (system_role in ('campaign_owner', 'game_master', 'assistant_game_master', 'player'));
create unique index users_one_owner on users ((true)) where system_role = 'campaign_owner';
`
		);
	}
};

/** In code rather than files, so the bundled server and CLI carry them. Names sort in order. */
export const schemaMigrations: Record<string, Migration> = {
	'0001_ledger_tables': m0001,
	'0002_worlds': m0002,
	'0003_knowledge': m0003,
	'0004_accounts': m0004,
	'0005_gm_roles': m0005,
	'0006_maps': m0006,
	'0007_account_security': m0007,
	'0008_campaign_owner': m0008,
	'0009_data_import': m0009,
	'0010_accounts_and_roles': m0010
};
