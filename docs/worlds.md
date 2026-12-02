# Worlds

> **Superseded in part by [single-campaign.md](single-campaign.md):** one deployment is now one campaign. The `/worlds` pages and world creation in `/admin` are gone (their addresses redirect into the campaign), and directories are managed in Campaign settings → Directory Manager. The data model below is unchanged.

A **world** holds the lore; **campaigns** are played in a world. Several campaigns can share one world: they read the same places, factions and NPCs, and each keeps its own sessions, player characters, reminders, bookmarks, theme and homepage.

This is Phase 2 of the world architecture ([architecture/world-architecture.md](architecture/world-architecture.md)).

## What is where

| Address | Who | What |
| --- | --- | --- |
| `/worlds` | anyone signed in | The worlds you belong to |
| `/worlds/{world}` | world members | World home: directories, campaigns, recently updated pages |
| `/worlds/{world}/directories/{dir}` | world members | A directory: landing text, sub-directories and pages |
| `/worlds/{world}/pages/{page}` | world members | A page, read-only, with its place in the tree, connections, fields and mentions |
| `/worlds/{world}/campaigns/{campaign}` | campaign members | Goes to the campaign at `/c/{campaign}` |
| `/admin` | world owners and GMs | Your worlds, and **Start a world** |
| `/admin/worlds/{id}` | world owners and GMs | Explorer: the directory tree, new pages and directories, world settings |
| `/admin/worlds/{id}/directories/{id}` | world owners and GMs | Directory settings, landing text, order, archive, delete |
| `/admin/worlds/{id}/pages/{id}` | world owners and GMs | A page's address, directory, parent page and who shares it |
| `/c/{campaign}/...` | campaign members | Unchanged. Everything that worked before still works here |

Anyone who may not see a world, directory or page gets the same 404 as for a page that doesn't exist.

## Roles

- **Owner**: the world's creator (after the upgrade, the first GM of the campaign).
- **GM**: a GM of any campaign in the world, or a world member marked GM.
- **Member**: a player in any campaign in the world.

GMs see every page; members see pages shared with players. "Viewing as" works on world pages and in administration the same way it does in campaigns.

## Scope: whole world or one campaign

Every page belongs to a world. A page is either shared with **the whole world** (every campaign in it sees it) or with **one campaign**.

- New sessions and player characters belong to their campaign. Everything else is shared with the world by default.
- The new entry form has **Shared with**: "The whole world" or "This campaign only".
- Connections, fields and timeline rows follow the pages they touch: a connection to a campaign-only page belongs to that campaign.
- A page connected to a page of another campaign can't be moved into a third campaign. Remove that connection first; the message names it.

## Directories

Directories nest to any depth (up to 32 levels). Each has a name, an address, an icon, a colour, a description, landing text, a sort order (by name, by hand, newest or recently updated), a default kind for new pages, and a visibility.

- **GM only** hides the directory **and everything inside it**, including sub-directories and pages shared with players, from members. Archiving does the same.
- Pages can also sit under a **parent page**. A GM-only parent hides its child pages.
- Moving a page or directory never changes its id, links, connections, fields or bookmarks. Drag and drop in the explorer, or use the settings page.
- A directory can be deleted only when it is empty. Archive it to hide it and keep its contents.

## Addresses

Pages and directories have addresses (slugs) unique within their world. The same address can be used in two worlds. When an address changes, the old one keeps working and redirects (HTTP 308) to the new one. Page links inside text store ids, so renaming never breaks them.

## Upgrade (data version 8, schema migration 0002)

Upgrading needs no action, but **take a backup first**:

```sh
npm run ledger -- export-json backup-v7.json         # PostgreSQL
cp data/ledger.json data/ledger-v7.json              # JSON file store
```

What the upgrade does:

1. Each existing campaign gets its own world with the same name and address (`w-{campaign}`).
2. Sessions and player characters stay with their campaign; all other entries become world pages. With one campaign per world, nobody sees anything different.
3. Every page gets an address from its name, and directories are made per kind in use (Characters, Locations, Factions, …).
4. On PostgreSQL, schema migration `0002_worlds` adds the tables and columns and back-fills them in place, then the data upgrade rewrites each row. Foreign keys now stop an entry, connection or field from pointing into another world, and a campaign-only page from pointing at another campaign's page.

There is no automatic downgrade. To go back, restore the backup into the previous version.

## Known limitations (later phases)

- Page text is still edited inside a campaign (administration links to it). World administration edits placement, address and scope.
- Webhooks fire for the campaign where a change was made; pages created in world administration notify every campaign that can see them.
- A calendar shared by two campaigns has one current date; auto-advance moves it for both.
- Uploads are stored per campaign; world pages find images uploaded in any campaign of the world.
- Accounts are still the demo "Viewing as" switcher, so world pages are not public. Public websites come with accounts and permissions (Phases 4 and 5).
- World pages use the plain look; themes for the world website come in Phase 5.
