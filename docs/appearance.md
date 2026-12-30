# Campaign appearance (themes)

Members with **Manage Campaign** open **Campaign Settings → Appearance**. Everyone else gets a 404 there.

## How it works

- Each campaign stores one **published** theme, up to 10 earlier published versions, and one private **draft** per GM (`themes` in the data file, added by the v3 → v4 migration).
- A campaign without a stored theme uses the **Ledger default**, the Digital Rust look: recessed panels, solid borders and edges, deep olive surfaces and phosphor-green accents, like a green CRT set in dark hardware, with Share Tech headings, Roboto for long text, and Inter for interface controls. Its tokens are at the top of `src/app.css` (surfaces, `--field`, borders, `--well`, `--wall-w`, `--glow`, `--accent-fill`, `--accent-hover`, `--on-accent`, status colours) and its defaults in `src/lib/theme.ts` and `src/lib/color.ts`; change them there and every page follows. The upgrade to data version 19 moves saved themes that still had the old untouched defaults to the new ones; customized settings are kept.
- There are no theme presets. Data version 20 returns published themes and drafts that came from one of the old presets (recognised by its page, panel and text colours) to the built-in look. It keeps their custom CSS, images, page background, content width and settings changed on top; heading, link and accent colours too dark for the built-in panels are cleared. The version that was live goes to the top of the history, so **Restore → previous published version** brings it back. Themes with your own palette and named copies under Saved themes are not changed.
- Every standard setting becomes a CSS custom property on `[data-ledger-theme="<campaign id>"]` (see `src/lib/theme.ts`). The sidebar, the phone's bars and the main content of all three layouts (Exploration, Session, Directory) carry that attribute and read the same properties.
- Campaign Settings (every tab, Appearance included), the profile page and the sidebar's account box use the theme too: colours, fonts, component styles, background and custom CSS. `.ledger-settings` targets only the settings and profile area. The sign-in, setup, invitation and `/account` pages stay outside the themed scope.
- **Plain view.** Add `?appearance=plain` to any campaign address (Appearance → Custom CSS links to it) to see that page and the pages you open from it without the published theme, so a theme that hides or breaks something can always be fixed. A banner at the top turns the theme back on.

The default sidebar and shared panels carry a static green CRT scanline texture. It is painted behind text and controls. Custom surface palettes, Plain view, high-contrast modes and printing use flat surfaces.

### The default palette

| Role | Colour | Token |
| --- | --- | --- |
| Page background | `#091106` | `--paper` |
| Recessed surface, fields | `#0d1b0a` | `--surface-3`, `--field` |
| Panel | `#132710` | `--surface` |
| Raised or hovered surface | `#1b3616` | `--surface-2` |
| Panel borders, dividers | `#2d5423` | `--wall`, `--rule` |
| Walls of buttons and fields | `#4f943c` | `--rule-strong` |
| Accent, selection, main buttons | `#65be47` | `--accent-fill`, `--accent-d` |
| Hover, focus ring | `#92d879` | `--accent-hover`, `--focus` |
| Body text | `#dbebd3` | `--ink` |
| Secondary text | `#bdd9b1`, `#a0c791` | `--ink-2`, `--ink-3` |
| Text on bright green | `#0b1808` | `--on-accent` |
| Warning | `#e9b54a` | `--warn` |
| Error, destructive, GM only | `#ff7f6e` | `--hidden` |
| Information | `#7fbdb4` | `--info` |

A campaign's own accent replaces the greens of links, buttons and selection. On the default surfaces a dark accent, link, heading or muted colour is lightened as text until it can be read; buttons keep the exact colour. A palette with its own page, panel, sidebar or text colour is used as chosen.

## Editor actions

| Button | What it does |
| --- | --- |
| (any change) | Updates both preview frames instantly. Nothing is saved. |
| **Preview** | Saves your draft on the server and reloads the previews. Only you see it, including when you click around inside the preview frames (they open pages with `?appearance=draft`; the server ignores that flag for anyone but the GM who owns the draft). |
| **Publish** | Makes the theme live for every member. The version it replaces goes into the history. Refused if the custom CSS can't be parsed. You're warned (not blocked) if colour pairs fail the contrast check. |
| **Discard** | Deletes your draft and reloads the published theme into the editor. |
| **Restore → Ledger defaults** | Loads the default theme into the editor (keeps any uploaded banner file). Preview or publish to use it. |
| **Restore → previous published version** | Makes the last published version live straight away. The current one moves into the history, so restoring again switches back. The first publish can be undone back to the Ledger default. |

## Saved themes and files

The **Saved themes** tab holds your own copies:

