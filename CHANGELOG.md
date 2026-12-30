# Changelog

Application versions follow semantic versioning; before 1.0 a minor release may need a data migration, and its entry says so. Data versions and schema migrations are listed with each change. See docs/production/architecture.md.

## Unreleased

### Added: permissions for one member
Data version 22, no schema migration. Nobody's access changes with the upgrade. Older versions refuse the upgraded data, so make a backup first.
- **Accounts & Roles → Members** has a **Permissions** section for each member: Inherit, Allow or Deny for every permission across the campaign, and each directory with the exceptions set there. Every line gives the result and why, such as "Cannot view — denied by member override in Settlements".
- Role rules apply first, then the member's campaign-wide setting, then the one on the directory. Inherit clears a setting.
- **Directory Manager → Permissions** gives the same reasons, says which synced directories a change reaches, and links to the member's campaign-wide settings. **Roles** lists the directories each role can open.
- A directory that isn't open to everyone is marked **Private** in the World pages instead of "GM only".

### Fixed: names of directories a member can't open
No data version or schema migration.
- The link menu's paths, a calendar's parent, the template pages, the dashboard's calendar list and old `/worlds/…` addresses no longer give away a directory or entry the viewer can't open. Images on a directory's landing page load only for members who can open the directory.

### Added: banners at the top of entries
No data version or schema migration. An older build ignores the banner settings.
- Every entry opens with a wide banner across the top of the page with its name in large letters, for members and on the public site. A new **Banner** section under **Name, summary and settings** uploads an image or picks one already uploaded, and sets the part kept in view, the height and whether the name shows.
- Entries without a banner image show their generated landscape, or else the campaign's banner artwork, as a shorter strip. The banner can be turned off for an entry.
- A banner image can be loaded only by people who can read the entry, like its picture.

### Added: video and audio in entry text
No data version or schema migration. An older build shows a video or audio line as plain text.
- **Video** and **Audio** in the text editor upload a file from your device and put a player in the text, with a title, a caption and a position. Files can also be dropped or pasted into the text.
- MP4, WebM and MOV video; MP3, M4A, OGG, WAV and FLAC audio; up to 250 MB each (`MAX_UPLOAD_SIZE_MB` lowers this). The editor refuses a file the browser can't play.
- Players and visitors can load a file only from an entry they can read, and never one inside a GM secret. See `docs/markdown.md`.

### Fixed: infobox columns
No data version or schema migration.
- Words in an infobox row no longer break in the middle, and a row with one value uses the full width when another row has two. The form's preview is as wide as the box on the page.

### Changed: "Mentioned in" sits beside Properties on entry pages
No data version or schema migration.
- **Mentioned in** moved from the side column to the row under the text, to the right of **Properties** and equally wide. Where the two don't fit side by side they stack, and on phones "Mentioned in" is the row after Properties.
- The side column only takes up space when it has something in it (relations, members, reminders, pinned properties and so on). Without it, an infobox on the right moves to the edge of the page and the text gets the room beside it.
- In a half-width Properties section, each property's labels and controls go on a line under its name and value.

### Added: infoboxes
No data version or schema migration. An older build leaves infoboxes out of the page, and saving an entry's text there removes them.
- **Infobox** in the text editor adds a Wikipedia-style box to any entry: a title, a picture with a caption, labelled rows, sections, links and a shaded line, filled in with a form and a live preview. It can sit right or left of the text or across it, and the box or its sections can have a hide button.
- Entry links, GM secrets, history and the public site work inside it as in the rest of the text. See `docs/markdown.md`.
- `<br>` starts a new line inside any table cell.
- Fixed: a link such as `((Name|other words))` in a table that matches no entry no longer splits its cell in two.

### Changed: pictures are added in the text
No data version or schema migration.
- **Picture** in the text editor (before: Image) opens a form with a caption, a description, a position and a preview. Right and left make a small framed picture that the text runs beside; before, the text only did so when the entry had an infobox. With the cursor on a picture's line, the button edits or removes it.
- The Add picture, Change picture, Picture settings and Remove picture buttons are gone from the entry page. Pictures already on entries still show and are managed under **Name, summary and settings → Entry image**.

### Added: reset the database for development
No data version or schema migration.
- `npm run host:reset` deletes the database and uploads and starts an empty ledger. It asks first, makes a backup, and deletes nothing unless that backup reads back. See `DEPLOYMENT.md`.

### Fixed: setup code missing from `host:status`
No data version or schema migration.
- `npm run host:status` and `host:start` show the setup code again while there is no Master User, and stop showing it as soon as one exists.

### Added: sidebar cover image
No data version or schema migration.
- **Campaign Settings → Appearance → Branding → Sidebar cover image** sets the picture behind the campaign name in the sidebar, separately from the banner and the public site. Upload one or pick an image already in the campaign, choose the focal point, see the crop in a real-size card, and restore the default artwork. It follows Preview, Publish, Discard and Restore like the rest of the theme.
- Without an image, or when it can't be loaded, the campaign's cover art shows as before. The card shades uploaded pictures so the name stays readable over any of them. See `docs/appearance.md`.

### Added: a layout made for phones
No data version or schema migration.
- **Phones have their own design**, on the same addresses and with the same permissions: tabs for Dashboard, World, Rules and Search, a More menu with the account controls, a flat dark look with larger text, and Save in a bar above the keyboard. Each tab returns to where it was left.
- **Dashboard** starts with the last session, bookmarks and recent changes. **Entries** show the text first and keep details, properties and relations in sections that open. **Search** shows results as you type and can look in the rulebooks.
- **Rulebooks** read as one column with Contents, page number and search in one bar. **Maps** have labelled tools along the bottom and marker details in a panel. **Campaign Settings** pages are picked from one list, and wide tables are cards.
- Upright tablets and phones on their side get the same layout with the tabs in a rail on the left. Wider screens keep the desktop layout, which looks as before. See `docs/mobile.md`.

### Fixed: portraits without colours
No data version or schema migration.
- A generated picture lost its colours on phones when the hidden sidebar held the same picture.

### Changed: Campaign Ledger typography
**Data version 21, no PostgreSQL schema migration.**
- Digital Rust uses Share Tech for headings, Roboto for long-form content, and Inter for the interface. Campaigns using the former default font choices pick up the new defaults.

