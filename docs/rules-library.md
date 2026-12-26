# Rules library

The rules library (`/c/<campaign>/rules`, **Rules** in the sidebar) holds the PDF rulebooks for the game system a campaign uses. Members with **Manage Rules Library** upload them; everyone else reads them in the app.

## Reading

Open a rulebook from the library to read it in the built-in reader, which uses [Mozilla PDF.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`) and its viewer layer:

- **Contents**: the PDF's own table of contents (bookmarks), folded by chapter, and a **Pages** tab with thumbnails. On a phone it opens over the page and closes when you pick a section.
- **Pages**: scroll, or type a page number in the page box. `N`/`J` and `P`/`K` turn pages. A link like `/c/<campaign>/rules/<id>?page=42` opens at page 42. The reader remembers the last page, zoom and page layout per rulebook in the browser.
- **Zoom**: Automatic, Whole page, Page width or 50–400%, the zoom buttons, Ctrl/⌘ + and −, Ctrl/⌘ + wheel, or a two-finger pinch.
- **Page layout**: *Single page* (one column), *Two pages* (1–2, 3–4, …) or *Two pages with cover* (page 1 alone, then 2–3, 4–5, …). All of them scroll continuously. In a two-page layout Whole page and Page width fit the spread, and next and previous turn a whole spread, or one page when you are zoomed in past it. Switching from Single page with a fixed zoom changes the zoom to Page width, so both pages show. When the reader is narrower than 720 pixels (a phone, or a small window with Contents open) it shows one column, and the chosen layout comes back when there is room.
- **Search**: Ctrl/⌘ F, with match count, next and previous (Enter, Shift Enter), Match case and Whole words. Matches are highlighted on the page.
- **Links** inside the PDF work: internal ones jump, web links open in a new tab.
- **Download** and **Full screen**.

Pages are drawn as they scroll into view, and the server answers byte-range requests, so the first pages of a large rulebook show before the whole file has arrived. PDFs run no scripts and their forms are not editable. Password-protected PDFs can't be opened; the upload refuses them.

## Managing

**Add rulebook** takes a PDF (pick or drop it). It starts uploading at once while the browser reads the file with PDF.js: it suggests a title from the PDF's metadata, counts the pages and draws the first page for the library card. Then set:

- **Title** and an optional **description**.
- **Shelf** (optional): free text such as *Core rules* or *Supplements*; the library groups rulebooks by shelf.
- **Who can read it**: *Players and Game Masters*, or *Game Masters only*.

**Edit** changes these later; **Delete** removes the rulebook (the file goes too, unless another rulebook uses the same PDF).

## Permissions

Decided on the server in `src/lib/server/rulebooks.ts`:

- Members with **Manage Rules Library** upload, edit and delete rulebooks ([accounts-and-roles.md](accounts-and-roles.md)).
- Members without View GM-only Content, and anyone previewing as a player, see only rulebooks shared with players.
- The PDF and cover files are served (`/c/<campaign>/rules/file/<hash>.pdf|.jpg`) only to viewers who can see a rulebook that uses them. Hidden, missing and unknown rulebooks and files are all a plain 404, as are upload and change requests from players.

## Storage and limits

- The list lives on the campaign (`campaign.rulebooks`), so there is no new table and no data version or schema migration.
- Files are stored under the upload folder in `rulebooks/<campaign id>/`, named by a hash of their contents. `npm run host:backup` already includes them.
- A rulebook can be up to **250 MB** (`MAX_UPLOAD_SIZE_MB` can lower that). The browser sends it in 768 KB pieces to `/c/<campaign>/rules/upload`, so no change to `BODY_SIZE_LIMIT` is needed; the server checks the `%PDF-` header and hashes the joined file. Unfinished uploads are cleared after a day. Up to 200 rulebooks per campaign.
- PDF.js support files (character maps, standard fonts, image decoders) are served from the installed package at `/pdfjs/<version>/…`.

## Checking it

`scripts/verify-rules.mjs` walks through uploading, reading, editing, deleting, the page layouts and the player's view on desktop and phone (see its header for how to run it).