- **Saved themes**: save the theme in the editor under a name (up to 24 per campaign, stored with the campaign's themes; saving with an existing name replaces it). Load, duplicate or delete saved themes.
- **Export theme** downloads a `.json` file; **Import theme** reads one back. Files never carry uploaded images, which belong to the campaign, so importing keeps the current images.

## Controls

- **Branding** (the banner, logo, site icon and sidebar cover; called Banner before): the **campaign banner** is none, the campaign's cover art, or an uploaded image (PNG, JPEG, WebP or GIF, up to 5 MB; checked by its bytes, SVG refused). Focal point, crop (zoom 1–3×), separate desktop and mobile heights, overlay colour and opacity, title position. Uploaded files are stored in `data/uploads/<campaign id>/` and served only to campaign members.
- **Branding → Sidebar cover image**: the picture behind the campaign name at the top of the sidebar, stored in the theme as `sidebar: { image, focusX, focusY }`, apart from the banner. Upload one (same rules and folder as the banner; large photos are resized in the browser first) or pick an uploaded campaign image. The picker lists only images every member may already see, because the sidebar shows the picture to everyone. The card in the editor is the sidebar's own component (`IdentityCard.svelte`) at its real size, so its crop is the real one. **Restore default artwork** goes back to the campaign's cover art, which also shows when the image can't be loaded. Theme files leave the image out, and importing one keeps the current image. The phone layout has no sidebar card, so nothing shows there. Checked by `scripts/verify-sidebar-cover.mjs`.
- **Fonts**: heading and body font, each with size, weight and line height. Choices are self-hosted through Fontsource (no CDN): Share Tech, Roboto, Chakra Petch, Fraunces, Literata, EB Garamond, Lora, Merriweather, Cinzel, Atkinson Hyperlegible, Inter, Source Sans 3, plus system serif and system sans. Each has a named local fallback.
- **Colours**: page background, panels, sidebar, headings, body text, muted text, links, accent, buttons, button text, borders, keyboard focus. Unset colours use the Ledger default, which is dark for every reader. Setting any surface or text colour fixes the palette and fills the rest to match, so a half-set palette can't put light text on a light page. A readability panel shows contrast ratios.
- **Branding** also has the campaign logo, right-aligned title, a gradient (top, bottom, left, right or radial, with colour and strength) and a decorative border, and the **site icon** (browser tab and bookmark icon: any common image is converted to a multi-size ICO, see [site-icon.md](site-icon.md)).
- **Fonts** also has heading and body letter spacing, and the interface font (buttons, navigation, labels).
- **Colours** also has primary and secondary colours; buttons use the primary colour unless a button colour is set.
- **Background**: an image behind every campaign page, Campaign Settings included, with position, repeat, size, fixed while scrolling, and an overlay colour and opacity.
- **Components**: card radius, border width, shadow, card opacity (so a background shows through), navigation style (plain, pill, underline, solid), button style (solid, outline, soft) and shape (rounded, square, pill), content width, spacing and list density.

## Custom CSS

The editor highlights CSS as you type and the previews update live. **Export .css** and **Import .css** move the stylesheet in and out; **Reset** empties it. Tab inserts a tab; press Escape, then Tab, to leave the editor by keyboard. Errors are listed with line numbers before you publish.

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
| `.ledger-sidebar` | Navigation column (desktop; phones have tabs instead) |
| `.ledger-nav-link` | Each sidebar link (`[aria-current="page"]` for the current one) |
| `.ledger-dashboard` | The grid holding the dashboard sections |
| `.ledger-card` | Every panel or card |
| `.ledger-section-title` | Section headings |
| `.ledger-roster`, `.ledger-roster-card` | Character portraits |
| `.ledger-character` | My Character summary and page |
| `.ledger-inventory`, `.ledger-inventory-row` | Inventory section and rows (`[data-equipped="true"]`) |
| `.ledger-backdrop` | The page area that carries the background image |
| `.ledger-home` | The World presentation homepage |
| `.ledger-home-row` | A homepage row (`[data-columns="2"]`, `.is-bleed`) |
| `.ledger-home-block` | A homepage block (`[data-block="map"]` names its type) |
| `.ledger-home-banner`, `.ledger-home-header` | The homepage banner and campaign header blocks |
| `.ledger-entry-banner`, `.ledger-entry-banner-name` | The banner across the top of an entry and the name on it |
| `.ledger-entry-card`, `.ledger-entry-card-title` | Entry cards (`[data-variant="overlay"]` names the style) |
| `.ledger-primer` | The World primer block |
| `.ledger-directory` | The world directory tree |
| `.ledger-widget` | Calendar, timeline, map and statistics widgets |
| `.rich-text` | Rich text; `.rt-callout`, `.rt-spoiler`, `.rt-details`, `.rt-table`, `.rt-quote` inside it |

The theme's custom properties (`--paper`, `--surface`, `--ink`, `--ink-3`, `--accent`, `--primary`, `--secondary`, `--radius`, `--btn-radius`, `--card-opacity`, `--border-w`, `--space`, `--font-ui`…) can be overridden too.