### Fixed: opening a rulebook changed the sidebar's look
No data version or schema migration.
- The PDF viewer's own stylesheet reached the whole app: after opening a rulebook, the sidebar turned into a narrower grey-purple box with rounded corners until the page was reloaded. Those styles now stay inside the reader.

### Added: two-page layouts in the rulebook reader
No data version or schema migration.
- **Page layout** next to Zoom: Single page, Two pages, or Two pages with cover (page 1 alone). Whole page and Page width fit the spread, and the fit follows Contents, the window size and full screen.
- The layout is remembered per rulebook in the browser, with the page and zoom. Narrow readers show one column until there is room again. See `docs/rules-library.md`.

### Changed: logging out opens the public site; theme presets removed
**Data version 20, no PostgreSQL schema migration. Back up before updating: older versions can't open the upgraded data.** The upgrade runs by itself at the first start.
- **Signing out** ends the session as before and then opens the public site (`/`), which has the Log in button. It respects a configured base path. Signed-in pages are no longer kept by the browser, so Back after signing out asks you to sign in.
- **Appearance** no longer has theme presets: Digital Rust is the built-in look. Custom CSS (the tab was called Advanced CSS), saved themes, import and export, and every other setting stay.
- **Themes saved from a preset** go back to the built-in look and keep their custom CSS, images and settings changed on top. The version that was live is in the history under Restore. Themes with your own colours are not changed.
- The Cinder Atlas demo campaign uses the built-in look.

### Changed: account types, roles, a public site and the Digital Rust look
**Data version 19 and PostgreSQL schema `0010_accounts_and_roles`. Back up before updating: older versions can't open the upgraded database.** The upgrade runs by itself at the first start.
- **Account types**: Campaign Owner is now **Master User** (still exactly one, still always two-factor). **Operator User** is a member with `Administrator`. Everyone else is a **Standard User**.
- **Accounts & Roles** (Campaign Settings, was User Management): a member list, any number of roles per member, and a role list you can reorder, with permissions, colour and separate listing. You can only manage members and roles ranked below you. `docs/accounts-and-roles.md` has every rule.
- **Directory permissions** in the Directory Manager: Allow, Inherit or Deny per role or member. A directory inside another is synced with its parent until you customize it.
- **Existing accounts keep their access**: Game Masters and Assistant Game Masters become Standard Users with a role of that name; nobody becomes an Operator User. Ids, passwords, two-factor, sessions, invitations and the audit log are unchanged. Import and map rights for assistants are now role permissions.
- **Public site**: `/` is open to visitors. It shows only the campaign's name and artwork until you use **Publish to public site** on an entry or turn on more under Campaign Settings → General → Public Site. Private entries, their names and their images are never sent. After signing in you go to the page you were trying to open, if you may open it.
- **Digital Rust look** for every page: a green phosphor display in dark hardware, for every reader whatever their light or dark mode; and Lucide's Orbit as the default icon. Themes you customized, uploaded logos and icons are kept; themes still on the old defaults move to the new ones. The new heading font is `@fontsource/chakra-petch`.
- **Fixed**: paragraph fields sent their raw text to the browser, which could name hidden linked entries and include secrets. Readers now get only what they may see.

### Added: more Lucide icons for map pins
No data version or schema migration.
- **Map markers and marker categories can use 83 icons** (was 26), including **Building complex** and **Bridge**, plus church, shop, warehouse, lighthouse, grave, wall, signpost, route, trail, ship, sailboat, forest, palm, farmland, spring, fishery, tavern, inn, market, mine, smithy, battle, haunting, magic and more. The pickers group them under Settlements & buildings, Roads & travel, Nature, Inns & trade and Danger & mystery, with a name on hover.
- Existing markers and categories keep their icons. The new icons ship only with map pages (`src/lib/map/icons.ts`), not every page.

