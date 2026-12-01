# World presentation homepage

A campaign can present itself as a world: a hero banner, a primer for new players, an encyclopedia of categories, calendars, timelines, maps and entry cards. It is the fourth dashboard layout, **World presentation**, next to Exploration, Session and Directory. The other three are unchanged.

The demo campaign **The Cinder Atlas** (`/c/cinder-atlas`) uses it, with a published homepage, a directory and a dark theme.

## Turning it on

1. Open **Campaign settings → Homepage builder** (`/c/:slug/appearance/homepage`, GM only).
2. Build the page. Changes autosave as your private draft and the preview on the right refreshes.
3. Press **Publish**. With "switch this campaign's dashboard to the World presentation layout" ticked, the dashboard layout changes at the same time. You can also pick the layout in **Dashboard settings**.

Until a GM publishes, the World presentation layout shows the World Encyclopedia preset.

## The builder

- **Presets**: World Encyclopedia, Campaign Dashboard, Adventure Hub, Historical Archive, Character Directory and Blank. Choosing one replaces your draft (the published page is untouched until you publish). **Restore default** goes back to World Encyclopedia; **Discard** drops your draft.
- **Page**: width (content column, wide or full) and spacing between rows.
- **Rows** have 1 to 4 columns from eight templates (one column, two equal, wide and narrow, narrow and wide, three quarters and one, three equal, wide centre, four equal). Each row can be reordered by drag or the arrow buttons, duplicated, removed, made GM only, set edge to edge (*bleed*), and given its own gap, space above and vertical alignment. Changing the number of columns never deletes blocks: they move into the remaining columns.
- **Blocks** are dragged between columns or moved with the arrow buttons. **Add block** opens the block library with search. The settings panel shows only the fields that apply to that block (for example, *Tags* appears only when the source is "By tag"). Every block has a title, a show-title switch, visibility (everyone or GM only), show on (all, desktop only, phone only) and an optional collapse toggle.
- **Preview** at desktop, tablet and phone widths. Hover a block in the preview and press **Edit** to jump to its settings.

**Nesting**: add a **Columns** block (Layout group) to any column to split it into 2 to 4 columns of its own, with their own widths and gap. Drag blocks in and out, or use the arrow buttons: ↑ at the top of a nested column moves a block out above the Columns block, ↓ at the bottom moves it out below. Columns can't be nested inside columns, and nested columns stack on narrow screens. Duplicating or removing a Columns block includes everything inside it. Rich text has its own `:::columns` layout too (see below).

## Blocks

| Group | Blocks |
| --- | --- |
| Layout | Columns (nested columns inside a column) |
| Presentation | Banner (title, subtitle, author, in-world date, logo, up to four buttons), Campaign header |
| Text | Welcome (campaign intro, drop cap), Notes (rich text), Heading, Quote, Callout, Divider, Spoiler, More detail (collapsible) |
| Entries | World primer, Featured, Explore (card gallery), Entries (list), Characters (portraits), Directory (by kind), World encyclopedia, Recently updated, New in the world, Wander the world (random entry), Related |
| Media | Image, Gallery (with lightbox), Map (uploaded image, markers, zoom, full screen), Listen (https audio link), Watch (YouTube or Vimeo, loaded only on click, privacy-enhanced domains), Logo |
| Campaign | Calendar (month grid and upcoming), Timeline (dated events from a calendar, or one of your timeline entries with its eras), Coming up, Recent sessions, Previously on, The world so far (statistics), Quick links, On this page (table of contents) |

Entry collections pick entries by hand, by kind, by tag or from a directory category, sort them, and page them with **Show more**. Cards come in seven styles: standard, compact, featured, horizontal, overlay, portrait and text only.

**Wander the world** opens `/c/:slug/random`, which redirects to a random entry the viewer can see. A block can limit it to certain kinds or tags.

**Maps**: the Ledger has no map module yet, so the Map block uses an uploaded image. GMs click the image in the builder to place markers, each linked to an entry and visible to everyone or GM only. With no image, the block shows an empty state.

