# Foundry screens: sample data only

The Foundry VTT integration is **not built yet**. These screens exist for visual review and are marked with a yellow **Preview** notice. Everything comes from `src/lib/server/foundry-mock.ts`. Nothing reads from or writes to Foundry, and the forms save nothing.

| Screen | Route | Who |
| --- | --- | --- |
| Player signup with invitation code and Actor ID | `/signup` | anyone |
| My Character and Inventory (search, category and equipped filters) | `/c/:slug/character` | players |
| Compact character summary on the campaign home | `/c/:slug` | players |
| Link or change linked character | `/c/:slug/character/change` | players |
| Foundry connection, linked characters, sync status, Sync now, invitations | `/c/:slug/foundry` | GMs |

Only **The Glass Prairie** has a sample Foundry world (Foundry 13, D&D 5e). The other two campaigns show the "not connected yet" states.

## Trying the states

Sign in as **Dana Reyes** with the Viewing as menu, then open The Glass Prairie.

- `/c/glass-prairie/character?state=offline` (also `missing`, `forbidden`, `pending`, `ok`) switches the sample sync status.
- On the change and signup forms:
  - `GP-7QXR-K2` with `Hq3vL8nA0eYt6WbM` succeeds (Hester Quill);
  - `Jx4bR2kQm9TzW1aE` is already claimed;
  - `Cb7wN0pLs3VdQ8rY` simulates Foundry being unreachable;
  - any other 16-character ID is "not in this world", other lengths are "mistyped", another code is "not recognised".
- The GM page (Inés Calder) shows one player of each state: up to date, offline with retry, not found, not linked.

## What the real integration still needs

These are open decisions for when the integration is built: the Foundry version and game system in use, the transport (most likely a small companion Foundry module running in a connected GM or bridge client, since Foundry has no server-side API for modules), the scheduler process for the 30-minute sync, and real accounts with passwords in place of the demo **Viewing as** switch.
