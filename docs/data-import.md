# Data import

**Campaign Settings → Data Management** has two pages:

- **Import Data** (`/c/:slug/configuration/data/import`): a seven-step wizard that brings records from a file into the campaign.
- **Import History** (`/c/:slug/configuration/data/history`): every import, its details, downloads and rollback.

Data version 17 and PostgreSQL schema `0009_data_import` add two tables, `import_runs` and `import_presets`. Nothing existing changes, and the upgrade runs by itself.

## Who can import

| Role | Import Data and Import History |
| --- | --- |
| Campaign Owner | Always |
| Game Master | Always |
| Assistant Game Master | Only when an Owner or Game Master turns on **Import History → Who can import** (off by default) |
| Player | Never (the pages and endpoints answer 404) |

Every load, action and endpoint checks this on the server (`src/lib/server/imports/access.ts`); a Game Master previewing as a player has no access. Imports are recorded in the Audit Log as "Data imported", "Import rolled back" and "Import permission changed", with the person as Name (Role).

## Formats

| Format | Notes |
| --- | --- |
| CSV, TSV | UTF-8 (with or without BOM), UTF-16 and Windows-1252; quoted fields, doubled quotes, line breaks inside quotes. The delimiter (comma, semicolon, tab, pipe) is detected and can be changed. Read in 1 MB slices. |
| JSON | An array of objects, an object holding one (pick which), a keyed map, or JSON Lines. Nested objects become dotted columns (`stats.hp`). |
| YAML / YML | The same shapes as JSON; several documents in one file are read as one list. |
| Markdown | One note per file: YAML front matter becomes columns, the first `# Heading` (or the file name) the name, the text the description, `#tags` tags. A Markdown table is read as rows instead. |
| Excel (.xlsx) | Pick the worksheet; dates are read as dates; formulas give their cached values. Old .xls files are refused (save as .xlsx or CSV). |
| ZIP | Any of the above inside an archive; a folder of Markdown notes becomes one record per note, its folders the directory. |

Files are read in a Web Worker in the browser, so large files never freeze the page and never leave the browser: only the final records are sent.

## The wizard

1. **Select Destination**: characters, locations, organizations, lore and articles, events, session notes, items and quests (articles tagged Item or Quest unless a page template matches), every page template (custom entry types, with their fields), or mixed directory entries with a Kind column. **Download Template** gives a CSV or JSON template for the destination: blank, with example rows, or for one directory, with every field's accepted values.
2. **Upload File**: drag and drop or choose a file; name, format, size, records, columns, encoding, delimiter and parsing warnings, and the delimiter, encoding, worksheet, archive entry, JSON list and header row can be changed.
3. **Map Fields**: columns are matched by name, alias and case; each can be changed, ignored, combined with others (with a joiner) or split into several fields; any field can get a default; mappings can be saved, reused and deleted.
4. **Refine Data**: a spreadsheet of the records (only the visible rows are drawn). Inline editing, add and remove rows, bulk selection, sort, search, column filters, undo/redo, copy and paste blocks of cells (to and from spreadsheets), resizable columns, sticky headers, the original value of every changed cell with Revert, and Reset all. Counters (Total, Ready, Warnings, Errors, Potential duplicates, Modified, Excluded) filter the table; cells with problems are highlighted with the reason and a suggestion; **Next issue** and **Fix suggested** (previewed, untickable). The **Data Cleanup** panel's tools (text cleanup and data correction) apply to the whole dataset, selected rows, cells or columns, filtered records, records with errors, or empty fields only, and always show every change first.
5. **Validate and Preview**: defaults (visibility, date order, scope); potential duplicates side by side with skip, create separately, update, merge selected fields, rename or resolve manually; directories and references that match nothing (match one, create it, remove it or resolve later); a preview of each record as it will appear.
6. **Confirm Import**: the summary, an explicit confirmation before any existing record is changed, records with errors blocked (exclude them with one click), and **Import Records**.
7. **Import Results**: counts, downloads and a link to the history entry.

### Duplicates

