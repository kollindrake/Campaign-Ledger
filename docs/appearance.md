# Campaign appearance (themes)

GMs open **Appearance** in a campaign's sidebar (`/c/:slug/appearance`). Players get a 404 there.

## How it works

- Each campaign stores one **published** theme, up to 10 earlier published versions, and one private **draft** per GM (`themes` in the data file, added by the v3 → v4 migration).
- A campaign without a stored theme uses the **Ledger default**, which renders exactly like the dashboard did before themes existed. Existing campaigns need no action.
- Every standard setting becomes a CSS custom property on `[data-ledger-theme="<campaign id>"]` (see `src/lib/theme.ts`). The topbar, sidebar and main content of all three layouts (Exploration, Session, Directory) carry that attribute and read the same properties.
- The **Viewing as** account box, the sign-up page and the admin pages (Dashboard settings, Appearance, Foundry and players) are outside the themed scope, so a broken theme can always be fixed from there.

## Editor actions

| Button | What it does |
| --- | --- |
| (any change) | Updates both preview frames instantly. Nothing is saved. |
| **Preview** | Saves your draft on the server and reloads the previews. Only you see it, including when you click around inside the preview frames (they open pages with `?appearance=draft`; the server ignores that flag for anyone but the GM who owns the draft). |
| **Publish** | Makes the theme live for every member. The version it replaces goes into the history. Refused if the custom CSS can't be parsed. You're warned (not blocked) if colour pairs fail the contrast check. |
| **Discard** | Deletes your draft and reloads the published theme into the editor. |
| **Restore → Ledger defaults** | Loads the default theme into the editor (keeps any uploaded banner file). Preview or publish to use it. |
| **Restore → previous published version** | Makes the last published version live straight away. The current one moves into the history, so restoring again switches back. The first publish can be undone back to the Ledger default. |

## Controls

- **Banner**: none, the campaign's cover art, or an uploaded image (PNG, JPEG, WebP or GIF, up to 5 MB; checked by its bytes, SVG refused). Focal point, crop (zoom 1–3×), separate desktop and mobile heights, overlay colour and opacity, title position. Uploaded files are stored in `data/uploads/<campaign id>/` and served only to campaign members.
- **Fonts**: heading and body font, each with size, weight and line height. Choices are self-hosted through Fontsource (no CDN): Fraunces, Literata, EB Garamond, Lora, Merriweather, Cinzel, Atkinson Hyperlegible, Inter, Source Sans 3, plus system serif and system sans. Each has a named local fallback.
- **Colours**: page background, panels, sidebar, headings, body text, muted text, links, accent, buttons, button text, borders, keyboard focus. Unset colours follow the reader's light/dark setting. Setting any surface or text colour fixes the palette and fills the rest to match, so a half-set palette can't put light text on a light page. A readability panel shows contrast ratios.
- **Layout**: card radius, border width, shadow, content width (or each layout's own width), spacing, compact or comfortable list density.

## Advanced CSS

Custom CSS is parsed with PostCSS and rewritten (`src/lib/theme-css.ts`):

- every selector is prefixed with the campaign scope; `:root`, `html`, `body` and `:scope` mean the scope itself;
- allowed at-rules: `@media`, `@supports`, `@container`;
- refused (reported with the line number, the rest is kept): `@import`, `@font-face`, `@keyframes` and other at-rules, `url()`, `image-set()`, CSS escapes, `expression()`, `behavior`, `-moz-binding`, `position: fixed`, `z-index` above 40, and any `<` character;
- the stored text is re-scoped every time it is served, so only the scoped output ever reaches a browser.

Documented selectors:

| Selector | What |
| --- | --- |
| `.ledger-banner` | The banner across the top of the campaign home |
| `.ledger-banner-image` | The banner artwork |
| `.ledger-banner-title`, `.ledger-banner-tagline` | Text on the banner |
| `.ledger-sidebar` | Navigation column and mobile menu drawer |
| `.ledger-nav-link` | Each sidebar link (`[aria-current="page"]` for the current one) |
| `.ledger-dashboard` | The grid holding the dashboard sections |
| `.ledger-card` | Every panel or card |
| `.ledger-section-title` | Section headings |
| `.ledger-roster`, `.ledger-roster-card` | Character portraits |
| `.ledger-character` | My Character summary and page |
| `.ledger-inventory`, `.ledger-inventory-row` | Inventory section and rows (`[data-equipped="true"]`) |

The theme's custom properties (`--paper`, `--surface`, `--ink`, `--ink-3`, `--accent`, `--radius`, `--border-w`, `--space`…) can be overridden too.