### Added: featured entry images (Entry image section, infobox layouts)
No data version or schema migration (`Entry.figure` is optional; entries without it use the defaults).
- **Entry image section** on every entry's edit page (all kinds): upload an image or pick one already uploaded to the campaign, preview it before saving, replace or remove it, and add alt text, a caption, the artist and a source link.
- **Placement:** Left or Right (the picture beside the summary, the entry's details and its pinned properties, like a wiki infobox), Center, Full width, or Hidden (kept for cards, search and links but not shown on the page). Characters and other kinds default to Left, places to Full width. Phones stack the picture above the details.
- **Display settings:** size, shape (original, square, portrait, landscape), contain or cover, which part stays in view, border and shadow, corners (theme, square, extra round), caption and artist visibility. Everything uses the campaign theme's colours, fonts, borders and radius. Clicking the picture opens a larger view.
- **Sized copies:** `/c/:slug/theme-assets/:file?w=<width>` serves a WebP copy (made once, kept in `uploads/<campaign>/thumbs/`, so backups include it); thumbnails in links, lists, cards, search and the relations web load small copies with a 2x copy for sharp screens. Originals and transparency are kept. Entry pictures are uploaded as is (up to 15 MB) and checked on the server to really decode.
- `scripts/verify-entry-figures.mjs`: 34 end-to-end checks with desktop, tablet and phone screenshots.

### Added: pictures and images on character, place and every other entry
No data version or schema migration (`Entry.picture` is optional).
- **Entry pictures:** GMs upload a picture for any entry from its page (Add picture, Change picture, Remove picture). It replaces the generated portrait or scene in the header (wide banner for places) and shows in link thumbnails, cards, search and the relations web.
- **Images in the text:** besides the Image button, GMs can paste or drop image files (several at once) into the Markdown editor; the New entry form can upload images too.
- **Private images:** players only load images of entries they can read; images in GM-only entries or inside GM secrets are a 404 for them. Settings images (theme, banner, homepage, login, 404) are unchanged.

### Changed: entry links by name, and readable entry addresses

Data version 18 (in-memory upgrade, no PostgreSQL schema migration: identifiers live in the existing `slug` column, old addresses in `slug_redirects`).

- **Link entries by name**: write `((The Red Olive Grove))`, `((The Red Olive Grove|other words))` or `!((The Red Olive Grove))` (embed). Stored text keeps the entry's id, so renaming an entry never breaks a link and every link shows the current name. Readers see the name as a link; the parentheses appear only in the editor. The older `[[…]]` form is still read everywhere and shows as `((…))` in the editor once saved.
- **Typing `((` opens an entry menu** (name, icon, directory path, and the identifier where two entries share a name). ↑ ↓, Enter, Esc. Only entries the author may see are offered.
- **Every entry has a unique identifier** shown in the entry editor: suggested from the name (lowercase, underscores, no leading "The"/"A"/"An"), editable, unique within the world. A duplicate is reported as you type, blocks the form, and is refused by the server: "An entry with the unique identifier 'red_olive_grove' already exists. Please choose a different identifier."
- **Entry addresses use the identifier**: `/c/my-campaign/e/red_olive_grove`. Old `/e/<id>` addresses and old identifiers redirect (308) to the current one, after the visibility check, so an address never reveals a hidden entry.
- **Shared names**: a `((Name))` that matches several entries stays unlinked and the editor lists it with each candidate's directory path and identifier; picking one rewrites it as `((identifier|Name))`.
- **Upgrade (v17 → v18)**: identifiers made from names are made again by the new rules (`the-lamplit-quay` → `lamplit_quay`); hand-chosen ones keep their words with underscores. Every old address is kept as a redirect. Links, relations, backlinks, directories, GM notes, revisions and permissions point at ids and are unchanged.
- **Data Import** reads a Unique Identifier column and `((Name))` links, and step 5 reports duplicate identifiers and missing or ambiguous links.

### Added: Rules library (PDF rulebooks)
No data version or schema migration (rulebooks are stored on the campaign; files in the upload folder under `rulebooks/`).
- **Rules** in the sidebar opens a library of the PDF rulebooks for the campaign's game system, grouped by shelf, with a cover drawn from each PDF's first page.
- **Reader** built on Mozilla PDF.js (`pdfjs-dist`): table of contents and page thumbnails, page box and `?page=` links, zoom presets, buttons, keyboard, Ctrl/⌘ + wheel and pinch, full-text search with highlights, match case and whole words, working links, download and full screen. It remembers the last page per rulebook and works on phones.
- **Game Masters and Assistant Game Masters** upload (up to 250 MB, sent in small pieces so `BODY_SIZE_LIMIT` needn't change), edit, set **Players and Game Masters** or **Game Masters only**, and delete. Players see only shared rulebooks; everything else is a 404, files included. See docs/rules-library.md.

### Removed: Campaign Ledger signature at the foot of every page
No data version or schema migration.
- **The book and "Campaign Ledger" wordmark footer is gone** from every page (sign-in, setup, invitations, campaign pages, 404 and error pages). Pages get back their usual bottom padding. Its artwork, component, docs/branding.md and `scripts/verify-site-branding.mjs` are removed. The small "Campaign Ledger" label above the campaign name on the sign-in card is removed too. The app's name in page titles, campaign logos and site icons are unchanged.

### Changed: `host:restart` stops every running copy first
No data version or schema migration.
- **`npm run host:restart` (and `host:stop`) find every running copy of the app** for this folder, not just the one in `.ledger/run/app.pid`: a leftover supervisor, a bare `node scripts/start.js` / `build/index.js`, a `start --background` still installing or building, and any program of yours listening on the app's port. They get TERM, then KILL after 30 seconds. `host:restart` leaves PostgreSQL running and then starts the app the same way `host:start` does.
- **A port the script can't free** (another user's program, or a Windows program on WSL) stops the restart with a message saying how to find it, instead of a failed start.

### Changed: Replit interface work (without the hex map editor)
No data version or schema migration.
- **Dashboard preview** beside Campaign Details, Dashboard and Navigation: a local draft with the list of unsaved changes, Draft/Saved views and Reset changes. The cover shows as it is (cover and accent are set in Appearance → Theme).
- **Character portraits** are seeded DiceBear identicons; **lists, search and bookmarks** get card layouts, counts and helpful empty states; the **error page** is a card with Go back (signature kept at its foot); softer default palette and accent-coloured form controls; long campaign names wrap in the sidebar banner.

### Added: Data import
Data version 17 and PostgreSQL schema `0009_data_import` (new `import_runs` and `import_presets` tables; nothing existing changes).
- **Campaign Settings → Data Management** with **Import Data** and **Import History**. Campaign Owners and Game Masters can import; Assistant Game Masters only when turned on in Import History; Players never. Checked on the server for every call.
- **Formats**: CSV and TSV (delimiter and encoding detection, quoted multi-line fields), JSON and JSON Lines, YAML, Markdown notes (front matter, tags), Excel .xlsx and ZIP archives (size, file count and compression-ratio limits). Files are read in a Web Worker in the browser.
- **Seven-step wizard**: destination (entry kinds, items, quests, page templates, mixed; downloadable CSV/JSON templates), upload, field mapping (auto-match, combine, split, defaults, saved mappings), Refine Data (virtualized spreadsheet with undo/redo, copy/paste, filters, issue highlighting, suggested fixes and a Data Cleanup panel that previews every change), Validate and Preview (duplicates with field-level merge, directories, references, record preview), Confirm Import and results.
- **Safe writes**: batches under an idempotent import id, server re-validation, one transaction, GM-only by default, duplicates skipped unless chosen, confirmation before updating existing records.
- **Import History**: details, refined dataset and error report downloads, reuse mapping, and rollback that keeps records edited since the import unless chosen. Audit Log entries name the person as Name (Role).
- New settings `IMPORT_MAX_FILE_MB`, `IMPORT_MAX_RECORDS`, `IMPORT_ZIP_MAX_MB`, `IMPORT_ZIP_MAX_FILES`, `IMPORT_ZIP_MAX_RATIO`. See docs/data-import.md.

### Added: Campaign Ledger signature on every page
No data version or schema migration. Campaign logos, banners, covers, site icons, colours and homepages are untouched.
- **A small Campaign Ledger signature** (the orange book and the "Campaign Ledger" wordmark, 75% opacity, no link) is centred at the foot of every page: sign-in, Campaign Owner setup, invitations, two-factor pages, every campaign page (dashboard, directories, entries, characters, timelines, maps index, relations, profile, Campaign Settings), the campaign 404 page and the app's error pages.
- **Always at the bottom**: at the foot of the window on short pages, after the content on long ones, centred in the content area beside the sidebar (open or collapsed). 32px mark on desktop and tablets, 26px on phones.
- **Follows any theme**: the wordmark is the supplied artwork traced to an SVG shape filled with the theme's text colour, so it reads on light, dark and custom themes and never picks up campaign fonts; the book keeps its colours.
- **Left out** of the map viewer (it fills the window) and of the editors' preview frames. The sign-in page's old plain "Campaign Ledger" footer line is replaced. See docs/branding.md.

### Added: image-to-ICO site icon converter
No data version or schema migration: the icon is still `theme.banner.favicon`, now always an ICO file for new uploads. Existing PNG/JPEG/WebP/GIF icons keep working.
- **Campaign Settings → Appearance → Theme → Branding → Site icon** accepts ICO (used as is) or PNG, JPEG, WebP, GIF, SVG, BMP, TIFF, AVIF and HEIC/HEIF up to 10 MB, detected from the file's bytes, and converts them into one ICO with 16, 24, 32, 48, 64, 128 and 256 px images (under 1 MB).
- **Adjust site icon** dialog: Fit (default) or Fill, zoom, drag or arrow keys to reposition, transparent (default) or solid background, Reset adjustments, live previews at 16, 32, 48 and 128 px and a mock browser tab. Status shows Processing image..., Generating icon..., Icon ready or Conversion failed with the reason.
- Conversion applies EXIF orientation, keeps transparency, centres rectangular images, uses Lanczos resampling, takes the first frame of animations and drops metadata. SVGs are cleaned (no entities, scripts, foreignObject or external references) before rasterising. Images under 256 × 256 get a quality warning; damaged, unsupported and oversized files are refused with clear messages.
- **New dependencies**: `sharp` (prebuilt libvips; nothing to compile on Linux/WSL) and `heic-decode` (libheif as WebAssembly, since Sharp's prebuilt binaries have no HEIC codec). BMP is read by a small built-in decoder. All processing stays in the app. Reusable module: `src/lib/server/images/`.
- **The published icon now shows on every page**: campaign pages, sign-in, setup, error and 404 pages, through the public `/site-icon/<file>` address (only the published icon is served there). Content-hash file names bust caches, and the tab icon changes as soon as a theme is published. Without an icon, the Ledger favicon stays. See docs/site-icon.md.

### Changed: Theme → Banner is now Branding
UI wording only; settings, data fields and asset references are unchanged. The Theme tab and its references elsewhere (Login Page Builder, homepage blocks, docs) say **Branding**; inside it, **Campaign banner**, **Campaign logo** and **Site icon** keep their own labels.

### Changed: faster, smaller pages on large campaigns
No data version or schema migration. Measured on 3,000- and 10,000-entry test campaigns against main 34b479a (bench/results/tuning-f06ab8c).
- **Pages are gzipped** for browsers that accept it (HTML, JSON, CSS, JavaScript, SVG over 1 KB). `COMPRESS_RESPONSES=false` turns it off when a proxy in front already compresses.
- **Lighter icons**: icon paths are drawn as one block and their stroke settings come from CSS, so each icon carries far less markup. Every page at 10,000 entries had grown by about 660 KB since the sidebar restyle; this takes it back.
- **Sidebar**: the World tree shows the first 50 pages that are in no directory (plus the open one) and a "Show all N pages" button. **World page**: those pages are listed 24 at a time with Previous/Next.
- **Server**: the directory tree is reused across requests until something changes, an entry page builds only its own relations, and the name-sorted entry list is kept until the next change. Entry pages at 10,000 entries went from about 60 ms to 20 ms.
- **Directory Manager** sends each directory's entry count instead of every entry; **the entry editor** loads the list of entries for links after the page instead of with it (still sent up front when editing a timeline).

### Changed: the campaign theme reaches Campaign Settings
No data version or schema migration.
- **Campaign Settings, the profile page and the sidebar's account box now wear the published theme**: colours, fonts, component styles, background image and custom CSS, the same as every other campaign page. `.ledger-settings` targets only the settings area from custom CSS.
- **Plain view escape hatch:** `?appearance=plain` on any campaign page shows it without the theme (and keeps that while you click around), so a broken theme can still be fixed. Appearance → Advanced CSS links to it.

### Added: 404 Page Builder
No data version or schema migration: settings are an optional `notFound` field on the campaign.
- **Campaign Settings → Appearance → 404 Page Builder**, after Login Page Builder and with the same access as Homepage Builder: heading and message ("404" always shown), primary button label and destination (Campaign Home by default, Bookmarks, Maps, Relations or Sign In), and the Login Page Builder's background, focal point, overlay and left/centre/right layout (centred on phones).
- **Campaign 404s get the design** (unknown addresses under `/c/:slug/`, missing entries, pages the viewer can't open), still with HTTP 404. Unknown campaigns, other addresses and other errors keep the app's default error page; signed-out visitors are still sent to sign in.
- Both builders now share `SceneBuilder` (controls, previews, Save/Discard/Reset) and `PageScene` (the full-page layout). See docs/not-found-page.md.

### Added: Login Page Builder
No data version or schema migration: settings are an optional `login` field on the campaign. Sign-in, two-factor, Campaign Owner setup and `next=` redirects are unchanged.
- **Campaign Settings → Appearance → Login Page Builder**, next to Homepage Builder and with the same access: background (theme default, campaign banner that follows banner changes, or a custom image), focal point, overlay (none, solid, linear or radial gradient with colour, opacity and direction), card position (left, centre, right; centred on phones) and surface (solid, translucent, paper), and campaign name and logo toggles.
- **Desktop and mobile previews** draw the same `LoginScene` component as `/login` and never submit credentials. Explicit Save, Discard changes and Reset to defaults; nothing reaches `/login` before Save.
- **Before sign-in**, `/login/art/<file>` serves only the images the saved look shows. Missing or broken images fall back to the theme background. Installations without saved settings keep the built-in sign-in page. See docs/login-page.md.

### Changed: a polished sign-in page
No data version or schema migration. Sign-in behaviour is unchanged.
- **One branded panel**: the Campaign Ledger mark, name and campaign name head a centred panel with "Sign in" as the heading, on a faint accent wash; full width on phones.
- **"Accounts are created by your Game Master…" is gone** from `/login`.
- **Clearer form**: taller fields, a larger full-width Sign in button, a 3px focus ring on fields and the button, and the error shown as a boxed alert tied to both fields.
- The "Create Campaign Owner Account" link (only before setup) sits at the foot of the panel.

### Changed: identicon avatars replace the robots
No data version or schema migration: the stored ###username### seeds from data version 16 now draw identicons.
- **Every generated avatar is now a DiceBear "Identicon"** (CC0) with Kollin's options (ten dark solid backgrounds, ten muted solid row colours), set in `src/lib/server/identicon-avatar.ts` (`IDENTICON_OPTIONS`; bump `IDENTICON_STYLE_VERSION` when it changes). `robot-avatar.ts` is gone.
- **Generate new profile picture** and uploaded pictures work as before.

### Changed: robot avatars replace the planets (data version 16)
Data version 16, no schema migration (the seed lives on the user doc).
- **Every account's avatar is now a DiceBear "Bottts Neutral" robot** with Kollin's options (`textureProbability` 100, the twenty earthy background colours, eight eye and seven mouth variants, solid fill), set once in `src/lib/server/robot-avatar.ts` (`ROBOT_OPTIONS`; bump `ROBOT_STYLE_VERSION` when it changes). `planet-avatar.ts` is gone.
- **The seed is stored on the account**: three random digits, the username, three more digits (`482kollin917`). It is made with the account's first avatar; renaming the account later keeps the robot.
- **Generate new profile picture** on Profile → Avatar makes a new seed the same way (and switches back from an uploaded picture to the new robot).
- **Upgrade**: data version 16 gives every existing account a new robot seed; uploaded pictures are kept.

### Changed: the sidebar's World section is a compact tree
No data version or schema migration.
- **Filter box** ("Find by name or #tag") above the tree searches names, tags and text through the existing search, so it finds entries in directories that are still closed. Esc or the × clears it.
- **Two big buttons** under it: World index and Random entry.
- **Compact rows**: small carets, each directory's icon (in its colour) repeated on its entries, no guide lines. Entries stay A to Z; folders still load their entries only when opened.
- **Hidden from players**: GM-only directories and entries are dimmed with an eye-off mark.
- **Row menu (GM)**: hovering a row shows a "…" menu: Open / Edit entry; Open directory, New entry here, Directory settings.
- **Phone**: a slimmer top bar (borderless menu, name, search) and a drawer footer with Preferences, Campaign Settings and a full-width Create button for GMs.

### Changed: hosting in GitHub Codespaces and on WSL instead of Docker
No data version or schema migration. See DEPLOYMENT.md.
- **Docker and Portainer are retired**: the Dockerfile, the database image (`deploy/db`), every compose file, the GHCR publishing workflow (`container.yml`), the CI Docker build and the Compose-based `deploy/backup.sh` / `restore.sh` are gone. No more images are published.
- **GitHub Codespaces**: `.devcontainer/` installs PostgreSQL 17 and the packages when a codespace is created; every start of the codespace starts the database and the app on port 3000 by itself. `npm run host:share` (or the Ports tab) makes the port public for players.
- **One start script for Codespaces, WSL and Linux**: `scripts/codespace.sh` (`npm run host:start`, `host:stop`, `host:restart`, `host:status`, `host:logs`, `host:share`, `host:backup`) runs its own PostgreSQL on 127.0.0.1:5433 in `.ledger/`, generates the database password and encryption key there, installs and rebuilds when the code changed, waits for `/api/ready`, restarts the app if it stops, and backs up / restores the database, uploads and key as one file. `DATABASE_URL` still points it at your own server instead.
- **No `ORIGIN` needed in a codespace**: `scripts/start.js` recognizes requests forwarded for the codespace's own `*.app.github.dev` address and treats them as HTTPS with the visitor's address from `X-Forwarded-For`; everything else is plain `http://localhost`.

### Changed: smaller pages on large campaigns (performance plan, phase 4)

- The sidebar's World section arrives as folders with counts; a folder's entries load when it is opened (and again after any change, so moves and edits show at once). The folders above the page you are on open by themselves, as before.
- Entry pages no longer carry the list of every entry for the GM's editors. The list loads on the GM's first click or keypress on the page, before any editor needs it.

### Changed: less memory for large campaigns (performance plan, phase 5)

- The save snapshot keeps a short digest of each row instead of its full text, so the app no longer holds a second copy of the whole ledger as strings. No setting, data or schema change.

### Changed: saves write only what changed (performance plan, phase 3)

- Saving a page's text, editing or creating a page, signing in and session activity no longer compare the whole ledger with the database. They declare what they edit, and only those rows (plus any added, removed or moved) are compared and written. Other changes still compare everything.
- New settings, both off by default: `LEDGER_VERIFY_WRITES=true` double-checks every tracked save against a full comparison (slower; for troubleshooting), `LEDGER_WRITE_STATS=true` logs how each save was prepared and how long it took.

### Changed: stable audit and history order (performance plan, phase 2)

- The audit log and page history keep a stable position per row. A sign-in when the audit log is at its 20,000-event cap now writes one new event and deletes the oldest, instead of rewriting all 20,000 rows; a save that pushes a page past 30 versions inserts one and deletes one. Order is unchanged, including events with the same time.
- No database migration. Rolling back to an earlier build needs `ledger renumber-history` first (see DEPLOYMENT.md, "Rolling back").

### Changed: faster page loads on large campaigns (performance plan, phase 1)

- The sidebar, dashboard and directory pages sort and look up pages with less repeated work: name sorting reuses one comparison (same order as before, including names that differ only by case or accents), relation checks look entries up by id, and the sidebar's relation count no longer builds every relation's details. A directory page builds the directory tree once instead of twice.
- "Mentioned in" (backlinks) on entry pages and the dashboard's featured page reuse each page's list of references until its text changes, instead of reading every page's text on each view.

### Changed: planet avatars
No data version or schema migration.
- **Every account's avatar is now a DiceBear "Planets" picture** (`@dicebear/core` + `@dicebear/styles`, pure JavaScript), seeded by the account's **username**, so the same username always gets the same planet. Drawn on the server at `/avatars/u/<id>.svg`; the look is set once in `src/lib/server/planet-avatar.ts` (`PLANET_OPTIONS`, bump `PLANET_STYLE_VERSION` when it changes).
- **The twelve generated styles, palettes, colour, initials and Randomize are gone** from the profile page, along with `src/lib/avatar/generate.ts`. Accounts that had picked one of them now show their planet; the old fields stay on the user doc unused until the avatar is next saved.
- **Uploading your own picture stays**: Profile → Avatar → Upload picture, and "Remove picture and use my planet" to go back. Download PNG/SVG still works.

### Changed: Campaign Settings, tooltips and Lucide icons
No data version or schema migration. Routes are unchanged (`/c/:slug/configuration/...`).
- **Configuration is now Campaign Settings** in the sidebar, page headings, tab titles, breadcrumbs and docs, still with the gear icon. Its General tab "Campaign Settings" is now **Campaign Details**, so the two names don't clash.
- **Tooltips everywhere**: one shared tooltip (`TooltipHost`, mounted in the root layout) shows on hover after a short delay and on keyboard focus for every control with `data-tip`, a `title`, or an `aria-label` on an icon-only button or link. It sits in the top layer (never clipped by dialogs or scroll areas), flips and stays inside the window, uses the theme's ink and surface colours, hides on Escape, and links extra text to the control with `aria-describedby`. Directory Manager controls have their own wording (drag, move up and down, add child, rename, settings, archive, restore, delete) and disabled ones say why.
- **Lucide icons** (`lucide` package) replace the hand-drawn set, through one registry, `src/lib/icons/registry.ts`, and the existing `<Icon>` component (sizes `sm` 16, `md` 18, `nav` 20, `lg` 24; stroke 1.75; colour from the surrounding text). Map markers use the same registry. Older icon names stored on directories, timeline markers, properties and map markers keep working through aliases.
- **Directory icon picker**: a searchable visual picker over all ~2,180 Lucide icons (name and keyword search, keyboard navigation, current icon highlighted, directory colour on the previews) replaces the text dropdown. Only the icons the app uses are in the main bundle; the full set and the search catalog load when needed. Regenerate the catalog with `scripts/icon-catalog.mjs` after upgrading `lucide`.

### Changed: plug-and-play Docker install
No data version or schema migration. See DEPLOYMENT.md.
- **One stack, no settings needed**: `compose.yml` (published image) and the new `compose.test.yml` (`dev` image, for trying it out) run the app and PostgreSQL on Compose's default network, with no external network, fixed container names, static addresses or database host port. Volume names come from the stack name, so several installs can run side by side (change `LEDGER_PORT`).
- **Secrets made on first start** and kept in the stack's `app-data` volume: the app's database password (the database container sets it on every start) and the encryption key (`/app/data/encryption.key`). `POSTGRES_PASSWORD` and `ENCRYPTION_KEY` still win when set. A missing key file on a database with data stops start-up instead of making a new key.
- **`ORIGIN` is optional**: without it, plain `http://SERVER-IP:PORT` works (forms and sign-in included); set it behind an HTTPS proxy. Blank variables passed by Compose are ignored.
- **Setup is on by default** in the compose files and closes by itself once the Campaign Owner exists.
- **Short compose files** (about 30 lines): defaults live in the images. The database runs a small image of its own, `ghcr.io/kollindrake/campaign-ledger:db-<tag>` (PostgreSQL 17 plus the account set-up script in `deploy/db/`), published with the app. The CI smoke test now starts `compose.test.yml` itself.
- **Split stacks** (`compose.db.yml` + `compose.app.yml`) stay as the advanced option.
- **Backups by stack name**: `deploy/backup.sh [STACK]` and `deploy/restore.sh DIR [STACK]` find containers and volumes by their Compose labels (`DB_STACK` for split stacks) and include the generated settings.
- `.env.example` lists only optional settings.

### Added: Docker and Portainer deployment with PostgreSQL
No data version or schema migration. See DEPLOYMENT.md.
- **Two independent stacks** for Portainer's web editor: `compose.app.yml` (the app, published image, no build) and `compose.db.yml` (PostgreSQL 17, app account without superuser rights, no host port), joined by the external network `campaign-ledger`; `compose.yml` runs both in one stack with the same names. `compose.yaml` and its one-shot migrate service are gone: the app migrates on start.
- **Production needs PostgreSQL**: with `NODE_ENV=production` the app checks its settings at start-up (database, `ORIGIN`, `ENCRYPTION_KEY`, formats) and never uses the JSON file. Database from `DATABASE_URL` or `POSTGRES_HOST`/`_PORT`/`_DB`/`_USER`/`_PASSWORD` (`DATABASE_URL` wins).
- **Start-up sequence**: connect with backoff, writer lock (waits for an old container to stop), migrations (`MIGRATE_ON_START`), schema check, data upgrade, encryption key check (refuses a different key than the database was set up with), then serve. Saves retry connection errors for about 30 seconds.
- **`/api/health`** (liveness) and **`/api/ready`** (readiness; the Docker health check). `/healthz` still works.
- **One-time setup code**: creating the Campaign Owner needs the code printed in the server log (or `INITIAL_SETUP_TOKEN`).
- **New setting names** with the old ones still read: `INITIAL_SETUP_ENABLED` (`GM_SETUP_ENABLED`), `ENCRYPTION_KEY` (`LEDGER_SECRET_KEY`), `DEMO_MODE` (`LEDGER_DEMO`), `UPLOAD_DIR` (`LEDGER_UPLOADS`); new `MAX_UPLOAD_SIZE_MB`, `LOG_LEVEL` (log lines are scrubbed of passwords and keys), `TZ`, `HOST`.
- **Image**: multi-stage, non-root, read-only filesystem, uploads in `/app/uploads`, no npm in the runtime image, fonts no longer shipped twice; built for amd64 and arm64. **GitHub Actions** (`container.yml`, replacing `release.yml`) publishes `ghcr.io/kollindrake/campaign-ledger` as `dev` (develop), `vX.Y.Z`/`X.Y.Z`/`X.Y`/`latest` (tags) and `sha-…`, after checks, tests, PostgreSQL migrations and a container smoke test.
- **JSON import** can now replace the empty starter campaign a first start creates (still refuses anything with accounts or content, and a second import).
- **Backups**: `deploy/backup.sh` (pg_dump + uploads, while running, checksums, optional key) and `deploy/restore.sh` (one transaction, asks first).

### Added: Campaign Owner, required two-factor per account (phase II, part 1)
**Data version 15** and **schema migration `0008_campaign_owner`** (role and status checks widened; unique index `users_one_owner`). See docs/authentication.md.
- **Campaign Owner** above Game Master, Assistant Game Master and Player: exactly one, made at setup (`GM_SETUP_ENABLED` as before; setup closes once the Owner exists). It can't be deleted, suspended, disabled, demoted or have its two-factor reset through User Management. **Upgrade:** the Game Master who ran setup (else the earliest active Game Master with a password) becomes the Owner; every account, password and enrolment is kept.
- **Ranks:** the Owner manages and grants Game Master and below; a Game Master manages and grants only Assistant Game Master and Player. Enforced on every action on the server, so a crafted request can't promote anyone or touch the Owner. The Security settings tab is Owner-only (`security.manage`).
- **Two-factor:** the Owner sets it up during setup and can never turn it off. Everyone else is optional by default (this replaces version 14's "Game Masters required"); a role can be made required, and a new **Require two-factor authentication** switch requires it per account. Turning a requirement on signs out accounts without two-factor; they enrol at their next sign-in. **Replace authenticator app** in Your account → Security.
- **User Management table:** Username, Display Name, Role, Account Status, 2FA Required, 2FA Status (Enabled / Disabled / Pending Enrollment), Last Login, Actions. New **Suspend** status. **Reset 2FA** revokes every recovery code.
- **Sensitive changes** (password, turning two-factor off, replacing it, new recovery codes) always ask for the current password and a code when two-factor is on.
- **Passwords:** minimum 8 everywhere, checked on the server; the browser no longer cuts long passwords short (no `maxlength`) and shows how many characters are missing.
- `scripts/verify-security.mjs` covers the Owner flow, invitations per role, optional and required two-factor, admin reset, replacing the authenticator, suspension and refused escalation; `scripts/verify-auth.mjs` follows the Owner setup.

### Added: account security (phase II, part 1)
**Data version 14** and **schema migration `0007_account_security`** (three new tables: `user_mfa`, `auth_throttles`, `security_settings`). Accounts, passwords and sessions are kept. See docs/authentication.md.
- **Two-factor sign-in** with any authenticator app (TOTP): QR code or typed key, confirmed with a code, 10 single-use recovery codes. Secrets are encrypted with AES-256-GCM (`LEDGER_SECRET_KEY`, or a key file in the new `keys` volume: back it up); recovery codes are stored as hashes. Required or optional per role (see the Campaign Owner entry above for the defaults). An account's two-factor can be reset from Accounts.
- **Your account** gets Profile, Security, Sessions and Preferences tabs: display name, avatar, password change (current password required, other sessions signed out), two-factor, recovery codes, recent security activity, every signed-in session with device, address, times and status (sign out one or all others), and sign-in preferences (stay signed in; failed-attempt notice after signing in).
- **Passwords:** at least 8 characters, passphrases welcome, no composition rules or forced changes; the 20,000 most common passwords, the username, name, email, repeats and keyboard runs are refused (`PASSWORD_BLOCKLIST_FILE` adds more). Show/hide on every password field.
- **Sign-in limits that survive restarts** and grow: an account pauses for 1, 5, 15, then 60 minutes after each 5 failures, an address after each 20; pauses always expire. Same generic message for every failure.
- **Sessions** end after inactivity (default 7 days) or the longest-session limit (default 14 days).
- **Configuration → User Management → Security**: two-factor by role, session limits, invitation and reset link lifetimes, audit retention.
- **Audit log** records sign-ins, sign-outs, failures, pauses, session sign-outs, password changes, two-factor and settings changes, with the address; never passwords, codes, secrets or tokens. Retention is configurable (default 365 days, at most 20,000 events).
- `scripts/verify-security.mjs` Playwright journey; `scripts/verify-auth.mjs` updated for two-factor.

### Added: world maps (phases 1 and 2)
**Data version 13** and **schema migration `0006_maps`** (four new tables: `maps`, `map_folders`, `map_marker_categories`, `map_markers`). See docs/maps.md.
- **Maps** in the sidebar. Game Masters (and Assistant Game Masters, unless switched off under Map permissions) create, edit, duplicate, archive and delete maps; upload map images (PNG, JPEG, WebP, GIF up to 24 MB, stored with the other uploads); nest maps in map categories; set the default map; choose the map type (world, regional, settlement, interior, dungeon, hex), scale, grid and pan and zoom limits; and control who can see each map.
- **Interactive viewer** built on Leaflet with the uploaded image only (no map services): pan and zoom, full screen, minimap, marker search, square and hex grid overlays, distance measuring, coordinates, legend, category and tag filters, layer controls and marker size. Phone and tablet layouts.
- **Markers** with name, description, icon, colour, image, linked entry, visibility, normalized coordinates, custom properties, category and tags. Click for a preview of the linked entry with a link to its page. Drag to move.
- **Marker categories** (Settlements, Locations, Organizations, Encounters, Quests, Travel, Custom to start), editable per world.
- Every map, marker, linked entry and image is filtered on the server: players never receive GM-only maps, markers or entries, and a GM-only map's image is not served to them.
- **Upgrade:** version 12 data gets the starter marker categories; nothing else changes. `BODY_SIZE_LIMIT` now defaults to 32 MB so large map images fit.
- `scripts/verify-maps.mjs` Playwright journey.

### Added: profile avatars
**Data version 12** (no schema migration: avatar preferences live on each user's doc, `users.doc` in PostgreSQL).
- **Every account has a generated avatar** from the start: abstract art seeded by the account id (cyrb128 hash into an sfc32 generator), with a style and palette picked from the id. Existing accounts get theirs when the data upgrades to version 12. Drawn as SVG, on the server and in the browser, with no external service. Twelve styles (Geometric, Organic, Monogram, Pixel Mosaic, Strata, Cosmic, Blueprint, Abstract Blocks, Crystal, Minimalist, Ink Splash, Polygonal Mesh) and twelve palettes, adapted from [profile-icon-generator](https://github.com/HenryLok0/profile-icon-generator) by Henry Lok (MIT; the notice is kept in `src/lib/avatar/generate.ts`).
- **Your profile** (click your name or avatar in the sidebar account box), for every role: live preview, style, palette, primary colour, initials, Randomize, upload a custom image (PNG, JPEG, WebP or GIF up to 2 MB, checked by its bytes, cropped to a square in the browser; stored in the uploads folder), reset to the original avatar, download as PNG or SVG. Uploads are written to the audit log.
- **Avatars throughout**: the sidebar, User Management, the audit log, the dashboard's Recently edited and roster (the player's account avatar beside the character's portrait, which stays separate), character lists and page history. `UserAvatar.svelte` falls back to the generated art if an image can't load, so an avatar is never empty.

### Added: one main branch, CI and releases
- Every earlier feature branch is merged into `main`. New work branches from `develop` (see CONTRIBUTING.md).
- GitHub Actions run the type check, tests, build, Docker build and the migration tests on PostgreSQL 17 for every pull request. A `vX.Y.Z` tag publishes `ghcr.io/kollindrake/campaign-ledger` and a GitHub release.
- ROADMAP.md is the single roadmap; docs/README.md indexes the documentation.

### Added: accounts, sign-in and User Management
**Data versions 10 and 11** and **schema migrations `0004_accounts` and `0005_gm_roles`** (four new tables: `user_credentials`, `invitations`, `auth_sessions`, `audit_log`; `users` gains `email`, `status`, `system_role`; `audit_log.actor_role`). See docs/authentication.md.
- **Every page needs a sign-in.** Sign in with username or email and password; server-side sessions in an `HttpOnly`, `SameSite=Lax` cookie (stored only as a SHA-256 hash). Sign out from the account box. The demo **Viewing as** switch and the `/viewer` route are gone, as is the sample public sign-up (`/signup` now goes to sign in).
- **Game Master setup** at `/setup`, only while `GM_SETUP_ENABLED=true` (the earlier name `ADMIN_SETUP_ENABLED` still works), and only until a Game Master account exists (enforced on the server; the sign-in link disappears too). No default accounts: new installs start with none (`LEDGER_ADMIN_NAME` is no longer used).
- **Roles**: Game Master (`game_master`, everything), Assistant Game Master (`assistant_game_master`, campaign content and GM-only material, no settings, integrations or accounts) and Player. Enforced on the server through capabilities; the sidebar and settings tabs follow.
- **Configuration → User Management** (Game Masters only): table with username, display name, email, role, status, created and last login; search, filters and sorting; create accounts with any role (no password: Pending until the invitation is used); edit; change role; generate, regenerate, revoke and copy invitation links; password reset links; disable (ends every session) and reactivate; delete. Never leaves zero active Game Masters; you can't disable, delete or change the role of your own account. Audit log of every change, attributed as "Display Name (Role)" with the name and role stored when it happened (deleted accounts stay in the log; system actions show as System).
- **Invitations**: 256-bit random, stored as hashes, single-use, revocable, regenerable, expiring (`INVITE_EXPIRY_HOURS`, default 72, or chosen per link).
- **Security**: Argon2id (WebAssembly build, OWASP parameters), rate limits on sign-in (per address and per account), invitation links and setup, same-time answers for unknown accounts, `no-referrer` on invitation pages.
- **Preview as player** is back, in the account box, for game masters.
- **Upgrade:** existing users become pending accounts without passwords (game masters as Game Masters, usernames made lowercase and unique). Run once with `GM_SETUP_ENABLED=true`: setup takes over the existing game master profile.
- `scripts/verify-auth.mjs` Playwright journey; the older `verify-*.mjs` scripts used the Viewing as cookie and need a signed-in browser now.

### Changed: one campaign per deployment, starting blank
No data version bump and no schema migration: existing data is kept as it is. See docs/single-campaign.md.
- **One deployment is one campaign.** Campaign and world switching, the world list (`/worlds`) and "Start a world" (`/admin`) are gone; old addresses redirect into the campaign. A ledger with several campaigns keeps them all; the deployment serves `LEDGER_CAMPAIGN` (else the first) and `ledger split-campaign FILE SLUG OUT` writes any one of them to its own file for its own stack.
- **New installations start blank**: one campaign and one GM, nothing else, on the JSON file store and on an empty PostgreSQL database (which used to refuse to start). Demo content only with `LEDGER_DEMO=true` (or a demo slug), and then a single campaign. `LEDGER_DEMO_SEED=true` still works.
- **Directory Manager** replaces the World directory tab (Campaign settings: Dashboard Settings, Theme, Homepage Builder, Directory Manager). It manages the existing directory tree: create, rename, move, drag-and-drop order, archive and restore, delete when empty, icons, colours, descriptions, landing pages, GM-only permissions inherited by everything inside, default kind and page template.
- **Limits**: at most 6 top-level directories and 6 directly inside any directory, checked on the server for create, move and restore. Ledgers that already have more keep them; that level just takes no new ones.
- **World sidebar** shows the Directory Manager's tree (hand order, sub-directories before entries, entries A to Z, remembered open state, current item highlighted) instead of fixed Characters / Locations / Factions / Articles links. Unfiled entries sit at the World root.
- **Directory selector** in the entry editor (new and edit) and in the relations web's quick "New entry", with the full path. Moving an entry keeps its id, so links, relations, fields, bookmarks and timeline, calendar and Foundry references all hold; who may see it follows the new directory at once.
- The `/c/{campaign}/w` World pages show directories with their landing text; homepage directory blocks and links use directories. Legacy encyclopedia categories still referenced by a homepage keep working read-only.
- Dashboard Settings can rename the campaign and edit its tagline and introduction. Page templates and Relationship types are linked from the sidebar's Configuration group.
- **Sidebar**: Session logs sit with Dashboard, Bookmarks and Relations above the World; the Sessions heading is gone.
- **Removed: Present mode and the View switch** (Manage / Present / As player). A stale Present cookie reads as the normal view. Player preview remains on the server, with its Exit banner, but has no entry point for now.
- `scripts/verify-single-campaign.mjs` Playwright journey.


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
