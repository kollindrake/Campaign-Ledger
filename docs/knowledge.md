# Knowledge management

Phase 3 of the world architecture ([architecture/world-architecture.md](architecture/world-architecture.md)): relationship types, title links and embeds, page history, page templates and world search. Data version 9, schema migration `0003_knowledge`.

## Relationship types

**Manage → Relationship types** (`/admin/worlds/{id}/relationship-types`).

A relationship type is a named kind of relation for one world, such as "member of / has member". It has:

- **Wording both ways.** The relation reads "Pell member of The Low Lantern" from one end and "The Low Lantern has member Pell" from the other. A type that reads one way only has no other direction.
- **Allowed kinds at each end.** For example, characters to factions. Leave both empty to allow anything.
- **A tone**, used for the line in the relations web.
- **Fields.** Each relation of the type can record details, such as a rank, a date, an amount or a choice from a list.

Every world starts with nine types: ally of, enemy of, member of, leads, located in, parent of, sibling of, employs and owes.

On the relation form, **Kind of relation** picks a type or keeps "Describe it in my own words". Every relation can also carry a **note**. Players see the details and the note wherever they can see the relation.

Renaming a type rewrites its relations, so the list, the web, the entry pages and the homepage all read the new way. Renaming a field keeps the values already entered. A removed field's values stay on the relation, in case the field comes back. A type in use can't be deleted; archive it instead, and its relations keep it.

## Links, embeds and contents

These work in page text, directory landing text and the homepage builder's text blocks:

| Type | Get |
| --- | --- |
| `((The Lamplit Quay))` | A link by display name. Saved as a link to the entry's id, so renaming the entry never breaks it. |
| `((The Lamplit Quay\|the quay))` | The same link, with your own words. |
| `((lamplit_quay\|The Lamplit Quay))` | A link by unique identifier, when two entries share a name. |
| `!((The Rope Market))` on its own line | The entry shown as a card with its summary. |
| `[TOC]` on its own line | A table of contents built from the headings. |

The older `[[The Lamplit Quay]]` form still works. A name that matches no entry you can see stays exactly as typed, parentheses included, so nothing is lost, and links once an entry has that name; a name several entries share stays as typed until you pick one by its identifier. An embed of a page a reader can't see is left out for that reader. The contents list only has the headings that reader receives, so a heading inside a GM secret never reaches a player. Embeds count as mentions in "Mentioned in".

## Page history

Every page has **History**, next to "Name, summary and settings". It is for GMs only, because old versions include GM secrets.

- Every save of the name, summary or text keeps a version. Several saves by the same person within ten minutes count as one version. The newest 30 versions are kept.
- The first save also keeps the text as it was before, so the history always starts from the original.
- **Changes since** shows the lines removed and added between a version and the current text. **As it read** shows the version rendered.
- **Restore this version** puts the old name, summary and text back. The restore is a new version, so it can be undone too. Fields, visibility and placement don't change.

## Page templates

**Manage → Templates** (`/admin/worlds/{id}/templates`).

A template belongs to a world and shapes one kind of page. It has fields with section headings (the same field types as property kits) and starting text.

- **New pages.** Pick a template when creating a page, from a campaign's New entry form or from world administration. Without a choice, the page gets its directory's template (set in directory settings), if the directory has one.
- **Existing pages.** Use the page's settings in administration. Fields the page already has with the same name are adopted, not duplicated, and keep their values.
- **Editing a template updates every page that uses it.** New fields are added. Renamed or changed fields keep each page's value, because every field has a stable key. A removed field stays on the pages that have it, marked "No longer in {template}" for GMs, until a GM deletes it.
- **Property kits** stay as they were: campaign tools that add fields once. **Copy a property kit** turns a kit into a world template; the kit keeps working.
- A template in use can't be deleted. Archive it to stop offering it; pages keep it.

## World search

There is a search box in the world pages' top bar, and a search page at `/worlds/{world}/search`. It searches page names, summaries, tags, the full page text and field values. Every word must match somewhere. Results can be narrowed by kind, directory (including the directories inside it) and "Shared with". Each result shows a snippet around the match.

Search only covers pages, fields and campaigns the reader may see. GM secrets and spoilers are never searchable text, not even for GMs, so a search result can't reveal them. The campaign search (Ctrl K) now finds words in page text too.

## Upgrade (data version 9, schema migration 0003)

The upgrade runs on its own. Back up first, as for any upgrade (see [worlds.md](worlds.md#upgrade-data-version-8-schema-migration-0002)).

- Every world gets the starting relationship types. A relation whose wording already matches one of them exactly, in both directions, is linked to it; its text doesn't change.
- Relations get an empty note and no details.
- History, templates and the new tables start empty.
- On PostgreSQL, `0003_knowledge` adds `relationship_types`, `page_templates` and `revisions`, plus `relations.type_id` and `entries.template_id`. Foreign keys keep each type, template and version inside its own world.

## Not yet (later phases)

- Field embeds (show one field of another page inline) and autosave in the editor.
- Template layouts with tabs and columns. Templates have section headings only; there are no ready-made templates.
- New field types beyond the existing property types.
- History of field values. History covers name, summary and text.
- History is kept with the rest of the ledger (in the `revisions` table on PostgreSQL), not read on demand.
