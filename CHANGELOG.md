# Changelog

Application versions follow semantic versioning; before 1.0 a minor release may need a data migration, and its entry says so. Data versions and schema migrations are listed with each change. See docs/production/architecture.md.

## Unreleased

### Added
- **Knowledge management** (data version 9, schema migration `0003_knowledge`). See docs/knowledge.md.
  - **Relationship types** per world: wording in both directions, allowed kinds at each end, tone and fields. There are nine starting types. Relations also gain a note.
  - **Markdown**: title links `[[Page title]]`, embeds `![[Page title]]` and a table of contents `[TOC]`.
  - **Page history**: versions on every save, a line diff and restore.
  - **World page templates**: fields with stable keys and starting text. Edits sync to every page that uses the template without losing values. Directories can set a default template, and property kits can be copied into templates.
  - **World search**: names, page text and field values, with kind, directory and scope filters.
- `scripts/verify-knowledge.mjs` Playwright journey.

### Added (worlds)
- **Worlds** (data version 8, schema migration `0002_worlds`). A world holds the lore and campaigns are played in it; several campaigns can share one world's places, factions and NPCs while keeping their own sessions and player characters. Each existing campaign becomes its own world on upgrade, so nobody sees anything different. Take a backup first (`export-json`); there is no automatic downgrade. See docs/worlds.md.
- Recursive directories with addresses, landing text, sort modes, default kind, GM-only visibility that hides everything inside, archive/restore; parent pages.
- Page addresses unique per world, with 308 redirects from old addresses.
- `/worlds` read-only world pages and `/admin` world administration (explorer with drag and drop, page placement, directory settings, Start a world).
- Database constraints that keep every row inside its world and campaign-only rows inside their campaign.
- `scripts/verify-worlds.mjs` Playwright journey.
- Read / Edit mode on every entry page. Pages open for reading; GMs switch to a Markdown editor in place, with a toolbar, live side-by-side preview, @ and [[ entry links, image upload, list continuation and keyboard shortcuts (docs/markdown.md). The full entry editor uses the same editor.
- Markdown: nested lists, task lists, web links, highlight, superscript, subscript, footnotes, code blocks, line breaks, escapes, `:::aside`, collapsibles that start open, and `:::secret` blocks that only GMs receive. Stored as Tiptap-compatible JSON as before; no data migration.
- PostgreSQL storage (set `DATABASE_URL`). The ledger is loaded at startup and every change is committed before the response. Schema migration `0001_ledger_tables`; data version stays 7.
- `import-json` (dry run, validation report, backup copy, read-back verification), `export-json`, `migrate` and `status` commands in `build-cli/ledger.js`.
- Dockerfile, `compose.yaml` (PostgreSQL 17, one-shot migrate job, web), `.env.example`, `/healthz`, graceful shutdown.
- Production docs: gap analysis, architecture and decisions, deployment (Compose and Portainer).
- Homepage builder, world directory and theme presets (PR 6) together with timelines, calendars, properties, kits and webhooks (PR 5) on one integration branch.

### Changed
- Campaign search (Ctrl K) also matches words in page text.
- Visibility, search, connections, fields, timelines and calendars use world/campaign scope (`inScope`) instead of campaign equality. A page under a GM-only directory or parent page is hidden from players.
- The new entry form asks who shares the page (whole world or this campaign).
- `npm run build` also builds the operations CLI.
- Homepage calendar, timeline and upcoming widgets use each calendar's own current date.

### Fixed
- Entry editor kept references only in plain paragraphs; references inside lists, tables, callouts and other blocks are now checked too.

## 0.1.0

Initial development versions (PRs 1–6): dashboards, themes, sample Foundry screens, session trail, relations, worldbuilding, homepage builder. JSON file storage, demo sign-in.
