# Campaign Ledger roadmap

This is the single development roadmap. Change it in a pull request when priorities change, and link the pull request that delivers each item.

**Direction:** a tabletop-specific knowledge management platform first (a replacement for Obsidian), and a campaign management platform second. Campaign information is never locked into a proprietary format.

## Development order

| Phase | Focus | Status |
|---|---|---|
| 1 | Repository consolidation, testing, backups | In progress |
| 2 | Permissions and account management | Planned |
| 3 | Editor, directory improvements, Obsidian import and export | Planned |
| 4 | Custom pages, templates, asset management | Planned |
| 5 | Background worker and Foundry integration | Planned |
| 6 | Session planning, quests and gameplay modules | Planned |
| 7 | Performance optimization and production polish | Planned |

## Priorities

| Improvement | Priority | Impact | Phase |
|---|---|---|---|
| Repository consolidation | Critical | Maintainability | 1 |
| Automated backups and restoration | Critical | Data protection | 1 |
| Granular permissions | High | User management | 2 |
| Editor autosave | High | Usability | 3 |
| Markdown import and export | High | Obsidian replacement | 3 |
| Directory management | High | Organization | 3 |
| Durable background worker | High | Reliability | 5 |
| Foundry VTT integration | High | Tabletop integration | 5 |
| Custom page layouts | Medium | Customization | 4 |
| Asset management | Medium | Organization | 4 |
| Session management | Medium | Gameplay | 6 |
| Database optimization | Medium | Performance | 7 |

## Phase 1: repository and development

- [x] One `main` branch holding the most developed version (every earlier feature branch merged).
- [x] GitHub Actions: type check, tests, build, and migrations against PostgreSQL 17 on every pull request.
- [x] Hosting in GitHub Codespaces or on WSL/Linux with one start script (`npm run host:start`); Docker images and Portainer stacks retired (Dec 2026).
- [x] Branch structure and release process written down (CONTRIBUTING.md).
- [x] Documentation index (docs/README.md).
- [ ] `develop` branch created from `main`, and branch protection on both requiring CI.
- [ ] Old `claude/*` branches and stacked pull requests closed.
- [ ] First tagged release (v0.2.0).
- [ ] Automated backups and restoration: scheduled `pg_dump` with retention, a tested restore command, and a restore drill in CI.

## Phase 2: permissions and account management

The current model is Game Master, Assistant Game Master and Player, with Assistant GMs getting broad content access. Expand it to resource-level permissions.

| Permission | Game Master | Assistant GM | Player |
|---|---|---|---|
| System configuration | Full | None | None |
| User management | Full | None | None |
| Manage world content | Full | Assigned | None |
| View private content | Full | Assigned | Assigned |
| Manage characters | Full | Assigned | Own |
| Publish content | Full | Assigned | Optional |

- Assignable to roles, individual users, characters, directories, pages and individual properties.
- Directory permissions inherit down the hierarchy, with a clear indication of where each permission comes from.
- A Game Master can preview the site as a specific player, not only as a generic Player.

## Phase 3: knowledge management (primary area of development)

Build on what exists (Markdown, backlinks, embeds, page templates, nested directories, properties, search, page history) rather than replacing it.

**Editor**
- Automatic saving and unsaved-change recovery.
- Keyboard shortcuts, command palette and slash commands.
- Side-by-side Markdown editing and preview; split-pane editing; multiple open page tabs.
- Heading outline navigation.
- Callouts and collapsible sections.
- Embedded property values.
- Drag-and-drop images.

**Obsidian compatibility**
- Import entire vaults, preserving folder structure.
- Import YAML frontmatter, tags and aliases.
- Resolve wikilinks and backlinks.
- Import image attachments.
- Export a single page or the whole campaign as Markdown.

## Phase 4: custom pages, templates and assets

**Custom page builder.** Reuse the homepage builder's block architecture (37 block types) for individual pages. Templates give different arrangements for settlements, characters, creatures, equipment, quests and organizations, which keeps the app genre-independent (Fallout campaigns, The After System). Example faction layout:

| Section | Contents |
|---|---|
| Header | Faction name, emblem, banner |
| Overview | Description and properties |
| Members | Associated characters |
| Territory | Associated locations |
| History | Timeline events |
| Relationships | Allied and hostile factions |
| Game Master Notes | Restricted information |

**Asset management.** A central media library instead of uploads managed only through pages: images, PDFs, audio and maps; folders and tags; automatic WebP conversion and thumbnails; duplicate detection; "used in" references; storage usage reporting; bulk upload; permission-aware access.

## Phase 5: background worker and Foundry VTT

**Worker.** A `campaign-ledger-worker` container for Foundry synchronization, calendar advancement, webhooks, notifications, asset processing and scheduled exports, with the job queue in the existing PostgreSQL database (no Redis). Target deployment:

| Container | Responsibility |
|---|---|
| campaign-ledger | Web application and API |
| campaign-ledger-db | PostgreSQL database |
| campaign-ledger-worker | Scheduled and background tasks |
| campaign-ledger-backup | Automated backups |

**Foundry VTT.** The repository has sample-data Foundry screens only. Build a Campaign Ledger companion module for Foundry (Campaign Ledger ↔ Foundry bridge ↔ Foundry VTT). Possible scope: character and inventory sync, actor and item references, journal sync, quest tracking, session information, calendar sync, portraits, compendium references. Each kind of information has one authority:

| Information | Primary authority |
|---|---|
| World lore | Campaign Ledger |
| Campaign timeline | Campaign Ledger |
| Session records | Campaign Ledger |
| NPC biographies | Campaign Ledger |
| Characters' mechanical statistics | Foundry |
| Inventory | Foundry |
| Combat encounters | Foundry |

## Phase 6: campaign management modules

Each one optional, switched on in Configuration, so the app doesn't get cluttered.

| Feature | Purpose |
|---|---|
| Quest Manager | Track objectives, rewards and progress |
| Session Planner | Prepare upcoming sessions |
| Session Journal | Document completed sessions |
| Campaign Tasks | Track Game Master preparation |
| Encounter Builder | Organize planned encounters |
| Rumor Tracker | Manage information discovered by players |
| Reputation Tracker | Track relationships between characters and factions |
| Handout Manager | Reveal information to specific players |
| Random Tables | Generate encounters, loot, names and events |
| Location Maps | Interactive maps linked to world entries. Under way as its own six-phase plan: phases 1 and 2 (maps, viewer, markers, permissions) are in; see [docs/maps.md](docs/maps.md) |
| Campaign Notebook | Personal notes for every user |

## Phase 7: performance and production polish

The PostgreSQL store loads the whole ledger into memory and diffs it after each change. That is fine at today's size but not for a large imported vault. Improve access paths gradually, with no rewrite:

- Direct SQL queries for frequently used collections.
- PostgreSQL full-text search.
- Paginated results and indexes for common filters.
- Revision history loaded on demand.
- Targeted updates instead of whole-ledger diffs.
- Optimistic concurrency control so simultaneous edits don't overwrite each other.

## Configuration page organization

- **General:** campaign settings, enabled modules, default preferences
- **Access Management:** users, permissions, audit log
- **Structure:** Directory Manager, page templates, property kits, relationship types
- **Presentation:** appearance, Homepage Builder, navigation
- **Integrations:** Foundry VTT, webhooks, API credentials
- **System:** backups and restore, storage management, background jobs, system information, import and export
