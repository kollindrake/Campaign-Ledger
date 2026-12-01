# Changelog

Application versions follow semantic versioning; before 1.0 a minor release may need a data migration, and its entry says so. Data versions and schema migrations are listed with each change. See docs/production/architecture.md.

## Unreleased

### Added
- PostgreSQL storage (set `DATABASE_URL`). The ledger is loaded at startup and every change is committed before the response. Schema migration `0001_ledger_tables`; data version stays 7.
- `import-json` (dry run, validation report, backup copy, read-back verification), `export-json`, `migrate` and `status` commands in `build-cli/ledger.js`.
- Dockerfile, `compose.yaml` (PostgreSQL 17, one-shot migrate job, web), `.env.example`, `/healthz`, graceful shutdown.
- Production docs: gap analysis, architecture and decisions, deployment (Compose and Portainer).
- Homepage builder, world directory and theme presets (PR 6) together with timelines, calendars, properties, kits and webhooks (PR 5) on one integration branch.

### Changed
- `npm run build` also builds the operations CLI.
- Homepage calendar, timeline and upcoming widgets use each calendar's own current date.

### Fixed
- Entry editor kept references only in plain paragraphs; references inside lists, tables, callouts and other blocks are now checked too.

## 0.1.0

Initial development versions (PRs 1–6): dashboards, themes, sample Foundry screens, session trail, relations, worldbuilding, homepage builder. JSON file storage, demo sign-in.
