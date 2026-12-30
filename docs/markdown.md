# Markdown edit mode

Every entry page (characters, locations, factions, articles, sessions, events, calendars, timelines…) opens in **Read** mode. A GM sees a **Read | Edit** switch next to Bookmark:

- **Edit** turns the text into a Markdown editor in place: a toolbar, the source, and a live preview drawn exactly as readers will see it. Choose **Write**, **Split** (side by side, on wide screens) or **Preview**; the choice is remembered in this browser.
- **Save** (or Ctrl+S) saves and keeps you editing. **Save and read** / **Done** returns to Read mode. Switching to Read with unsaved changes asks whether to save, discard or keep editing, and the browser warns before you leave the page.
- `?mode=edit` on an entry address opens it straight in Edit mode.
- **Name, summary and settings** goes to the full editor (name, tags, visibility, kind-specific fields), which uses the same Markdown editor for the text.

Players never see the switch, the editor, or the Markdown source. The save action (`?/text`) and image upload (`?/upload`) refuse anyone who isn't a GM of the campaign with a 404.

**Pictures in the text.** The **Picture** button in the editor adds one where the cursor is; see below.

**Entry pictures.** A GM can give any entry a picture of its own in the **Entry image** section of the edit page (Name, summary and settings; action `?/image`, `src/lib/components/figure/EntryImageEditor.svelte`): upload one or pick an image already uploaded to the campaign, and set alt text, caption, artist, source link, placement (left/right infobox beside the summary, facts and pinned properties; center; full width; hidden) and display (size, shape, fit, focus, border, corners). The picture replaces the generated art in the header and in link thumbnails, cards, search and the relations web. Stored as `Entry.picture` and `Entry.figure` (only non-default settings; see `src/lib/entry-figure.ts`). Thumbnails ask for WebP copies with `?w=` (see `src/lib/server/thumbnails.ts`).

**Entry banners.** Every entry's page, for members and on the public site, opens with a wide banner that carries the entry's name. It shows the entry's own banner image; without one, the entry's generated landscape (places without a picture); otherwise the campaign's banner artwork from Appearance → Theme → Branding. The **Banner** section of the edit page (action `?/banner`, `EntryBannerEditor.svelte`) sets the image, the part kept in view, the height and whether the name shows, or turns the banner off for that entry. Stored as `Entry.banner` (only non-default settings; see `src/lib/entry-banner.ts`). End-to-end check: `scripts/verify-entry-banner.mjs`.

**Who can load an image.** Uploads are served by `/c/:slug/theme-assets/:file`. An image that only entries use (`#lib/server/entry-images`) goes to players only when they can read one of those entries and the image isn't only inside a GM secret; images of GM-only entries and secrets are a 404 for them. Images used by the campaign's settings (theme, banner, homepage, login and 404 pages) stay open to every member. End-to-end check: `scripts/verify-entry-images.mjs`.

## What you can write

