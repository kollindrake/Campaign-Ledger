# Campaign Ledger

A campaign manager for tabletop RPGs: one dashboard per campaign, with configurable sections, campaign-scoped search, bookmarks and GM-only visibility.

Documentation: [docs/README.md](docs/README.md) · Roadmap: [ROADMAP.md](ROADMAP.md) · Branches and releases: [CONTRIBUTING.md](CONTRIBUTING.md)

## Run it

Requires **Node.js 22.17 or newer** (Node 24 or 26 is fine) and npm.

```sh
npm install
npm run dev          # http://localhost:5173
```

Open **http://localhost:5173/**. You'll get the sign-in page. A new installation has no accounts, so the first time start it with `INITIAL_SETUP_ENABLED=true npm run dev`, use **Create Campaign Owner Account** on the sign-in page, and enter the setup code printed in the terminal. See [Accounts and sign-in](#accounts-and-sign-in).

### Hosting (GitHub Codespaces, WSL or Linux)

In production PostgreSQL is the only store; `npm run dev` without a database keeps using `data/ledger.json` for development. To host a campaign, open the repository in a **GitHub Codespace** (Code → Codespaces → Create codespace): it installs PostgreSQL, builds and starts the app on port 3000 by itself. On WSL or Linux, install PostgreSQL (`sudo apt install postgresql`) and run `npm run host:start`. Players, backups, settings and moving an existing `ledger.json` into PostgreSQL: [DEPLOYMENT.md](DEPLOYMENT.md). Design and decisions: [docs/production/architecture.md](docs/production/architecture.md); P0 status: [docs/production/gap-analysis.md](docs/production/gap-analysis.md).

Outside Codespaces, put it behind HTTPS (a reverse proxy or tunnel) before exposing it to the internet.

### No native binaries

The project installs WebAssembly builds of its tooling instead of native `.node` / `.exe` files. The `.npmrc` sets `cpu=wasm32`, so npm installs the bundler's WebAssembly package (`@rolldown/binding-wasm32-wasi`) and skips the platform-specific native ones. CSS minification (lightningcss, native-only) is turned off in `vite.config.ts`. Nothing has an install script, so npm's `allowScripts` has nothing to approve. This lets the app run on machines where Windows Application Control (or a similar policy) blocks native code. The trade-off is slightly slower builds.

If you installed an earlier version of this project, delete `node_modules` and `package-lock.json` before installing again so the native packages are removed.

### Windows, step by step

1. Install Node.js 22.17 or newer from https://nodejs.org (the LTS installer is fine). Check it in a new Command Prompt with `node -v`.
2. Get the code, either way:
   - **Without git:** open the repository on GitHub, choose the branch you want, then **Code → Download ZIP**. Right-click the downloaded zip, choose **Extract All…**, and pick a folder such as `Documents`.
   - **With git:** `git clone https://github.com/kollindrake/Campaign-Ledger.git`
3. Open Command Prompt (or PowerShell) in the extracted folder: in File Explorer, open the folder that contains `package.json`, click the address bar, type `cmd` and press Enter.
4. Run:
   ```bat
   npm install
   npm run dev
   ```
5. Open http://localhost:5173/ in your browser. Press `Ctrl+C` in the window to stop the server.

To run the production build instead: `npm run build`, then `npm start`, and open http://localhost:3000/.

Production build:

```sh
npm run build
npm start            # http://localhost:3000 (set PORT / ORIGIN to change)
```

`npm start` sets `ORIGIN` to `http://localhost:$PORT` unless you set it, because SvelteKit rejects form posts (bookmarks, settings) whose origin doesn't match.

## One campaign, starting blank

One Campaign Ledger deployment is one campaign (one knowledge base). Run more campaigns as separate deployments (for example one codespace each), each with its own database and storage. See [docs/single-campaign.md](docs/single-campaign.md).

A new installation starts **empty**: one campaign, no accounts, and no directories, entries, templates or relationship types. Create the Game Master on `/setup` (see below), then build the World in **Campaign Settings → Directory Manager**. `LEDGER_CAMPAIGN_NAME` names the campaign on first start.

