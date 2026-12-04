# World architecture: assessment and plan

The ten initial deliverables for restructuring Campaign Ledger around **Worlds** (December 2, 2026). Every section separates what exists today from what is proposed:

- **[Existing]** is in the code on branch `claude/project-thread-41qgkm` (PR 8) and its stack (PRs 3–7).
- **[Evolve]** exists and is extended in place. No second implementation is added beside it.
- **[New]** does not exist yet.

World Anvil, Kanka, Obsidian and Foundry VTT are used as inspiration from their public behaviour only. Nothing here assumes how their back ends are built.

Contents:

1. [Assessment of the current repository](#1-assessment-of-the-current-repository)
2. [Proposed system architecture](#2-proposed-system-architecture)
3. [Entity relationship diagram](#3-entity-relationship-diagram)
4. [API structure](#4-api-structure)
5. [Application routing](#5-application-routing)
6. [Permission inheritance and precedence](#6-permission-inheritance-and-precedence)
7. [Frontend component hierarchy](#7-frontend-component-hierarchy)
8. [Migration and compatibility strategy](#8-migration-and-compatibility-strategy)
9. [Phased roadmap](#9-phased-roadmap)
10. [Risks and unresolved decisions](#10-risks-and-unresolved-decisions)

---

## 1. Assessment of the current repository

### Stack

| Layer | Today |
| --- | --- |
| Framework | SvelteKit 3 / Svelte 5, TypeScript, adapter-node. Server-rendered pages with form actions; a handful of JSON endpoints (`search.json`, `home.json`). |
| Storage | The whole ledger is one `LedgerData` object held in memory, read synchronously (`db()`) and changed only through `mutate()`. Persisted to **PostgreSQL** (write-through change sets, one transaction per change, flushed before the response) or to a JSON file for local use. Decision by Kollin, 2026-12-01: keep this staged model. |
| Database | PostgreSQL 17. One table per collection; full object in `doc jsonb`, projection columns for keys, foreign keys, checks and indexes. Kysely + `pg`, migrations in code (`0001_ledger_tables`). Data shape versioned separately (`CURRENT_VERSION = 7`). PGlite (WASM) runs DB tests in-process. |
| Constraint | `.npmrc` installs no native binaries (Windows Application Control on the owner's machine). Rules out Prisma, sharp, better-sqlite3, esbuild-based kits. |
| Deployment | Dockerfile, `compose.yaml` (PostgreSQL, one-shot `migrate`, web), `/healthz`, graceful shutdown, advisory-lock single writer. |
| Tests | 175 Vitest tests (unit, server integration, PGlite DB), 3 Playwright journey scripts. `npm run check`: 0 errors. |

### Functional inventory

| Area | What exists | Where | Keep? |
| --- | --- | --- | --- |
| Campaigns | Campaign is the top container: slug, members (`gm`/`player`), dashboard layout, nav groups, cover, accent | `Campaign` in `src/lib/types.ts` | **Evolve**: becomes a child of a World |
| Entries | One `entries` table for every kind (`character`, `location`, `faction`, `article`, `calendar`, `event`, `session`, `timeline`) with a small per-kind detail object, tags, art, soft delete | `Entry`, `src/lib/server/entries.ts` | **Evolve** into the universal Page |
| Rich text | Tiptap-compatible JSON (`DocNode`), edited as Markdown with a lossless round trip; references stored by entry id (`[[entry-id\|Label]]`); callouts, tables, tasks, footnotes, code, columns, `:::secret` (GM-only, stripped server-side) | `src/lib/richtext.ts`, `render-doc.ts`, `components/markdown/` | **Keep**: this is the canonical content format |
| Backlinks | "Mentioned in" from rich text, property references and timeline elements; separate session trail | `entryDetail` in `views.ts` | **Keep**, extend to world scope |
| Relations | Typed directed links with optional reverse label, tone, visibility; list, form and an interactive web with PNG/PDF export | `Relation`, `relations.ts`, `RelationWeb.svelte` | **Evolve**: add relationship types and metadata |
| Properties & kits | Per-entry structured fields (text, paragraph, number, checkbox, section, dropdown, formula, entry reference, random) with visibility and pinning; Property Kits apply a set of fields to entries | `properties.ts`, `PropertiesPanel.svelte`, `/kits` | **Evolve** into Templates and field values |
| Calendars & timelines | Custom calendars (months, weekdays, leap rules, moons, seasons, no-year-zero, auto-advance), reminders, timelines with eras and elements | `calendar.ts`, `calendars.ts`, `timelines.ts` | **Keep**; becomes world-level resources |
| Sessions | Session entries with number/date, session trail, "Left open", "Previously on" | `views.ts`, `LeftOpenLine.svelte` | **Keep** (campaign-scoped) |
| Homepage builder | Rows, nested columns, ~40 block types, drafts per GM, publish, presets | `homepage.ts`, `home/registry.ts` | **Evolve**: moves to the World website |
| World directory | Encyclopedia categories (nested), manual entry lists plus automatic rules by kind/tag; landing pages at `/c/:slug/w/:category` | `directory.ts` | **Evolve**: becomes website navigation over the new Directories |
| Themes | Full theme editor, presets, library, scoped custom CSS with a sanitizer, banner uploads | `theme.ts`, `theme-css.ts`, `themes.ts` | **Keep**; owned by the World website |
| Access | One rule: same campaign, not deleted, member, and (GM or `visibility = members`). Player preview per campaign. Relations visible only when both ends are. | `access.ts`, `view-mode.ts` | **Evolve** into the permission engine |
| Search | In-memory substring search over visible entries and property text | `search` in `views.ts` | **Keep**; move to SQL later |
| Webhooks | Outbound, HMAC-signed, persisted deliveries with retry/backoff, SSRF-safe destinations | `webhooks.ts` | **Keep**; basis for integration events |
| Foundry | Screens only, sample data, nothing connected | `foundry-mock.ts` | Replace with the real bridge in Phase 7 |
| Accounts | Sessions, invitations, system roles (docs/authentication.md) | `hooks.server.ts`, `src/lib/server/auth` | **Done** |

### Limitations and technical debt

1. **The campaign is the only container.** Every row carries `campaignId`; the database enforces that references stay inside one campaign. A second group in the same setting means duplicating every entry. *This is the core change.*
2. **No real authentication.** Every permission feature is moot until accounts and sessions exist. A public website cannot ship without it.
3. **Two-level visibility** (`members`/`gm`) is the whole access model. No users, groups, characters, inheritance or denies.
4. **No organizational hierarchy.** Entries are grouped only by kind. The "World directory" is a presentation layer (an entry can sit in many categories), so it cannot carry inherited permissions or default templates.
5. **No slugs for entries.** URLs are `/c/:campaign/e/:id`. Readable, stable public URLs need page slugs and redirects.
6. **Kinds are hardcoded** (`EntryKind` union, per-kind detail objects, `KINDS` nav table). New page types need code.
7. **No revision history** (only theme history). Every save overwrites.
8. **Whole-ledger diff per change** in the Postgres store: fine at campaign scale, but an Obsidian vault import could make ledgers large. Must be measured before Phase 7.
9. **Uploads are stored per campaign** (`uploads/<campaignId>/`); there is no media library or asset record.
10. **Single writer, in-process background work** (webhook sender, auto-advance on requests). P0 increment 3 (worker) is still open.
11. **Configuration lives on the campaign object** (homepage, directory, theme, sections), mixing presentation with the container.

Nothing in the inventory is redundant enough to delete: each "Evolve" row is extended in place.

---

## 2. Proposed system architecture

Six systems with one-way dependencies. Each has its own server module(s) and talks to the others only through the functions listed.

```
                         ┌──────────────────────────┐
                         │ 6. Integration           │  /api/v1, tokens, webhooks,
                         │    (Foundry, import/exp.) │  jobs, sync state
                         └────────────┬─────────────┘
                                      │ uses
 ┌───────────────────┐   ┌────────────▼─────────────┐   ┌──────────────────────┐
 │ 4. Presentation    │──▶│ 5. Access control         │◀──│ Admin UI (/admin)     │
 │  website, homepage │   │  can(viewer, action, res) │   │ Campaign UI (/c)      │
 │  theme, navigation │   │  filterDoc / filterFields │   │                       │
 └─────────┬──────────┘   └────────────┬─────────────┘   └──────────────────────┘
           │ reads                     │ guards
 ┌─────────▼───────────────────────────▼─────────────────────────────────────┐
 │ 2. Organization          3. Relationships                                  │
 │  worlds, campaigns,       relationship types, relations, links/backlinks,  │
 │  directories, page tree   template reference fields                        │
 └─────────────────────────────────┬─────────────────────────────────────────┘
                                   │
 ┌─────────────────────────────────▼─────────────────────────────────────────┐
 │ 1. Content storage: pages (entries), templates, field values, revisions,  │
 │    assets. In-memory ledger + PostgreSQL write-through (store.ts)         │
 └───────────────────────────────────────────────────────────────────────────┘
```

| System | Responsibility | Server modules (existing → proposed) |
| --- | --- | --- |
| 1. Content storage | Pages, field values, revisions, assets; persistence | `store.ts`, `db/*` [Existing]; `pages.ts` [Evolve from `entries.ts`]; `revisions.ts`, `assets.ts` [New] |
| 2. Organization | Worlds, campaigns, directories, page parents, slugs, redirects | `worlds.ts`, `directories.ts`, `slugs.ts` [New] |
| 3. Relationships | Relationship types, relations, wiki links, backlinks, reference fields | `relations.ts` [Evolve]; `links.ts` [New, extracted from `views.ts`] |
| 4. Presentation | World website, homepage, navigation, themes, page layouts | `homepage.ts`, `themes.ts`, `directory.ts` [Evolve to world]; `website.ts` [New] |
| 5. Access control | Who may do what on which resource; content filtering before render | `access.ts` [Evolve] → `permissions/` [New engine] |
| 6. Integration | Versioned API, tokens, webhooks, jobs, Foundry bridge, import/export | `webhooks.ts` [Existing]; `api/v1`, `jobs.ts`, `sync/`, `portability/` [New] |

Rules that keep them separate:

- **Storage never decides visibility.** Every read that leaves the server goes through access control (`can` / `visiblePages`), exactly as today every read goes through `canView`.
- **Organization is not presentation.** A directory is where a page *lives* (one parent, carries permissions and default template). A website navigation category is where a page is *shown* (many, may be automatic). This is why the existing World directory becomes navigation instead of being reused as the folder tree.
- **Relationships are independent of organization.** Moving a page never touches its relations or links, because both point at the page id.
- **Presentation reads view models only** (`RichBlock`, `EntryRef`, field views), never raw rows.
- **Integration talks to the same services as the UI**, never to tables directly. Foundry-specific shapes stay in `sync/foundry/*`; the core stores neutral pages and fields plus an `external_refs` mapping.

### Scope: world vs campaign

Every content row gets a **world** and an optional **campaign**:

- `campaignId = null`: world-level, shared by every campaign in the world (lore, NPCs, places, calendars, timelines).
- `campaignId = <id>`: campaign-level, visible only inside that campaign (sessions, player characters, campaign journals, campaign events).

One helper decides it everywhere: `inScope(row, campaign) = row.worldId === campaign.worldId && (row.campaignId === null || row.campaignId === campaign.id)`. The database enforces the hard boundary (nothing points across worlds); the application enforces the campaign boundary inside a world.

Campaign-specific *state* about a world page (for example "this NPC is dead in campaign B") is stored as campaign-scoped field values or a campaign overlay row, never by copying the page (Phase 6).

---

## 3. Entity relationship diagram

Conceptual names from the brief mapped to the actual collections. Existing tables keep their names, so no data moves between tables.

```mermaid
erDiagram
    WORLD ||--o{ CAMPAIGN : contains
    WORLD ||--o{ WORLD_MEMBER : has
    WORLD ||--o{ DIRECTORY : organizes
    WORLD ||--o{ ENTRY : "owns (page)"
    WORLD ||--o{ PAGE_TEMPLATE : defines
    WORLD ||--o{ RELATIONSHIP_TYPE : defines
    WORLD ||--o| WEBSITE_CONFIG : publishes
    WORLD ||--o{ ASSET : stores
    WORLD ||--o{ SLUG_REDIRECT : keeps
    CAMPAIGN ||--o{ CAMPAIGN_MEMBER : has
    CAMPAIGN ||--o{ ENTRY : "scopes (optional)"
    USER ||--o{ CAMPAIGN_MEMBER : joins
    USER ||--o{ WORLD_MEMBER : joins
    USER ||--o{ GROUP_MEMBER : joins
    GROUP ||--o{ GROUP_MEMBER : has
    DIRECTORY ||--o{ DIRECTORY : "parent of"
    DIRECTORY ||--o{ ENTRY : contains
    ENTRY ||--o{ ENTRY : "parent page of"
    PAGE_TEMPLATE ||--o{ FIELD_DEFINITION : has
    PAGE_TEMPLATE ||--o{ ENTRY : shapes
    ENTRY ||--o{ ENTRY_PROPERTY : "field values"
    FIELD_DEFINITION ||--o{ ENTRY_PROPERTY : "typed by"
    ENTRY ||--o{ REVISION : history
    ENTRY ||--o{ RELATION : from
    ENTRY ||--o{ RELATION : to
    RELATIONSHIP_TYPE ||--o{ RELATION : types
    ENTRY ||--o| CHARACTER_ASSIGNMENT : "is a character"
    CAMPAIGN ||--o{ CHARACTER_ASSIGNMENT : casts
    USER ||--o{ CHARACTER_ASSIGNMENT : plays
    PERMISSION_RULE }o--|| WORLD : "within"
    ENTRY ||--o{ TIMELINE_ELEMENT : "appears in"
    ENTRY ||--o{ TIMELINE_ERA : "timeline has"
    ENTRY ||--o{ REMINDER : "calendar has"
    MAP ||--o{ MAP_MARKER : has
    MAP_MARKER }o--o| ENTRY : "links to"
    INTEGRATION ||--o{ EXTERNAL_REF : maps
    EXTERNAL_REF }o--|| ENTRY : "identifies"
    INTEGRATION ||--o{ SYNC_JOB : runs
    USER ||--o{ AUDIT_LOG : "acted"
```

| Conceptual entity | Collection / table | Status | Notes |
| --- | --- | --- | --- |
| World | `worlds` | **New (Phase 2)** | id, slug, name, summary, members (owner/gm/member), archivedAt |
| Campaign | `campaigns` | Evolve | + `worldId`. Homepage/theme/directory move to the world website in Phase 5 |
| Directory | `directories` | **New (Phase 2)** | world-scoped tree: parentId, slug, icon, color, description, landing text, sort, default kind/template, visibility, archivedAt |
| Page | `entries` | Evolve | + `worldId`, nullable `campaignId`, `slug`, `directoryId`, `parentId` (Phase 2); `templateId`, `status`, `cover`, `icon` (Phase 3) |
| PageTemplate | `property_kits` → `page_templates` | Evolve (Phase 3) | kits become world-level templates with sections/tabs layout; the eight built-in kinds become locked system templates |
| FieldDefinition | inside the template doc | Evolve | each field gets a stable `key`; types extended (see Phase 3) |
| FieldValue | `entry_properties` | Evolve | gains `fieldKey`; values outlive template edits (an orphaned value is kept and shown to GMs) |
| RelationshipType | `relationship_types` | **New (Phase 3)** | label, inverse label, directional/bidirectional, allowed source/target templates, metadata schema |
| Relationship | `relations` | Evolve | + `worldId`, nullable `campaignId` (Phase 2); `typeId`, `description`, `metadata` (Phase 3). Existing free-text labels stay valid |
| User | `users` | Evolve | + credentials, status (P0 increment 2) |
| Role | world/campaign member role | Evolve | `owner`, `gm`, `member` (world); `gm`, `player` (campaign) |
| Group | `groups`, `group_members` | **New (Phase 4)** | |
| Permission | `permission_rules` | **New (Phase 4)** | subject × resource × action × effect, see section 6 |
| Character | `entries` (template Character) + `character_assignments` | Evolve (Phase 6) | `character.playerId` moves to a per-campaign assignment |
| CampaignMembership | `campaign_members` | Existing | derived today; becomes the source in Phase 4 |
| Asset | `assets` | **New (Phase 5/6)** | world media library with visibility; files stay on the uploads volume |
| Revision | `revisions` | **New (Phase 3)** | per page: body, fields, title snapshot, author, time; capped retention |
| Map / MapMarker | `maps`, `map_markers` | **New (Phase 6)** | the homepage map block's markers migrate into it |
| Timeline / TimelineEvent | `entries` (kind timeline) + `timeline_eras` / `timeline_elements` | Existing | + world scope (Phase 2); uncertain dates via `dateLabel` already exist |
| WebsiteConfiguration | `website_configs` | **New (Phase 5)** | absorbs `campaign.homepage`, `campaign.directory`, `campaign_themes` per world |
| Integration | `webhooks` + `integrations`, `api_tokens` | Evolve (Phase 7) | |
| AuditLog | `audit_log` | **New (Phase 4)** | security and admin actions |
| SlugRedirect | `slug_redirects` | **New (Phase 2)** | old slug → id, per world and resource type |

**Relational vs flexible.** The existing pattern stays: a typed object in `doc jsonb` with projection columns for every key, foreign key, filter and constraint. Flexible data (field values, template layout, relationship metadata) is **validated on write** against its template or type definition by the server before it reaches `doc`; nothing user-shaped is stored unvalidated. Foreign keys move from `(campaign_id, id)` to `(world_id, id)` so the database guarantees cross-world isolation.

---

## 4. API structure

**Existing:** SvelteKit form actions per page (`?/text`, `?/upload`, `?/relation`, …) plus `GET /c/:slug/search.json`, `GET /c/:slug/home.json`, `POST /viewer`, `POST /c/:slug/mode`, `GET /healthz`. These stay: the UI keeps using form actions (progressive enhancement, CSRF protection by SvelteKit's origin check).

**Proposed:** one versioned JSON API for integrations and the future Foundry module, served from the same services. It is not a second implementation: route handlers call the same functions as the form actions.

```
/api/v1
  GET    /me                                      current principal and scopes
  GET    /worlds                                  worlds visible to the token
  GET    /worlds/{worldId}
  GET    /worlds/{worldId}/directories            tree (?flat=1)
  POST   /worlds/{worldId}/directories
  PATCH  /worlds/{worldId}/directories/{id}       rename, move, sort, archive
  GET    /worlds/{worldId}/pages                  ?directory=&template=&campaign=&tag=&q=&updatedSince=&cursor=
  POST   /worlds/{worldId}/pages
  GET    /worlds/{worldId}/pages/{pageId}         ?format=doc|markdown, fields filtered for the principal
  PATCH  /worlds/{worldId}/pages/{pageId}         If-Match: <revision> (optimistic concurrency)
  DELETE /worlds/{worldId}/pages/{pageId}         archive (soft)
  GET    /worlds/{worldId}/pages/{pageId}/revisions
  GET    /worlds/{worldId}/pages/{pageId}/backlinks
  GET    /worlds/{worldId}/templates
  GET    /worlds/{worldId}/relationship-types
  GET    /worlds/{worldId}/relations              ?page=&type=
  POST   /worlds/{worldId}/relations
  GET    /worlds/{worldId}/campaigns/{campaignId}/sessions|characters|quests|encounters
  GET    /worlds/{worldId}/timelines/{id}         eras, events
  GET    /worlds/{worldId}/maps/{id}              markers
  GET    /worlds/{worldId}/search?q=
  POST   /worlds/{worldId}/exports                → job id (Markdown/JSON zip)
  POST   /worlds/{worldId}/imports                → job id (Obsidian vault zip)
  GET    /jobs/{jobId}
  # integration
  GET    /integrations/{id}/external-refs         ?system=foundry&type=Actor
  PUT    /integrations/{id}/external-refs/{externalId}
  POST   /integrations/{id}/sync                  push a batch; returns per-item result/conflicts
  GET    /integrations/{id}/changes?since=cursor  pull changes (change feed)
```

Conventions:

- **Auth:** session cookie for the browser; `Authorization: Bearer <token>` for integrations. Tokens are per world, hashed at rest, with scopes (`pages:read`, `pages:write`, `sync:foundry`, `export`) and an optional campaign restriction. A token never exceeds its creator's permissions.
- **Every response is permission-filtered** by the same engine as the UI. Hidden and missing look the same (404).
- **Ids, not slugs**, in the API. Slugs are for humans.
- **Concurrency:** each page has a `revision` number; writes send `If-Match` and get 409 with both versions on conflict.
- **Errors:** `{ "error": { "code": "validation", "message": "…", "fields": { … } } }`.
- **Pagination:** opaque cursors; `updatedSince` for incremental sync.
- **Versioning:** breaking changes go to `/api/v2`; `/api/v1` stays until removed by a release note.

---

## 5. Application routing

Three surfaces, one database.

| Surface | Prefix | Audience | Status |
| --- | --- | --- | --- |
| Published website | `/worlds/...` | public / signed-in readers | **New** (read-only views in Phase 2, full website in Phase 5) |
| Administration | `/admin/...` | world owners and GMs | **New** (Phase 2 explorer; grows each phase) |
| Campaign table app | `/c/:campaignSlug/...` | campaign members | **Existing**, kept |

The campaign app (dashboard, entries, relations, calendars, timelines, homepage builder) stays where it is: links, bookmarks and the PWA-style daily use keep working. Over time its editing screens move to `/admin` and `/c/...` becomes the campaign's play view.

### Published routes

```
/worlds                                         worlds the viewer can read
/worlds/{worldSlug}                             world homepage
/worlds/{worldSlug}/pages/{pageSlug}            page (redirects from old slugs)
/worlds/{worldSlug}/directories/{dirSlug}       directory landing page with automatic index
/worlds/{worldSlug}/campaigns/{campaignSlug}    campaign page (Phase 2: links into /c/{slug})
/worlds/{worldSlug}/maps/{mapSlug}              (Phase 6)
/worlds/{worldSlug}/timelines/{timelineSlug}    timeline (Phase 2 resolves timeline pages)
/worlds/{worldSlug}/search?q=                   (Phase 5)
```

URLs never include the directory path, so moving a page between directories changes nothing. Slugs are unique per world and per resource type; a collision gets `-2`, `-3`, …

### Administrative routes

```
/admin                                          worlds you administer, system settings (later)
/admin/worlds/{worldId}                         world overview + directory explorer
/admin/worlds/{worldId}/directories/{dirId}     directory settings
/admin/worlds/{worldId}/pages/{pageId}          page editor
/admin/worlds/{worldId}/templates               (Phase 3)
/admin/worlds/{worldId}/relationship-types      (Phase 3)
/admin/worlds/{worldId}/permissions             (Phase 4)
/admin/worlds/{worldId}/website                 (Phase 5)
/admin/worlds/{worldId}/campaigns               (Phase 6)
/admin/worlds/{worldId}/integrations            (Phase 7)
/admin/worlds/{worldId}/settings
```

Admin routes use immutable ids; published routes use slugs.

### Renames and redirects

- Renaming a page or directory keeps the old slug in `slug_redirects` (world, type, old slug → id). The published route looks the slug up first among live resources, then among redirects, and answers **308** to the current slug.
- A new resource may take a slug that is only a redirect; the redirect is then dropped (the live resource wins).
- `/c/:campaign/e/:id` keeps working forever because it is id-based.

---

## 6. Permission inheritance and precedence

**Existing:** visibility is `members` or `gm` per entry, relation, property, reminder, timeline row, directory category and homepage block. Hidden equals missing. `:::secret` blocks are stripped server-side. GMs can preview as a player.

**Proposed (Phase 4):** a rule engine that keeps `members`/`gm` as two built-in audiences, so existing data needs no rewrite.

### Vocabulary

- **Principal:** the viewer: user id, world role, campaign role(s), groups, characters they play. Anonymous visitors are a principal too.
- **Audience** (who a rule is about): `public`, `authenticated`, `world-members`, `campaign:<id>` (its members), `role:<world or campaign role>`, `group:<id>`, `user:<id>`, `character:<id>` (whoever plays it in that campaign), `gm`.
- **Resource chain:** world → directories (root to leaf) → page → section / field / relation / asset. Campaign-scoped resources add the campaign as a ceiling.
- **Actions:** `view`, `create`, `edit`, `delete`, `publish`, `archive`, `restore`, `manage_permissions`, `manage_relationships`, `manage_templates`, `manage_integrations`.
- **Rule:** `{ resource, audience, actions[], effect: allow | deny, inherit: true | false }`.

### Evaluation (deterministic)

```
can(principal, action, resource):
  1. World owner → allow (owners cannot lock themselves out). Preview mode replaces
     the principal with the previewed one before this step.
  2. Ceilings: resource in another world → deny. Campaign-scoped resource and
     principal not a member of that campaign (and not a world GM) → deny.
  3. Walk the chain from the most specific level to the world:
        section/field/relation/asset → page → parent page(s) → directory … root directory → world
     At each level take the rules that match the principal and the action.
       - any matching DENY  → deny   (stop)
       - any matching ALLOW → allow  (stop)
     If a level has `inherit: false` for this action and nothing matched, stop → deny.
  4. Nothing matched anywhere → deny (default deny).
```

Consequences, stated so they can be tested:

- **More specific beats less specific.** A page-level allow overrides a directory-level deny; that is how one page in a GM-only folder is revealed.
- **At the same level, deny beats allow.**
- **A user rule does not beat a group rule at the same level**; both are "matching", so a deny on either wins. Exceptions are made one level down, not by subject specificity. (This avoids ordering puzzles.)
- **Defaults** are world-level rules created with the world: GMs and owner allow all; world members view; the built-in visibilities map to page rules: `members` = allow view to the scope's members, `gm` = no rule (default deny, GMs allowed by world rule).
- **View is a prerequisite**: every other action on a resource also requires `view`.
- **Relations:** visible only if the relation itself is viewable *and* both ends are (unchanged from today).
- **Sections:** `:::secret` generalizes to `:::visible audience…` blocks; fields carry their own rules. Both are removed by `filterDoc` / `filterFields` before rendering, search indexing, backlinks, exports or API output. A link inside a hidden section never counts as a backlink for that viewer.
- **Search, backlinks, graphs, media, exports, API, website** all call the same `can()`; nothing has its own visibility logic. The engine is a pure function of (rules, principal, resource) so it is unit-tested exhaustively.

Preview "as user / role / character" builds a principal from the chosen subject and evaluates with it, without changing the admin's own permissions (the existing Player preview generalized).

---

## 7. Frontend component hierarchy

Existing components are reused; **[New]** ones are added where none exists.

```
+layout.svelte (theme, fonts)
├── /worlds/[world]  PublicLayout [New]
│   ├── SiteHeader / SiteNav (website config) [New, Phase 5]; Phase 2: plain header
│   ├── Breadcrumbs [New]
│   ├── PageView [New] ── RichText [Existing], PropertyValue [Existing], relations list [Existing pieces]
│   ├── DirectoryLanding [New] ── DirectoryIndex (cards) ── EntryCard [Existing]
│   └── HomeView [Existing, moved to world in Phase 5]
├── /admin  AdminLayout [New]
│   ├── WorldSwitcher [New] (CampaignSwitcher pattern)
│   ├── DirectoryExplorer [New]
│   │   ├── TreeNode (recursive; collapsible; drag and drop; keyboard) [New]
│   │   ├── ContextMenu [New]
│   │   └── TreeFilter [New]
│   ├── PageEditor
│   │   ├── MarkdownEditor [Existing]
│   │   ├── PropertiesPanel / PropertyFields [Existing → template-aware in Phase 3]
│   │   ├── RelationForm [Existing]
│   │   ├── RevisionList [New, Phase 3]
│   │   └── PermissionPanel [New, Phase 4]
│   ├── DirectorySettings [New] (icon/colour pickers reuse Icon + color helpers)
│   ├── TemplateBuilder [New, Phase 3] (reuses FieldEditor patterns from the homepage builder)
│   ├── WebsiteBuilder [Existing homepage builder + Appearance editor, moved, Phase 5]
│   └── IntegrationSettings [Existing webhooks page, extended in Phase 7]
└── /c/[campaign]  campaign app [Existing]: Sidebar, dashboard sections, entry pages,
    relations web, calendars, timelines, kits, settings
```

Shared rules: every component receives already-filtered view models; no component decides visibility. Forms keep progressive enhancement (they work without JavaScript; drag and drop has a keyboard/menu equivalent "Move to…").

---

## 8. Migration and compatibility strategy

Principles: **no id changes, no lost fields, no visible behaviour change on upgrade, reversible by export.**

### Data version 8 (Phase 2)

Runs through the existing data migration path (`src/lib/server/migrations.ts`), so the JSON file store and PostgreSQL upgrade the same way, with the existing backup-before-migrate behaviour.

1. **One world per existing campaign.** `w-<campaignSlug>`, same slug and name. Members: the campaign's first GM becomes owner, other GMs `gm`, players `member`. Each campaign gets `worldId`. (The demo campaigns are four different settings, so they are four worlds. Merging campaigns into one world later is an explicit admin action, not a guess made by the migration.)
2. **Entries become pages.** Each gets `worldId`, a unique `slug` from its name, `parentId: null`, and a `directoryId`.
3. **Scope.** Sessions and player characters stay campaign-scoped. Everything else (NPCs, allies, locations, factions, articles, calendars, events, timelines) becomes world-level (`campaignId: null`). With one campaign per world nobody sees anything different; when a second campaign is added, the lore is shared and the sessions are not.
4. **Dependent rows follow their entries.** Relations, properties and timeline eras/elements are world-level when every entry they touch is world-level, otherwise they take that entry's campaign. Reminders, kits, webhooks, bookmarks and themes stay campaign-scoped.
5. **Default directories per world**, one per kind in use (Characters, Locations, Factions, Lore, Calendars, Events, Timelines, Sessions), each with the kind as its default. Entries are placed by kind. GMs reorganize freely afterwards.
6. Existing **World directory categories**, homepage, theme, sections are not touched.

### Schema migration 0002 (Phase 2)

- `worlds`, `world_members` (derived, like `campaign_members`), `directories`, `slug_redirects` tables.
- `world_id` on `campaigns`, `entries`, `relations`, `entry_properties`, `timeline_eras`, `timeline_elements`, `bookmarks`, `reminders`; `entries.campaign_id` becomes nullable; `unique (world_id, id)` and `unique (world_id, slug)` on entries.
- Foreign keys that pointed at `entries(campaign_id, id)` are replaced with `entries(world_id, id)`.
- Back-fill runs inside the data upgrade (`upgradeStoredData`), which rewrites every row in one transaction, so projection columns never disagree with `doc`.

### Compatibility guarantees

| Thing | Guarantee |
| --- | --- |
| `/c/:slug/...` URLs, bookmarks, entry ids | Unchanged |
| Rich text references `[[entry-id\|Label]]` | Unchanged; title-only `[[Name]]` resolves to an id when saved (Phase 3) |
| JSON data files | Old files (v3+) still load and migrate; `export-json` writes v8 |
| Rollback | `export-json` before upgrading gives a v7 file the previous build runs; documented in the release note |
| Visibility | `members`/`gm` keep their meaning; Phase 4 maps them to rules without rewriting rows |

Later phases follow the same pattern: additive fields normalized on read when possible; a data version bump only when existing rows must be reshaped.

---

## 9. Phased roadmap

Order adjusted to the real dependencies: **accounts come before permissions** (P0 increment 2), and campaign features that already exist (sessions, timelines, calendars) only need world scoping, not a rebuild.

| Phase | Contents | Depends on | Exit check |
| --- | --- | --- | --- |
| **1. Assessment** | This document | — | Reviewed by Kollin |
| **2. Core content** | Worlds; world/campaign scope on content; recursive directories (create, rename, move, reorder, sort modes, icon, colour, description, landing text, default kind, archive/restore); page slugs, parents, redirects; `/worlds` read routes; `/admin/worlds` explorer; data v8 + schema 0002 | 1 | Migration tests (file and PGlite), cross-world and cross-campaign isolation tests, existing 175 tests and Playwright journeys pass |
| **3. Knowledge management** | Templates (kits → world templates, system templates for built-in kinds, 14 optional defaults, the full field type list, sections/tabs/columns), relationship types + metadata, title wikilinks + embeds + field embeds + TOC, revision history + autosave, world-wide search | 2 | Template edit never loses values (tests); revision restore round-trip |
| **4. Access control** | Accounts and sessions (P0 incr. 2), roles, groups, permission rules, inheritance, section and field audiences, character-based visibility, previews, audit log | 2 (rules attach to directories) | Exhaustive `can()` tests; every route tested unauthenticated, cross-world and cross-campaign |
| **5. Website publishing** | Website config per world (absorbs homepage, theme, encyclopedia), navigation builder, page layouts per template, public/authenticated modes, search, breadcrumbs | 3, 4 | No admin control or restricted text in any published response (snapshot tests per role) |
| **6. Campaign management** | Campaign admin under worlds, membership, character assignments, campaign overlays on world pages, quests, encounters, maps + markers + layers, campaign timelines | 2, 4 | Two campaigns in one world see shared lore and isolated sessions |
| **7. Integration & portability** | `/api/v1`, tokens, job worker (P0 incr. 3), Foundry bridge (external refs, ownership rules, conflict log), Obsidian import, Markdown/JSON export, backups and restore (P0 incr. 4) | 3, 4 | Vault round trip; restore into a fresh stack |
| **8. Deployment & QA** | Worker service in Compose, performance (move hot reads to SQL), security review, docs | all | P0 exit criteria + load test at vault scale |

Each phase lands as one or more PRs stacked on the previous one, with tests, docs and a changelog entry.

### Implementation checklist (kept current)

- [x] Phase 1: assessment and architecture (this document)
- [x] Phase 2: worlds, scope, directories, slugs, routes, migrations (docs/worlds.md; limitations listed there)
- [x] Phase 3: templates, relationship types, links, revisions, search (docs/knowledge.md; deferred items listed there)
- [ ] Phase 4: accounts, permission engine
- [ ] Phase 5: world website
- [ ] Phase 6: campaign management, maps
- [ ] Phase 7: API, worker, Foundry, import/export, backups
- [ ] Phase 8: deployment and QA

---

## 10. Risks and unresolved decisions

### Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| In-memory ledger at vault scale (thousands of pages, revisions) | Memory and per-change diff cost | Revisions stored outside the in-memory ledger from day one (append-only table, read on demand); measure after Phase 3; move hot reads to SQL in Phase 8 |
| No real accounts yet | Public website and permissions cannot ship safely | Phase 4 starts with accounts; `/worlds` stays behind the same viewer and membership rules until then (no anonymous access) |
| World-level calendars shared by campaigns at different dates | Auto-advance and "today" differ per campaign | Calendar present day already overridable per calendar; campaign-specific present day becomes campaign state in Phase 6. Until then auto-advance runs once per calendar, not once per campaign |
| Uploads stored per campaign | A world page's image uploaded in campaign A must show in campaign B | Asset lookup falls back across the world's campaigns (Phase 2); real media library in Phase 5/6 |
| Template edits on existing data | Silent data loss | Values keyed by stable field key; removing a field keeps values as "orphaned" until explicitly purged |
| Custom CSS on a public website | XSS / defacement | Existing sanitizer and scoping kept; public sites serve CSS from the same scoped output only |
| Foundry coupling | Core model bent around Foundry | Foundry shapes live only in `sync/foundry`; core uses neutral pages/fields + `external_refs` with per-field ownership |
| Stacked unmerged PRs (3–8) | Merge conflicts grow with each phase | Each phase PR targets the previous branch; merging the stack in order is listed below as a decision |

### Unresolved decisions (defaults chosen; say if you want otherwise)

1. **Demo campaigns as worlds.** Default: each existing campaign becomes its own world. Alternative: put the demo campaigns into one shared world.
2. **What becomes world-level on upgrade.** Default: everything except sessions and player characters. Alternative: keep everything campaign-scoped and share manually.
3. **Accounts.** Default (from the P0 plan): local accounts with scrypt hashes, invitation links, optional OpenID Connect later.
4. **Campaign app vs admin.** Default: keep `/c/:slug` as the campaign's day-to-day app and grow `/admin` beside it; move editing screens over gradually rather than in one switch.
5. **Kinds vs templates.** Default: the eight existing kinds remain as system templates with their special behaviour (calendar engine, session trail…); user templates add fields and layout on top. A page's template can be changed; its kind cannot.
6. **Merging the PR stack.** PRs 3–8 are unmerged and stacked. Merging them in order before Phase 3 would keep conflicts small.
7. **Foundry transport.** Still open from the Foundry mock: a companion Foundry module pushing and pulling over `/api/v1` is the assumption.
