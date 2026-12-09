# Production architecture

Decisions behind the production path. Newest decisions are added at the end of each section; nothing is rewritten silently.

## Versions

Three independent version numbers:

| Version | Where | Changes when |
| --- | --- | --- |
| Application (semver, `package.json`) | `0.1.0` today | Each approved release. Before 1.0, a minor bump may need a data migration; release notes say so. |
| Data version (`CURRENT_VERSION`, `src/lib/server/migrations.ts`) | `7` | The shape of stored objects changes. Same steps for the JSON file and PostgreSQL. |
| Schema migrations (`src/lib/server/db/migrations.ts`) | `0001_ledger_tables` | PostgreSQL tables, columns, constraints or indexes change. |

The Foundry bridge contract will get its own `schemaVersion` (brief section 8.4).

## Storage: PostgreSQL behind the in-memory ledger (staged)

Chosen by Kollin on 2026-12-01 over a full rewrite to async SQL repositories.

The application reads the ledger synchronously (`db()`) in hundreds of places and changes it only through `mutate()`. Rewriting all of that at once would touch every feature. Instead:

- **PostgreSQL is the durable store.** At startup (`init` in `hooks.server.ts`) the web process loads every table into the same `LedgerData` object the app always used.
- **Write-through.** After each `mutate()`, the store works out the rows that changed since the last save (inserts, updates, deletes) and queues them as one transaction. The request hook waits for the queue (`flushWrites()`) before responding, so a page never says "saved" before PostgreSQL has committed it. Queued rows are serialized when queued, so later edits in memory can't change them; a transient error retries the same rows, and any other error stops the process (readiness fails, a restart reloads committed data).
- **Tracked changes.** Comparing every row of every table costs time proportional to the whole ledger (about a second at 10,000 pages, blocking other requests), so the frequent changes declare what they edit: `mutate(fn, { tracked: 'save entry text' })`, and inside it `changed(field, object)` for each object edited in place. Added, removed and reordered rows are found without a declaration (a collection whose array or length changed since the last save is checked for them), and tables nothing touched are not read at all. When a touched collection is the same array as at the last save, with the same length and the same first and last object, its rows have not moved, so only the named objects are serialized, at the positions they were saved with; otherwise the whole table is read to find added, removed and moved rows. Tracked today: entry create, edit and text save, page history, the audit log, sign-in (password failures, two-factor, sessions, throttles), session activity and sign-out, webhook queueing. Every other `mutate()` compares everything, as before. Tests (and `LEDGER_VERIFY_WRITES=true` in any environment) also run the full comparison for each tracked change and refuse a difference, so a missed declaration fails a test instead of losing an edit. `LEDGER_WRITE_STATS=true` logs each save, tracked or full, with its row count and comparison time.
- **What the store remembers of the last save.** To find changed rows, the store keeps, per table, each row's key, position and a SHA-256 digest of its serialized form (not the text itself, which was a second copy of the whole ledger as strings: about 190 MB of row text for a 10,000-page test campaign). A changed row with an unchanged digest would need a SHA-256 collision.
- **History stays in memory (decision, performance plan phase 5).** Page history (`revisions`) and the audit log are loaded with everything else. Reading them page by page from SQL instead was considered and not done: with phases 1 to 4 the benchmark targets are met with them in memory, the audit log is capped at 20,000 events and each page at 30 revisions, and the history views would be the first async read paths in an otherwise synchronous store. Revisit if real campaigns approach the caps across tens of thousands of pages, or if memory on the target host becomes the limit (`bench/` measures both).
- **Retry, then fail stop.** A save that meets a connection error (database restarting) is retried for about 30 seconds. If it still fails, or fails for any other reason, the process refuses further changes, `/api/ready` turns 503 and the process exits; the start script (`scripts/codespace.sh`) starts it again and it reloads committed data. Memory never carries on ahead of the database.
- **One writer.** The web process holds a PostgreSQL advisory lock for its lifetime. A second web process, or a `migrate`/`import-json` that would change data, refuses to run while it is held.
- **The JSON file store remains for local development only.** With `NODE_ENV=production` (`npm start`, `npm run host:start`) the app refuses to start without a database and never falls back to the file.

