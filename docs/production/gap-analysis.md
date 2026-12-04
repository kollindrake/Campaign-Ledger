# P0 gap analysis and plan

Against the master development brief (December 1, 2026), section 11 P0 and section 12. Updated as increments land.

## Starting point (audited 2026-12-01)

| Branch | PR | Contents | Data version |
| --- | --- | --- | --- |
| `claude/project-thread-6vbtyo` (default) | 1 | dashboard, layouts, search, bookmarks | (no migrations yet) |
| `…-5cc5tg` | 2 | themes, sample-data Foundry screens | 4 |
| `…-piwsu9` | 3 | session trail, Previously on, Left open | 5 |
| `…-39yok1` | 4 | relations web, PNG/PDF export | 6 |
| `…-tjfa89` | 5 | timelines, calendars/reminders, properties, kits, webhooks | 7 |
| `…-ml92t1` | 6 | homepage builder, world directory, theme presets, rich text blocks | 7 (no bump) |
| `main` | | initial commit only | |

PRs 5 and 6 are siblings on PR 4. **`claude/project-thread-xxod86` is the integration branch**: PR 5 with PR 6 merged in. The merge needed more than the five textual conflicts: PR 6 generalised rich text (`RichBlock`, a new `toShorthand`) which broke PR 5's property and timeline views and its `docFromShorthand`. All fixed; the homepage calendar, timeline and upcoming widgets now use each calendar's own date (data v7 `presentDay`).

Baseline on the integration branch, before any P0 change: `npm run check` 0 errors, `npm test` 129 passed, `npm run build` OK, and all three Playwright scripts (`verify-journeys`, `verify-themes`, `verify-worldbuilding`) pass against a production build.

## Gaps against P0

| P0 item | State before | Reusable | Gap |
| --- | --- | --- | --- |
| PostgreSQL schema and data access | JSON file, whole ledger in memory, synchronous `db()`/`mutate()` everywhere | Every collection already carries `campaignId` and stable string ids; versioned data migrations with backups | **Done in increment 1** (see architecture.md) |
| JSON → PostgreSQL migration | n/a | `migrate()` brings any v3+ file to v7 | **Done in increment 1**: dry run, validation report, backup, verify by reading back |
| Docker Compose | none | `scripts/start.js`, adapter-node | **Done in increment 1**: Dockerfile, compose.yaml, health check, migrate job |
| Real accounts and sessions | **Done**: Argon2id passwords, server-side sessions, invitations, User Management, audit log (docs/authentication.md) | `campaign.members` roles; all reads go through `canView`/`roleIn` in `access.ts` | Increment 2 |
| Centralised campaign authorization | One rule (`canView`) used consistently; GM-only actions checked per route | `access.ts`, Player preview via AsyncLocalStorage | Increment 2: route-level guard, CSRF/origin, rate limits, audit log |
| Durable background jobs | Webhook sender on a 5 s in-process interval; calendar auto-advance runs on incoming requests | Webhook deliveries are already persisted with attempts/backoff | Increment 3 |
| Backups and restore | JSON `.bak` copies on data migration | | Increment 4 |
| Portainer instructions | none | | Done (deployment.md); revisit with backups |

## Risks

- **Single writer.** The staged design keeps one web process as the only writer (enforced by a PostgreSQL advisory lock). Fine for a self-hosted table group; scaling out needs the SQL-repository work later. The background worker (increment 3) must therefore not write ledger tables directly; it will claim jobs from its own tables and hand ledger changes to the web process. That is the main design constraint for increment 3.
- **Whole-ledger diff per change.** Every `mutate` serialises all rows to find what changed. That matches the old cost (the file store rewrote the whole file) and is fast at campaign scale, but grows with data. Measure before P1's vault import makes ledgers large.
- **Demo sign-in on the deployment path.** Until increment 2, anyone who reaches the port can act as any user. compose binds to 127.0.0.1 by default and the docs say not to expose it. This is the P0 exit blocker.
- **Webhook secrets** are stored in plain text inside the `webhooks.doc` column, as they were in the JSON file. Encrypting them at rest is part of increment 2.
- **Uploads** live on a volume beside the database; backups must capture both consistently (increment 4).
- **Sandbox note:** the image was built and tested here through an HTTPS proxy, using a build-only variant that adds the proxy CA; the committed Dockerfile is the plain one. Build it once on your machine to confirm.

## Decisions

| Decision | Choice | By |
| --- | --- | --- |
| Postgres strategy | Staged: Postgres behind the in-memory model | Kollin, 2026-12-01 |
| Data access library | Kysely + `pg` (pure JS, no codegen, no native binaries) | default, see architecture.md |
| Schema migrations | Code migrations run by a one-shot `migrate` job; Kysely's lock prevents concurrent runs | default |
| Primary keys | Keep existing string ids (`c-long-spring`, `e-…`) as text keys; no remapping | default (brief: preserve ids) |
| Test database | PGlite (WASM Postgres) by default; `TEST_DATABASE_URL` runs the same tests on a server | default |

Open, to settle in increment 2: local accounts (scrypt password hashes, database sessions, invitation links) as the default, with OpenID Connect as an optional later add-on. That fits the native-binary constraint and needs no external service. Say if you'd rather start with an identity provider.

## Remaining P0 increments

1. ~~**PostgreSQL store, import, Compose**~~ (this PR)
2. **Accounts and authorization.** `users` gain credentials; `sessions`, `invitations`, `audit_log` tables; sign-in/out, invitations, password reset by GM-issued link (no email dependency); replace `ledger_viewer` with a session cookie (`HttpOnly`, `Secure` behind HTTPS, `SameSite=Lax`); remove "Viewing as" from production (keep for `LEDGER_DEMO_SEED` demo only); a single `requireRole` guard on every campaign route and action; login rate limiting; audit log for membership and role changes; unauthenticated and cross-campaign tests on every route.
3. **Worker.** `jobs` table (type, run_at, status, attempts, lease_until, idempotency key, last error); `campaign-ledger-worker` service with `FOR UPDATE SKIP LOCKED` claiming, leases, capped backoff, dead state; move webhook delivery and calendar auto-advance onto it; health and last-run status.
4. **Backups and restore.** `backup` command (pg_dump custom format + uploads tarball + manifest with checksums), retention, optional encryption; `restore` into a fresh stack, tested end to end; Portainer walkthrough.

P0 exit (brief section 11) is met when 2–4 are done and a restore into a new stack has been demonstrated.