Without `DATABASE_URL` the ledger is a JSON file, `data/ledger.json` (git-ignored), created on first start. Uploaded images go in `data/uploads/`. An older file is migrated in place on start (`src/lib/server/migrations.ts`) after a copy is saved as `ledger.json.v<N>.bak`; nothing is deleted. A file from a newer build is never overwritten.

- **Demonstration mode:** `LEDGER_DEMO=true npm run dev` on a new data file writes one demo campaign (The Long Spring). `LEDGER_DEMO=ninefold-tide`, `glass-prairie` or `cinder-atlas` picks another.
- Start again: `npm run reset-demo` deletes the data file; the next start is blank (or the demo in demonstration mode).
- Use another file: `LEDGER_DATA=/path/to/file.json npm run dev`.

## Accounts and sign-in

Everything needs a sign-in. There is no public sign-up and no default account. Full details: [docs/authentication.md](docs/authentication.md).

1. **First Game Master.** Start with `GM_SETUP_ENABLED=true` (an environment variable; with `npm run host:start` it is on by default; the old name `ADMIN_SETUP_ENABLED` still works). The sign-in page shows **Create Game Master Account**: username, email, password and confirmation. It closes for good once a Game Master account exists. Then start without the variable (or with `false`): the link, the page and its form are gone (404).
2. **Players and assistants.** In **Campaign Settings → User Management**  the Game Master creates accounts (username, display name, email, role: Game Master, Assistant Game Master or Player) and gets a one-time invitation link to send. The player opens it, sees their account, chooses a password, and signs in.
3. From the same table: search, filter and sort; edit accounts and roles; regenerate or revoke invitations; start a password reset (another one-time link); disable and reactivate (disabling signs them out everywhere); delete. The audit log underneath records every change and who made it, as "Display Name (Role)".

**Roles.** *Game Master*: everything, including settings, integrations and accounts. *Assistant Game Master*: campaign content (entries, directories, kits, templates, GM-only material) but no settings or accounts. *Player*: what's shared with players.

The sidebar's account box shows who is signed in, has **Sign out**, and for game masters **Preview as player**.

Upgrading a ledger from before accounts: everyone in it becomes a *pending* account with no password (game masters as Game Masters). Run once with `GM_SETUP_ENABLED=true`: setup takes over the existing game master profile, keeping its campaign and bookmarks. Then invite the players from User Management.

### Demo campaigns (demonstration mode)

| Route | Campaign | Layout |
| --- | --- | --- |
| `/c/long-spring` | The Long Spring, alternate-history Europe in 1923 | Exploration: intro, featured article, recent edits |
| `/c/ninefold-tide` | The Ninefold Tide, a harbor city with two calendars | Session: eight portraits, two calendars for the same day |
| `/c/glass-prairie` | The Glass Prairie, frontier freight on a glass plain | Directory: player characters with their players, sessions, allies |
| `/c/cinder-atlas` | The Cinder Atlas, a volcanic archipelago that keeps changing shape | World presentation: built homepage, world directory, calendar, dark theme |

Other routes: `/c/:slug/e/:id` (entry), `/c/:slug/k/:kind` (list by kind), `/c/:slug/bookmarks`, `/c/:slug/search?q=`, `/c/:slug/w` and `/c/:slug/w/:category` (world directory), `/c/:slug/random` (random visible entry), and the GM-only `/c/:slug/settings`, `/c/:slug/settings/integrations`, `/c/:slug/appearance`, `/c/:slug/configuration/appearance/homepage`, `/c/:slug/configuration/structure/directories`, `/c/:slug/kits`, `/c/:slug/new?kind=…` and `/c/:slug/e/:id/edit`.

### At the table

- **Session trail.** Location, character and other entry pages list the sessions that link to them, newest first with number and date, apart from the other "Mentioned in" entries.
- **Left open.** A session can record the one thread the party left unresolved: the question, who knows, and where to follow up. GMs add or edit it from the session page; it is GM-only unless "Show this line to players" is ticked. Its links count toward the session trail. Sample lines are on session #11 of The Ninefold Tide (shared) and session #7 of The Long Spring (GM-only); run `npm run reset-demo` to get them in an existing data file.
- **Previously on.** A dashboard section showing the last session already played (by play date, so next week's prep entry doesn't jump ahead), its summary and its Left open line. It is on in The Ninefold Tide; turn it on elsewhere in Settings.