| Type | To get |
| --- | --- |
| `## Heading`, `### Smaller`, `#### Smallest` | Headings (`#` is treated as `##`: the page title is the only top-level heading) |
| `**bold**`, `*italic*` or `_italic_`, `++underline++`, `~~strike~~` | Text styles, which can be nested: `**bold *and italic***` |
| `==highlight==`, `x^2^`, `H~2~O`, `` `code` `` | Highlight, superscript, subscript, inline code |
| `[text](https://example.com)` | Web link (http, https, mailto, in-app `/…` paths and `#anchors` only) |
| `((` then pick (or `@`) | Opens the entry menu: name, icon, directory path, and the unique identifier where two entries share a name. ↑ ↓ to move, Enter to pick, Esc to close. Inserts `((Entry name))` |
| `((The Red Olive Grove))`, `((The Red Olive Grove\|other words))` | Entry link by display name. Saved as a link to the entry's id, so renaming the entry never breaks it, and the editor shows the current name. Readers see the name (or your words) as a link, never the parentheses; "Unknown" to readers who can't see the entry |
| `((red_olive_grove\|The Red Olive Grove))` | Entry link by unique identifier, for a name several entries share. The editor lists such links under the text and lets you pick the entry by directory path and identifier |
| `!((The Red Olive Grove))` on its own line | Embeds the entry as a card with its summary; left out for readers who can't see it |
| `[[Page title]]`, `[[entry-id\|Label]]`, `![[Page title]]` | The older link syntax, still read everywhere (old text, imports). The editor shows these as `((…))` once saved |
| `[TOC]` on its own line | Table of contents from the headings the reader can see |
| `- item`, `1. item`, `- [ ] task`, `- [x] done` | Bulleted, numbered and check lists; indent two spaces to nest |
| `> quote` then `> — Author` | Quotation with attribution |
| `\| A \| B \|` then `\| --- \| --- \|` | Table; the `---` row makes the row above a header |
| `:::callout lore Title` … `:::` (or `:::aside`) | Callout box: note, lore, warning, danger, success |
| `:::spoiler Label` … `:::` | Hidden until the reader clicks |
| `:::details Summary` … `:::` | Collapsible section; `{open}` after the summary starts it open |
| `:::infobox Title` … `:::` | Infobox: a box of facts or links beside the text; see below |
| `:::secret` … `:::` | **GM secret.** Only GMs receive it; see below |
| `:::columns` … `+++` … `:::` | Up to four side-by-side columns |
| ```` ``` ```` … ```` ``` ```` | Code block |
| `text[^1]` and, anywhere, `[^1]: The note` | Footnote, numbered and listed after the text |
| `{center} Paragraph`, `## {right} Heading` (or at the end of the line) | Alignment: left, center, right, justify |
| `---` | Divider |
| Picture button | A picture in the text: `![Alt](file.webp "Caption"){right}`; see below. Pasting or dropping image files into the text uploads them too, several at a time |
| Video and Audio buttons | A player in the text: `![Title](file.mp4 "Caption"){wide}`; see below. Files can be dropped or pasted too |
| `\` at the end of a line | Line break inside a paragraph |
| `\*` | A literal character that would otherwise format text |

Keys: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+K (link), Ctrl+Shift+X (strike), Ctrl+S (save); ⌘ on a Mac. Enter continues a list (Enter on an empty item ends it or moves it out a level); Tab and Shift+Tab nest list items. Every toolbar action is an ordinary text edit, so Ctrl+Z undoes it.

The homepage builder's text blocks accept the same Markdown.

## Pictures in the text

The **Picture** button opens a form: choose an image, write a caption and a description for screen readers, and pick where it goes. **Right** and **Left** make a small framed picture that the text runs beside, so it is placed above the paragraph the cursor is in (under the heading, if the cursor is on one). **Centred** and **Full width** go after that paragraph. With the cursor on a picture's line, the button edits or removes that picture.

Text also runs beside a picture inside a GM secret, callout, collapsible section or spoiler; in columns it doesn't. Where the text is under 34rem wide, as on phones, the picture takes the full width. The button is on every entry's editor and the New entry form. Placement is in `src/lib/text-picture.ts`; the end-to-end check is `scripts/verify-entry-images.mjs`.

## Video and audio

The **Video** and **Audio** buttons open a form like the Picture one: choose a file, give it a title (shown above an audio player, read out for a video) and a caption, and pick where it goes. With the cursor on such a line, its button edits or removes it. The line is written like a picture's; the file's extension makes it a player.

- **Formats:** MP4, WebM or MOV video; MP3, M4A, OGG, WAV or FLAC audio. The browser opens the file first and refuses one it can't play; the server goes by the file's first bytes, never its name. Files aren't converted, so an H.264 MP4 is the safest choice for video.
- **Size:** 250 MB, or `MAX_UPLOAD_SIZE_MB` when that is lower. Files are sent in small pieces (`src/lib/chunk-upload.ts`, shared with the rules library) to `/c/:slug/media`, which needs Create Entries or Edit Entries.
- **Storage:** `uploads/media/<campaign id>/`, included in backups. As with pictures, taking one out of the text keeps the file, so older versions in History still play.
- **Who can load one:** the same addresses and rules as pictures (above): a file in a GM secret or GM-only entry is a 404 for players, and visitors get only those of published entries. Players ask for parts of the file, so seeking works without loading all of it.

Links to video sites aren't turned into players. Code: `src/lib/media.ts`, `src/lib/server/media.ts`, `src/lib/components/markdown/MediaEditor.svelte`. End-to-end check: `scripts/verify-entry-media.mjs`.

## Infoboxes

The **Infobox** button in the editor opens a form with a live preview: a title, rows (a label and up to three values), sections, lines or links across the box, a shaded line and pictures. **Facts** and **Links** are two ways to start; any box can mix them. The box goes above the text, which runs beside it. The same button edits it again: the box the cursor is in, or the first one. It works wherever the editor does, including directory landing pages (without the picture upload), and shows on the public site.

The form writes a block that can also be typed:

```
:::infobox The Lamplit Quay {left} {foldable}
![The quay](file.webp "The quay at dusk")

| Other names | The Lanterns<br>Quay Nine |
| Warden | ((Oriel Fenwick)) |

:::details Traits {open}
| Depth | 6–7 fathoms |
:::

## People
((The Tidewardens))

#### A shaded line
:::
```

- After the title: `{left}` or `{full}` (right is the default), and `{foldable}` or `{folded}` for a hide button on the whole box.
- `## Heading` starts a section, `:::details Heading {open}` one with its own hide button (leave out `{open}` to start it hidden).
- `<br>` starts a new line in a value. It works in every table cell.
- A `:::secret` inside an infobox stays with the GMs. The form keeps it, and anything else it has no field for, as written.
- Where there is no room beside it (phones, narrow columns) the box takes the full width.

Its headings are left out of `[TOC]`. Code: `src/lib/infobox.ts` (form ↔ text), `src/lib/components/markdown/InfoboxEditor.svelte`, `RichText.svelte`. End-to-end check: `scripts/verify-infobox.mjs`.

## GM secrets

A `:::secret` block is removed on the server before a page is built for anyone who isn't a GM (`renderRich` in `src/lib/render-doc.ts`, called by `renderDoc`). Links inside a secret don't count as "Mentioned in" for players, and secrets are left out of plain-text summaries, like spoilers. Footnotes cited only inside a secret are numbered only for the GM.

## Storage

Text is still stored as Tiptap-compatible JSON, not Markdown (`DocNode` in `src/lib/types.ts`), so nothing needed migrating and existing entries are unchanged. New node types: `taskList`/`taskItem`, `codeBlock`, `hardBreak`, `secret`, `footnote` and `infobox`; new marks: `highlight`, `superscript`, `subscript` and `link` (with a checked `href`). `normalizeDoc` validates all of them.

`toMarkdown` (`src/lib/richtext.ts`) writes a document out for editing and `doc` parses it back. The tests in `src/lib/richtext.test.ts` check that every seeded entry, and a set of awkward inputs, come back identical after a round trip, and that text which merely looks like Markdown is escaped so it stays text.

No HTML is ever stored or rendered: the reader view maps each node to a Svelte template.