## World directory

**Campaign settings → World directory** (`/c/:slug/appearance/directory`) organises existing entries into nested categories (up to five levels). Categories only *point at* entries; nothing is copied, and an entry can be in several categories. Each category has a name, description, icon, visibility, hand-picked entries (in your order) and optional automatic rules (all entries of some kinds, or with some tags). Drag to nest or reorder, or use the arrow and indent buttons. The starter set (Geography, History, People, Culture, Technology and magic) is a quick start.

When the directory is on, members get:

- `/c/:slug/w`, the encyclopedia index with search across category names and the entries they list;
- `/c/:slug/w/:category`, a landing page with breadcrumb, subcategories and paged entries;
- optionally, the top-level categories in the sidebar.

Counts and lists only include entries the viewer can see.

## Viewing modes

The sidebar's **View** switch (GM sees all three, players see the first two):

- **Manage**: the normal app with sidebar and GM controls.
- **Present**: a clean reading layout with a top bar instead of the sidebar, without admin buttons or the "GM only" labels. It still shows whatever *you* can see, so a GM sharing their screen with players should use **As player** instead.
- **As player**: the GM sees the campaign exactly as a player would. This is enforced on the server (the GM's role is treated as player for that campaign while the mode is on), not just hidden in the page. A banner offers **Exit player preview**.

The choice is a per-campaign cookie. There is no anonymous access: every page still requires a campaign member.

## Visibility rules

- Players never receive GM-only rows, blocks, map markers or categories, and never receive entries they can't see, including their ids. Block settings stay on the server; the page gets only the resolved, filtered view (`resolveHomepage` in `src/lib/server/homepage.ts`).
- "Show more" (`/c/:slug/home.json`) and random entry look the block up on the server and refuse GM-only blocks for players.

## Rich text

Entry bodies and text blocks store Tiptap-compatible JSON. The editor accepts a shorthand:

| Write | Get |
| --- | --- |
| `## Heading`, `### Subheading` | Headings (with anchors for On this page) |
| `**bold**`, `_italic_`, `++underline++`, `~~strike~~`, `` `code` `` | Inline marks |
| `[[entry-id]]` or `[[entry-id\|label]]` | Link to an entry (shown as "Unknown" to viewers who can't see it) |
| `- item`, `1. item` | Lists |
| `> quote` then `> — Author` | Quote with attribution |
| `---` | Divider |
| `![alt](file "caption"){wide}` | Uploaded image (files only, no outside URLs) |
| `\| a \| b \|` rows | Table (first row is the header when followed by `\| --- \|`) |
| `{center}` or `{right}` at the end of a paragraph | Alignment |
| `:::callout lore Title` … `:::` | Callout (note, lore, warning, danger, success) |
| `:::spoiler Label` … `:::` | Spoiler, hidden until clicked |
| `:::details Summary` … `:::` | Collapsible section |
| `:::columns` … `+++` … `:::` | Side-by-side columns |

No HTML is ever stored or rendered, and nothing in rich text can run script.

## Data

Everything is stored on the campaign as optional fields, so older data files load unchanged (no migration):

- `campaign.homepage`: `{ published: { layout, publishedAt, publishedBy } | null, drafts: [{ userId, layout, updatedAt }] }`
- `campaign.directory`: `{ enabled, title, showInSidebar, categories: [...] }`
- `campaign.layout` may be `'world'`.

A layout is `{ rows, spacing, width, preset }`; a row is `{ id, widths, columns: [{ id, blocks }], visibility, bleed, gap, space, align }`; a block is `{ id, type, title, showTitle, visibility, showOn, collapsible, startCollapsed, settings }`. Everything is normalized on read and on save (`src/lib/home/layout.ts`, `src/lib/home/registry.ts`, `src/lib/home/directory.ts`), so unknown block types, bad settings, cycles in the directory and oversized input are repaired rather than trusted. These map directly onto relational tables for the planned PostgreSQL move (homepage rows and blocks, directory categories and a category–entry join table).