All three use only the Ledger's own entries, so they work with Foundry offline.

### Relations

- **Relations page** (`/c/:slug/relations`, in the sidebar). Every relation between two entries, for example "Captain Hollis Marr *hunts* Mags Holloway". Each has a description, an optional description for the other direction, a tone (friendly, neutral or hostile) and a "Show this relation to players" switch. Filter by name or tone. GMs add and edit relations, and can tick several to show them to players, make them GM only, or delete them.
- **Relations web** (`/c/:slug/relations/web`, "Open the web"). The same relations drawn as a graph: click an entry for a preview beside the web, click a line to read it (GMs edit it there), drag to pan, scroll or pinch to zoom, drag entries to rearrange. GMs use **Add** to create a new entry (optionally connected to the selected one) or connect two existing entries. **Download** saves the whole web as a PNG image or an A4 PDF. Entry pages list their relations with a link that opens the web on that entry.
- **Visibility.** Players see a relation only when it is shared *and* they can see both entries, so a shared line never reveals a GM-only entry (`canViewRelation` in `src/lib/server/access.ts`).
- Everything runs in the Ledger itself: the layout is a small force simulation (`src/lib/web-layout.ts`) and the PDF is written by hand (`src/lib/pdf.ts`), so there are no new dependencies and it works with Foundry offline.

Data version 6 adds the `relations` list. Existing demo data gets the sample relations on migration (only between demo entries that still exist); a ledger with its own entries starts empty.

### Worldbuilding

Full details, the data model and limits are in [docs/worldbuilding.md](docs/worldbuilding.md).

- **Timelines** (Time → Timelines). Eras and events on a central axis with alternating cards, collapsible eras, filters, drag-and-drop or button reordering, and a single column on phones. Ordered by year unless the GM arranges an era by hand.
- **Calendars and reminders.** Month, year and agenda views; leap rules, optional year zero, seasons, moons; years from −2 billion to 2 billion with no `Date` maths. Reminders can last several days and repeat yearly, monthly or weekly. A child calendar shows its parent's reminders. GMs advance the day from the calendar or the dashboard card, or switch on automatic advancement.
- **Properties** on any entry: text, number, checkbox, dropdown, paragraph, entry link, formula (`ceil(({Constitution} * {Level}) / 2)`), random, and sections. GM-only properties never leak through a shared formula.
- **Property Kits** (Campaign Settings → Property Kits): reusable property sets, applied when creating an entry, to ticked entries, or in bulk from a list.
- **Webhooks** (Campaign Settings → Integrations): signed HTTPS posts to Discord, Slack or your own scripts when entries, properties, calendars, reminders or timelines change, with retries and a delivery history. Local and private network destinations are refused, and GM-only material is left out unless a hook includes it.
- GMs create, edit and delete any entry ("New …" on each list, "Edit" on each entry). Deleted entries can be restored from their list.
### World maps

**Maps** in the sidebar: upload map images of the world, regions, cities, interiors and dungeons, organise them in nested categories and place markers that link to entries. The viewer pans, zooms, measures distances, shows coordinates, a grid, a minimap, a legend and filters, all from the uploaded image with no map services. Players see only the maps, markers and linked entries shared with them. See [docs/maps.md](docs/maps.md).

### Worlds

Campaigns are played in worlds. A world's lore (places, factions, NPCs) is shared by every campaign in it, sorted into nested directories, and readable at `/worlds/{world}`; GMs organize it at `/admin`. Sessions and player characters stay with their campaign. See [docs/worlds.md](docs/worlds.md).

Within a world, relationship types name relations both ways and record their details. Page templates give a kind of page its fields and starting text, and editing a template updates its pages without losing values. Markdown supports `((Entry name))` links, `!((embeds))` and `[TOC]`; every entry has a readable unique identifier for its address (`/e/red_olive_grove`). Every page keeps a history with a diff and restore, and world search covers names, text and fields. See [docs/knowledge.md](docs/knowledge.md).

