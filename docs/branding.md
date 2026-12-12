# Campaign Ledger branding

Campaign Ledger signs every page with a small mark at its foot: the orange book and the "Campaign Ledger" wordmark. It belongs to the application, not to a campaign: no campaign setting changes it, and it never replaces a campaign's own logo, banner, cover, site icon, colours or homepage.

## Where it shows

- **Every campaign page**, from the campaign layout (`src/routes/c/[campaign]/+layout.svelte`): the dashboard and homepage, World index and directories, entries, characters, timelines, calendars, maps index, relations, search, bookmarks, profile and Campaign Settings. New pages under `/c/:slug/` get it without doing anything.
- **Pages outside a campaign**: sign-in (drawn by `PageScene`, so the Login Page Builder's design keeps it), Campaign Owner setup, invitations and the two-factor pages (`AuthPage`), the campaign 404 page (`PageScene` again), the app's error page (`DefaultError`), the "not a member" page and the world admin pages (`WorldShell`).
- **Left out** where a workspace takes the whole window or where the page is already inside a page that has one: the map viewer, the theme editor's and Homepage Builder's preview frames (`?appearance=draft`, `?homepage=draft`), and the Login and 404 Page Builders' previews. The list is `brandingHidden()` in `src/lib/branding.ts`.

Each of those layouts is a column at least as tall as the window with the signature last, so it sits at the bottom of the window on short pages and follows the content on long ones. Inside a campaign it is centred in `<main>`, so it stays centred in the content area beside the sidebar, open or collapsed.

## Look

- Book 32px high, 8px gap, 24px above and below; on phones (640px and narrower) 26px, 6px and 16px. 75% opacity. No link, no background, no border.
- The book keeps its own orange. The wordmark is filled with the theme's text colour (`--ink`), so it follows light, dark and custom themes; on a page with background artwork (sign-in, 404) it gets a thin halo in the page colour.
- The wordmark is a shape, not text, so campaign fonts and custom CSS never change its lettering. Screen readers read the signature as "Campaign Ledger".

## Artwork

- Originals, kept as supplied: `src/lib/assets/branding/master/` (`ledger-branding-light.webp` with white lettering, `ledger-branding-dark.webp` with black lettering, `logo-orange.webp`, `logo-white.png`, `site-icon.webp`).
- **Book**: cropped from the wordmark artwork (identical in both files, transparent background), scaled to 32, 64 and 96px high (`ledger-book-*.webp`, lossless WebP, never upscaled; the master is 372px high) for 1x, 2x and 3x screens.
- **Wordmark**: the lettering is pixel lettering in the Alagard typeface on a 14.875px grid, so it was traced cell for cell into one SVG path (`BRAND_WORDMARK` in `src/lib/branding.ts`), 124 × 14 cells. It is the same shape as the artwork at any size and needs no font file.
- The book files are imported through Vite, so they get content-hashed names under `/_app/immutable/` and a year-long immutable cache, and every `<img>` has explicit width and height.

## Changing it

Name, artwork, sizes and the pages that leave it out all live in `src/lib/branding.ts`; the component is `src/lib/components/SiteBranding.svelte`. End-to-end check: `scripts/verify-site-branding.mjs` (usage at the top of the file).