Later work can move individual read paths (search, permission-filtered lists) to SQL queries against the same tables without changing this model.

### Schema

One table per collection (`users`, `campaigns`, `entries`, `relations`, `reminders`, …, `webhook_deliveries`) plus `campaign_members` and `ledger_meta`.

- **`doc jsonb`** holds the full object exactly as the app uses it, so new optional fields (as PR 6 added) need no schema change and nothing is lost in a round trip.
- **Projection columns** (`campaign_id`, `kind`, `visibility`, `deleted_at`, `from_id`, …) are rewritten from the object on every save and carry the constraints and indexes: primary keys, foreign keys, `check` constraints for visibility, roles and delivery states, slug format.
- **Campaign isolation in the database.** Rows that point at entries carry `campaign_id` and reference `entries(campaign_id, id)`, so a relation, property, reminder, bookmark or timeline row cannot point into another campaign even if application code tried.
- **Foreign keys are deferred** to commit, because one save is a whole consistent change set.
- **`position`** keeps array order, which the app uses as display order. In most tables it is the array index. In `audit_log` and `revisions` it is a stable sort key with gaps: a row keeps its position while the order allows, so appending an event and pruning the oldest writes two rows instead of renumbering every survivor (`stablePositions` in `src/lib/server/db/ledger.ts`; it falls back to renumbering when rows change order). Loading reads the stored positions back into the snapshot. `ledger renumber-history` turns them back into 0, 1, 2… before a rollback to an older build.
- **`campaign_members`** is derived from `campaigns[].members` today. Accounts and authorization (increment 2) join on it.
- **Ids** stay the existing text ids. Nothing is renumbered, so every reference, URL and bookmark keeps working.

### Libraries

- **Kysely** (typed query builder and migrator) and **pg** (PostgreSQL client). Both are plain JavaScript: the project's `.npmrc` installs no native binaries, which Windows Application Control on the owner's machine requires. Prisma and Drizzle's migration kit were set aside because they depend on native engines or esbuild.
- **PGlite** (PostgreSQL compiled to WebAssembly) runs the database tests in-process with no database server. `TEST_DATABASE_URL=postgres://…` runs the same tests on a real server (done on PostgreSQL 17.12 for this increment).

## Migration and rollback

**Import** (`node build-cli/ledger.js import-json FILE`):

1. Copies the source file to `LEDGER_BACKUP_DIR` (or next to it) as `…pre-postgres-<time>.bak`. The source is only read, never written.
2. Brings the data to the current data version in memory, with the same migrations the file store uses.
3. Validates it: duplicate keys, missing or cross-campaign references, invalid enum values. Any problem stops the import with a report and nothing is written.
4. Refuses a database that already holds a ledger (no accidental duplicates or overwrites).
5. Writes everything in one transaction, then reads it back and compares every object and row count with the source.

`--dry-run` stops after step 4.

**Data upgrades** (a newer app with an older `data_version`) run the data migration steps in memory and write the result in one transaction, from `migrate` or at web startup.

**Rollback:**

- Before cutting over: keep running the JSON file store (unset `DATABASE_URL`); the original file was never changed.
- After cutting over: `node build-cli/ledger.js export-json FILE` writes the database back to a data file the file store (and any older build of the same data version) can run.
- Schema migrations have `down` steps for development; in production, roll back by restoring a backup (increment 4), not by running `down`.

## Health and shutdown

- `GET /api/health`: 200 while the process runs (liveness).
- `GET /api/ready` (and the older `/healthz`): 200 `{"status":"ready"}` when start-up finished, the database answers and no save has failed; 503 otherwise. Reveals nothing about campaigns.
- Start-up sequence (settings check, connect with backoff, writer lock, migrations, schema check, key check, load): see DEPLOYMENT.md, "Start-up and health checks".
- On `SIGTERM` adapter-node stops accepting requests, finishes in-flight ones, then the store commits queued changes and disconnects (`[ledger] saved and disconnected` in the log).