### World presentation

A fourth dashboard layout presents the campaign as a world: a homepage built from rows, columns and 37 kinds of block (banner, world primer, entry cards, calendar, timeline, image map, galleries, callouts and more), a nested world directory over existing entries and a server-enforced player preview. GMs build it at **Campaign Settings → Homepage builder** with a live preview at desktop, tablet and phone widths. Rich text gains tables, callouts, spoilers, collapsible sections, columns and images. See [docs/homepage.md](docs/homepage.md).

### Appearance

GMs theme each campaign at `/c/:slug/appearance`: nine starting presets, saved themes, import and export, banner image and logo, fonts, colours, a page background image, component styles, and scoped custom CSS with syntax highlighting, with live desktop and mobile previews, private drafts, Publish, Discard and Restore. See [docs/appearance.md](docs/appearance.md).

### Foundry screens (sample data)

My Character and Inventory, Change linked character and the GM's Foundry and players page are **visual previews on sample data**. Foundry is not connected yet. See [docs/foundry-mock.md](docs/foundry-mock.md) for the routes and the sample codes that trigger each message.

## How it's built

- **SvelteKit 3 + Svelte 5 + Vite 8, TypeScript**, as recommended in the engineering brief. Shared code is imported with the `#lib/...` subpath import (SvelteKit 3 replaced `$lib`).
- **One `entries` collection** for every kind (character, location, faction, article, calendar, event, session) with small per-kind detail objects. Character-at-location links live in `entryPlaces`; GM notes live in `gmNotes` and are read only by `gmNoteFor`.
- **Rich text is Tiptap-compatible JSON.** A reference is `{type: 'ref', attrs: {entryId, label}}`; titles resolve at read time, and a reference the viewer can't see is sent without its id and shown as "Unknown".
- **One visibility rule**, `canView` in `src/lib/server/access.ts`: same campaign, not deleted, viewer is a member, and role is GM or visibility is `members`. The dashboard sections, search, activity, entry pages, references, backlinks, bookmarks and navigation counts all go through it. Hidden, deleted, other-campaign and non-member all return the same 404.
- **Dashboard configuration is stored on the campaign**: section order and titles, enabled sections, enabled navigation groups, cover image, accent colour and layout. GMs edit it at `/c/:slug/settings`.
- **Artwork is generated SVG** (`src/lib/art`): portraits, emblems and landscapes are drawn from small specs in the seed, so there are no image files or third-party assets.
- Fonts are self-hosted through Fontsource: Fraunces (headings), Literata (lore), Atkinson Hyperlegible (interface).

## Checks

```sh
npm run check        # svelte-check / TypeScript
npm test             # unit and server tests: visibility, search, calendars, formulas, properties, kits, timelines, webhooks, themes, migrations, homepage, directory, rich text, PostgreSQL store and import
TEST_DATABASE_URL=postgres://… npm test   # PostgreSQL tests on a real server instead of in-process PGlite
```

The user journeys are scripted with Playwright:

```sh
npm i -D playwright && npx playwright install chromium   # once
npm run dev
node scripts/verify-journeys.mjs   # BASE_URL defaults to http://localhost:5173
node scripts/verify-themes.mjs     # themes and the sample Foundry screens; start from fresh demo data
node scripts/verify-worldbuilding.mjs  # timelines, calendars, properties, kits, webhooks; start from fresh demo data
node scripts/verify-worlds.mjs     # world pages, administration, isolation; start from fresh demo data
node scripts/verify-knowledge.mjs  # relationship types, links and embeds, history, templates, search; fresh demo data
node scripts/verify-single-campaign.mjs  # blank install, Directory Manager, World sidebar, directory selector; NEW empty data file
node scripts/verify-maps.mjs       # world maps: upload, viewer, markers, permissions; see the script for setup
```

Screenshots land in `test-results/journeys/`, `test-results/themes/`, `test-results/worldbuilding/`, `test-results/worlds/` and `test-results/knowledge/`.
