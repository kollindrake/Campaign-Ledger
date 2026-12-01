# Campaign Ledger

A campaign manager for tabletop RPGs: one dashboard per campaign, with configurable sections, campaign-scoped search, bookmarks and GM-only visibility.

## Run it

Requires Node 20 or newer.

```sh
npm install
npm run dev          # http://localhost:5173
```

Open **http://localhost:5173/** first. It redirects to the exploration campaign, `/c/long-spring`.

Production build:

```sh
npm run build
npm start            # http://localhost:3000 (set PORT / ORIGIN to change)
```

`npm start` sets `ORIGIN` to `http://localhost:$PORT` unless you set it, because SvelteKit rejects form posts (bookmarks, settings) whose origin doesn't match.

## Demo data

There is no database yet. The engineering brief targets PostgreSQL; until then the whole ledger is a JSON file on the server, `data/ledger.json`, created from `src/lib/server/seed.ts` on first start. Bookmarks and dashboard settings are written back to it, so they survive refreshes and restarts. It is git-ignored.

- Reset: `npm run reset-demo`, then restart the server.
- Use another file: `LEDGER_DATA=/path/to/file.json npm run dev`.

Sign-in is simulated. The **Viewing as** menu at the bottom of the sidebar switches between demo users (a cookie). Inés Calder is GM of all three campaigns; the others are players in some of them.

| Route | Campaign | Layout |
| --- | --- | --- |
| `/c/long-spring` | The Long Spring, alternate-history Europe in 1923 | Exploration: intro, featured article, recent edits |
| `/c/ninefold-tide` | The Ninefold Tide, a harbor city with two calendars | Session: eight portraits, two calendars for the same day |
| `/c/glass-prairie` | The Glass Prairie, frontier freight on a glass plain | Directory: player characters with their players, sessions, allies |

Other routes: `/c/:slug/e/:id` (entry), `/c/:slug/k/:kind` (list by kind), `/c/:slug/bookmarks`, `/c/:slug/search?q=`, `/c/:slug/settings` (GM only).

## How it's built

- **SvelteKit 2 + Svelte 5, TypeScript**, as recommended in the engineering brief.
- **One `entries` collection** for every kind (character, location, faction, article, calendar, event, session) with small per-kind detail objects. Character-at-location links live in `entryPlaces`; GM notes live in `gmNotes` and are read only by `gmNoteFor`.
- **Rich text is Tiptap-compatible JSON.** A reference is `{type: 'ref', attrs: {entryId, label}}`; titles resolve at read time, and a reference the viewer can't see is sent without its id and shown as "Unknown".
- **One visibility rule**, `canView` in `src/lib/server/access.ts`: same campaign, not deleted, viewer is a member, and role is GM or visibility is `members`. The dashboard sections, search, activity, entry pages, references, backlinks, bookmarks and navigation counts all go through it. Hidden, deleted, other-campaign and non-member all return the same 404.
- **Dashboard configuration is stored on the campaign**: section order and titles, enabled sections, enabled navigation groups, cover image, accent colour and layout. GMs edit it at `/c/:slug/settings`.
- **Artwork is generated SVG** (`src/lib/art`): portraits, emblems and landscapes are drawn from small specs in the seed, so there are no image files or third-party assets.
- Fonts are self-hosted through Fontsource: Fraunces (headings), Literata (lore), Atkinson Hyperlegible (interface).

## Checks

```sh
npm run check        # svelte-check / TypeScript
npm test             # unit tests: visibility, search scoping, calendars, activity
```

The user journeys are scripted with Playwright:

```sh
npm i -D playwright && npx playwright install chromium   # once
npm run dev
BASE_URL=http://localhost:5173 node scripts/verify-journeys.mjs
```

Screenshots land in `test-results/journeys/`.
