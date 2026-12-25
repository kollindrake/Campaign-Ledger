# One campaign, starting blank

One Campaign Ledger deployment is one campaign: one knowledge base, with its own members, directories, entries, templates, calendars, timelines, relations, themes and homepage. More campaigns run as separate deployments (for example one GitHub Codespace each), each with its own app, PostgreSQL database, configuration and storage.

The app gives you the tools; you decide the structure. Nothing about genre, game system or how a world "should" be organised is built in.

## A new installation

The first start on an empty data file or empty database creates:

- one campaign, named by `LEDGER_CAMPAIGN_NAME` (default "My Campaign"), with its address taken from the name;
- no accounts: the Master User is created on `/setup` while `INITIAL_SETUP_ENABLED=true` (see docs/authentication.md);
- the roles `@everyone`, Assistant Game Master and Game Master, all editable (see docs/accounts-and-roles.md).

Nothing else: no directories, entries, characters, locations, factions, templates, relationship types or sample content. Rename the campaign later in **Campaign Settings → Dashboard Settings**.

### Demonstration mode

Demo content is written only when demonstration mode is on at the first start:

| Setting | Demo |
| --- | --- |
| `LEDGER_DEMO=true` (or `LEDGER_DEMO_SEED=true`) | The Long Spring |
| `LEDGER_DEMO=ninefold-tide`, `glass-prairie` or `cinder-atlas` | that campaign |

The demo is a single campaign too. Demonstration mode never touches a ledger that already exists.

## Directory Manager

**Campaign Settings → Directory Manager** manages the knowledge base hierarchy that the sidebar's **World** shows. (It replaces the former World directory tab and the world explorer; there is one directory system.)

| | Limit | Order |
| --- | --- | --- |
| Top-level directories | 6 | by hand (drag and drop, or the up/down buttons) |
| Directories inside one directory | 6, at every level | by hand |
| Entries | none | always A to Z |

- **Create** a top-level directory with the form at the top; **+** on a directory adds one inside it. Both disappear or turn off when the level is full.
- **Drag** a directory by its grip: drop on the upper or lower edge of another to place it before or after, or onto its middle to move it inside. A full directory, the directory itself and anything inside it refuse the drop. Keyboard users have the up/down buttons and **Where it sits** in the directory's settings.
- **Rename** with the pencil; **Archive** hides a directory and everything inside from players and the sidebar and frees its place; **Restore** needs a free place. **Delete** is offered only for an empty directory.
- **Settings** (the cog, or the directory's name): address, icon, colour, description, landing page text, permissions, and the default kind and page template for new entries made there.

The limits are checked on the server for every create, move and restore, so no form or script can get around them. A ledger from before this release that already has more than six at a level keeps every directory; that level takes no new ones until it is back under six. Reordering always works.

## The World sidebar

- Directories in their hand order, each expandable; directories inside before entries; entries A to Z.
- Which directories are open is remembered in your browser. The directories above the page you're on open by themselves, and the current entry or directory is highlighted.
- Entries in no directory sit at the World root. Sessions, calendars, timelines and events have their own sidebar groups, so they appear in the World only when filed in a directory.
- Everyone sees only what they may open: a GM-only or archived directory, and everything in it, is invisible to players.
- Changes in the Directory Manager show in the sidebar straight away.

`/c/{campaign}/w` lists the top-level directories; `/c/{campaign}/w/{directory}` is a directory's landing page with its text, the directories inside and its entries.

## Filing entries

Every entry editor has a **Directory** selector: the new and edit forms, and **New entry** in the relations web. It lists every directory you may use, indented, and spells out the full path of the one chosen ("World / Geography / Harbours"). Choose "World (not in a directory)" to leave an entry unfiled. **New entry here** on a directory page (and in its settings) starts with that directory chosen.

Any entry can go in any directory, whatever its kind or template. Moving an entry never changes its id, so internal links, backlinks, relations, properties, bookmarks, and timeline, calendar and Foundry references all keep working.

## Permissions

What exists today:

| Source | How |
| --- | --- |
| Roles | GM or player, per campaign member. GMs see everything. |
| Directories | "GMs only" hides the directory and everything inside it from players, inherited down every level. Archived directories behave the same. |
| Entries | "GM only" on the entry; a GM-only parent page hides its child pages. |

Moving an entry or directory changes what players see immediately: the effective restrictions are recalculated from the tree on every change.

Still to come with real accounts and the permission engine (Phase 4): restrictions by individual **user account**, by **group**, and by **character assignment**. Accounts, sign-in and system roles are in place (docs/authentication.md); the permission engine builds on them.

## Upgrading an existing ledger

There is no data version bump and no schema migration; nothing is rewritten or deleted.

- **Several campaigns in one ledger** (anything from before this release, including the old four-campaign demo): all are kept. The deployment serves `LEDGER_CAMPAIGN` (a campaign's address) or, without it, the first one. The others answer 404 until you move each to its own deployment:

  ```sh
  npm run ledger -- export-json all.json                              # PostgreSQL; or use data/ledger.json
  npm run ledger -- split-campaign all.json ninefold-tide tide.json   # one campaign, its world and its members
  # in the new deployment, before its first start:
  npm run ledger -- migrate && npm run ledger -- import-json tide.json
  ```

- **Directories made by the worlds upgrade** (one per kind: Characters, Locations, …) stay; rename, reorganise or archive them in the Directory Manager.
- **World directory categories** (the old encyclopedia on `/w`) are kept in the data, read-only. Homepage blocks and links that point at one keep working; new ones pick directories.
- Old `/worlds/...` addresses redirect into the campaign; `/admin` goes to the Directory Manager. Page templates and relationship types are still edited at `/admin/worlds/{id}/...`, linked from the sidebar's Campaign Settings group.