A record is a potential duplicate when it has the same Campaign Ledger ID, the same Source ID as an earlier import, the same unique identifier as an existing entry, the same name (also in the same directory, or ignoring case and punctuation), a similar name, or matches an earlier record in the file. Duplicates are **skipped by default**; an existing record is changed only after a choice in step 5 and the confirmation in step 6, and **Apply to all** never updates on a similar name alone.

### Directories and references

`Directory` paths ("Locations / Cities / Port Varn") are matched to Directory Manager directories and created where missing, if the importer may create directories and the Directory Manager limits (live subdirectories per level, depth) allow. Archived directories are never used. Parent, affiliation and relationship columns (`Ally: Name; Rival: Name`) and `((Name))` links in the text (the older `[[Name]]` too) point at existing entries or at other records in the same file; links between new records are made after they are created.

### Unique identifiers and links

A **Unique Identifier** column (also read from `identifier`, `slug`, `permalink` …) gives a new entry its address, e.g. `red_olive_grove`; it is tidied to lowercase letters, numbers and underscores, with a suggested fix. Without one, the identifier is made from the name, leaving out a leading "The", "A" or "An". Step 5 reports an identifier used twice in the file (an error on the later row) and one an existing entry already has (a duplicate to decide on; a new entry would get `…_2`). It also warns about `((Name))` links in the text that match no entry, and names several entries share, listing their directory paths and identifiers so the text can say `((identifier|Name))`. Updating an existing entry keeps its identifier.

## How an import is written

The wizard sends the records in batches (up to 500 records and about 4 MB each) under one import id, then asks the server to commit. The server checks every record again with its own copy of the checks, refuses errors (nothing is written), plans every write, then applies them in a **single save** (one PostgreSQL transaction). A retry with the same import id never imports twice; an interrupted upload is discarded after two hours. Text is stored as plain text and Markdown: HTML is converted or removed, scripts never survive, and formulas are kept as plain text (and neutralized again in downloaded CSVs).

New records are **GM only** unless the file or the default says otherwise.

## Import History and rollback

Each import keeps who ran it, when, the file, destination, mapping, counts, status and duration, the records it created or changed (with their earlier values), and two downloads: the **refined dataset** and the **error report** (CSV, kept under `UPLOAD_DIR/imports/<id>/`). **Reuse this mapping** starts a new import with the same mapping.

**Roll back** deletes what the import created, puts updated and merged records back to their earlier values, and removes its relationships and the empty directories it made. A record edited since the import is a conflict: it is kept unless ticked. A partly rolled back import can be rolled back again later.

## Limits

Set in the environment (see DEPLOYMENT.md): `IMPORT_MAX_FILE_MB` (50), `IMPORT_MAX_RECORDS` (50,000), `IMPORT_ZIP_MAX_MB` (200 unpacked), `IMPORT_ZIP_MAX_FILES` (2,000) and `IMPORT_ZIP_MAX_RATIO` (200). Archives with unsafe paths, ZIP64 or encrypted entries are refused; at most 500 columns.

## Known limits

- Images are matched by the name of a file already uploaded to the campaign; images inside an archive are not uploaded.
- Work in the wizard lives in the browser tab until Import Records; reloading the page starts again (the page asks first).
- Imports of more than 100 records don't send a webhook per record.
- Calendars, timelines and maps are not import destinations.

## Code

- `src/lib/import/`: readers (`formats/`, `parse.ts`), `mapping.ts`, `validate.ts` (checks, duplicates, directories, references), `finalize.ts`, `cleanup.ts`, `templates.ts`, `analyze.ts`, and the Web Worker (`worker.ts`, `client.ts`). Shared by the browser and the server.
- `src/lib/server/imports/`: access, destinations and context, staged commit, rollback, presets, files, limits.
- `src/lib/components/import/`: the wizard (`ImportWizard.svelte`, `wizard.svelte.ts`, one component per step, `CleanupPanel.svelte`).
- Checks: `src/lib/import/import.test.ts`, `src/lib/server/imports/imports.test.ts`, and the browser walk-through `scripts/verify-data-import.mjs` (run it only against a throwaway demo campaign).
