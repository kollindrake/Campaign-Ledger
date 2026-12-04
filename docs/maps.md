# World maps

Maps are image-based maps of the world (a continent, a region, a city, a building, a dungeon or a hexcrawl) with markers that lead to the places, people, factions and quests in the ledger. They run entirely on the server and in the browser: [Leaflet](https://leafletjs.com) draws the map image you uploaded, with no map tiles, map services or API keys from the internet.

Open **Maps** in the sidebar.

This page covers phases 1 and 2 of the map plan (map management, uploads and the viewer; markers, categories, linked entries and permissions). Nested maps, layers and drawing tools, fog of war, hexcrawl and travel, and Foundry VTT come in later phases (see [the plan](#later-phases)).

## Maps

Game Masters (and Assistant Game Masters, see [Permissions](#permissions)) can:

- **Create** a map: **Maps → New map**. Give it a name, choose its type (World, Regional, Settlement, Interior, Dungeon or Hex map) and upload the image (PNG, JPEG, WebP or GIF, up to 24 MB; anything larger is scaled down in the browser before it is sent, to at most 8192 pixels on its longest side). The first map becomes the **default map**.
- **Edit** it: **Settings** in the map's toolbar, or on its card. Rename it, change its type, category, summary and who can see it, or **replace the image**. Markers keep their places on a replacement image, because marker positions are stored as fractions of the image's width and height, not pixels.
- **Duplicate** it with all its markers, **archive** it (hidden from players, listed under *Archived maps*; restore it from its settings) or **delete** it for good with its markers (type its name to confirm).
- **Set the default map**: the large card at the top of the Maps page. **Make default** on any map card or in its settings.
- **Organise** maps into nested **map categories** (for example *Continents → The Reach → Coast*), up to six levels deep: **Map categories** at the bottom of the Maps page. Deleting a category moves its maps and subcategories up a level.
- **Scale and distances**: how far it is across the whole image, left to right, and the unit (miles, km, leagues, feet, squares, days…). The measuring tool and the coordinates use it. Without a scale they show pixels.
- **Grid overlay**: squares or hexes (flat or pointy topped), cell size as a percentage of the map's width, line colour and opacity, and whether it shows when the map opens.
- **Boundaries and zoom**: how far the map can be panned past its edges, and how far it zooms out and in from "fit to screen".

## The map viewer

- **Pan and zoom** with the mouse, a trackpad, touch (pinch), the **+ / −** buttons or the keyboard (arrow keys pan, `+` and `-` zoom). The **fit** button shows the whole map.
- **Full screen** in the toolbar.
- **Minimap** in the bottom corner shows where you are; click it to move there. Hide it with its ×, bring it back with the button in the same corner.
- **Search** markers by name, description, linked entry, category, tag or property. Enter jumps to the first result.
- **Layers** panel: show or hide the map image (and fade it), the grid (change its shape, size and opacity on the spot), marker labels and the minimap; scale the markers (50–200%); for map managers, show or hide GM-only markers.
- **Legend**: every marker category with its icon, colour and number of markers. Untick a category to filter it out; **Show all / Hide all**. Tags below it filter to one tag.
- **Measure**: click points on the map; the total distance appears at the top, in the map's units. **Clear** starts again, **Done** or `Esc` stops.
- **Coordinates** of the pointer appear in the bottom-left corner, from the top-left of the map, in the map's units.

Click a marker to see its **preview**: name, category, image, description, custom properties, tags, and the linked entry's kind, name and summary with **Open page**. On a phone the preview slides up from the bottom.

Pages that link to a map marker can open it directly: `/c/<campaign>/maps/<map id>?marker=<marker id>`.

## Markers

With permission to manage maps, the map's toolbar has **Add marker** and **Edit markers**:

- **Add marker**, then click the map where it goes. The editor opens beside the map (below it on a phone); drag the new marker to adjust its place before saving.
- **Edit markers**: click a marker to edit it, drag it to move it (saved as soon as you let go).

Each marker has a **name** and **description**, a **category**, an **icon** and **colour** (the category's unless you choose its own), an **image**, a **linked entry**, **tags**, **custom properties** (name and value pairs, e.g. *Population: 12,000*) and **who can see it**. Its position is stored as normalized coordinates (0 to 1 across and down the image).

A marker needs a name or a linked entry. Without a name of its own it shows the linked entry's name to viewers who can see that entry.

### Marker categories

**Maps → Marker categories**. Every world starts with Settlements, Locations, Organizations, Encounters, Quests, Travel and Custom, each with an icon and colour. Add your own, rename, recolour, reorder or delete them. Deleting one leaves its markers uncategorised. Categories are shared by all maps and drive every map's legend and filters.

## Permissions

| | Game Master | Assistant GM | Player |
|---|---|---|---|
| Create, edit, archive and delete maps | Yes | If permitted | No |
| Manage markers and marker categories | Yes | If permitted | No |
| View shared maps and markers | Yes | Yes | Yes |
| View GM-only and archived maps, GM-only markers | Yes | Yes | No |

"If permitted": **Maps → Map permissions** (Game Masters only) switches Assistant Game Masters' map editing on or off. It is on by default.

Everything is decided on the server for each request; the browser never receives what the viewer may not see:

- Players see a map only when it is shared and not archived. A GM-only or archived map is "Not found", like a page that doesn't exist.
- Players see a marker only when its map is visible to them and the marker is shared.
- A **linked entry** is checked separately, with the same rule as everywhere else in the ledger (the entry's visibility, its directory and parent pages). A shared marker can point at a GM-only entry: players see the marker's own name and description, but not the entry, its name, its summary, its link or even its id. A marker with no name of its own then shows as *Unnamed place*.
- **Map and marker images** are served from `/c/<campaign>/map-assets/<file>` only when a map or marker the viewer can see uses that file. A GM-only map's image is not served to players even if they learn its address.
- A Game Master previewing as a player is treated as a player.
- Map categories a player can't reach any map through are not shown to them.

## Storage

- **Data version 13** adds four collections, and **schema migration `0006_maps`** adds their PostgreSQL tables: `maps`, `map_folders` (map categories), `map_marker_categories` and `map_markers`. Each row keeps the full object in `doc` with projected columns for keys, foreign keys and checks. Markers reference their map (deleting a map deletes its markers), their marker category and, through `(world_id, entry_id)`, an entry of the same world. Maps and markers are world-level rows (`campaign_id` empty), like entries.
- Upgrading from version 12 adds the starter marker categories to every world and nothing else.
- Images are stored with the other uploads, under `uploads/maps/<world id>/`, named by a hash of their content (so the same image uploaded twice is kept once). The type and pixel size come from the file's bytes; SVG is refused. Deleting a map leaves its image file in place (another map may use the same file).
- A small preview of each map image is made in the browser on upload and used on the Maps page.
- **Upload size**: the request body limit (`BODY_SIZE_LIMIT`) is now 32 MB by default (`scripts/start.js`; `MAX_UPLOAD_SIZE_MB` in Docker), so a 24 MB map image fits. If you set it yourself, keep it above 25 MB.

## Later phases

| Phase | Deliverables | Status |
|---|---|---|
| 1 | Map management, image uploads, interactive viewer | Done |
| 2 | Markers, linked entries, categories and permissions | Done |
| 3 | Nested maps (markers that open other maps, breadcrumbs, return points), layers with their own permissions, drawing tools (lines, polygons, circles, rectangles, labels, routes, territories), the homepage map widget showing interactive maps, maps in global search and entry pages | Next |
| 4 | Fog of war and exploration tracking | |
| 5 | Hexcrawl, travel routes and distance calculations | |
| 6 | Foundry VTT integration; tiled rendering for very large images and other performance work | |

The existing homepage **Map** widget (an image with pins, in the Homepage Builder) keeps working as it is; phase 3 lets it show one of these maps instead.

## Checking it

`node scripts/verify-maps.mjs` drives the whole flow in a browser (see the comment at the top of the script for how to start it), and `src/lib/server/maps/maps.test.ts` covers the upgrade, image checks, permissions and the PostgreSQL tables.
