# Accounts and sign-in

Every page of Campaign Ledger needs a sign-in. There is no public sign-up and no default account: the first Game Master is created once, on a setup page that only exists while the server allows it, and everyone else is invited by a Game Master.

Code: `src/lib/server/auth/` (accounts, sessions, invitations, passwords, rate limits, permissions), `src/hooks.server.ts` (the sign-in check on every request), routes `/login`, `/logout`, `/setup`, `/invite/[token]` and `/c/[campaign]/settings/users`.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `GM_SETUP_ENABLED` | `false` | `true` serves `/setup` and, while no Game Master account exists, shows **Create Game Master Account** on the sign-in page. Anything else: no link, and the page and its form answer 404. The old name `ADMIN_SETUP_ENABLED` is still read when `GM_SETUP_ENABLED` is unset (the server log suggests renaming it). |
| `INVITE_EXPIRY_HOURS` | `72` | Default lifetime of invitation and password-reset links. Game Masters can also pick 1, 3, 7 or 14 days per link. |
| `SESSION_DAYS` | `14` | How long a sign-in lasts. |

In Docker Compose they go in `.env` (see `.env.example`); `compose.yaml` passes them to the web container.

## First Game Master

1. Start with `GM_SETUP_ENABLED=true`.
2. On the sign-in page choose **Create Game Master Account**: username, email address, password, confirm password.
3. You land on the sign-in page. Sign in.
4. Start again with `GM_SETUP_ENABLED=false` (or unset).

Setup refuses once a Game Master account exists (and the link disappears), checked on the server inside the same write that creates the account, so two submissions can't both succeed. The server log warns at start-up if setup is still enabled after a Game Master exists, or if there is no Game Master and setup is off.

## Accounts and invitations

Configuration → **User Management** (in the sidebar's Configuration group and as a Campaign settings tab) is for Game Masters only. Anyone else, Assistant Game Masters and a Game Master using Preview as player included, gets 404.

- **Create account**: username, display name, email, role (Game Master, Assistant Game Master or Player). No password. The account is **Pending** and you get its invitation link, `https://<your ORIGIN>/invite/<token>`, with a Copy button. Send it however you like.
- The player opens the link, sees their username, display name, email and role, chooses and confirms a password, and is sent to sign in. The account is now **Active** and the link is dead.
- **Regenerate** gives a new link and revokes the old one. **Revoke** kills the open link. Links are shown once, when made: only a hash is stored, so a lost link is regenerated, not looked up.
- **Reset password** (active accounts) makes a one-time reset link the same way. The old password keeps working until the new one is set; setting it signs the account out everywhere.
- **Disable** blocks sign-in and ends every session at once. **Reactivate** restores it (Active if it has a password, else Pending).
- **Delete** removes the account, its memberships, bookmarks, links and sessions; type the username to confirm. Pages it wrote keep their text.
- **Edit** username, display name, email and role.
- The table has search (username, name, email), role and status filters, and sorting on every column. The audit log below lists the last 100 events, each with who did it as **Display Name (Role)**.

Guard rails, all on the server: there is always at least one active Game Master (the last one can't be disabled, deleted or given another role); you can't disable, delete or change the role of your own account; usernames and emails are unique, case-insensitively.

## Statuses and roles

| Status | Meaning |
| --- | --- |
| Pending | Waiting for the invitation to be used. Can't sign in. |
| Active | Can sign in. |
| Disabled | Can't sign in; sessions were ended. |

| Role | Identifier | Permissions |
| --- | --- | --- |
| Game Master | `game_master` | Everything: accounts, roles, invitations and password resets, the audit log, dashboard settings, theme and homepage, Foundry and integrations, and all campaign content. |
| Assistant Game Master | `assistant_game_master` | Campaign content: entries and pages, Directory Manager, property kits, page templates, relationship types, and GM-only material. No settings, integrations or accounts, so no way to promote themselves or change a Game Master. |
| Player | `player` | What is shared with players, their character, bookmarks. No configuration or User Management. |

On the server: configuration pages and their actions require the `system.configure` capability (Game Master), User Management requires `users.manage` (Game Master), and content requires the campaign role `gm`, which Game Masters and Assistant Game Masters both hold. The sidebar and settings tabs hide what a role can't open, but hiding is a convenience: every page and action checks again.

## Security

- **Passwords**: Argon2id (`hash-wasm`, a WebAssembly build, in line with the no-native-binaries rule), 19 MiB memory, 2 iterations, 1 lane (OWASP's first recommended setting), random 16-byte salt, PHC string. At least 12 characters, not the username. Parameters live in each hash; older weaker hashes are upgraded at the next sign-in.
- **Sessions**: 256-bit random token in the `ledger_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` when the site is served over HTTPS, so set `ORIGIN` to the `https://` address behind a proxy). Only its SHA-256 is stored. A new token at every sign-in. Every request re-reads the account, so a disabled or deleted account is out on its next click.
- **Invitations**: 256-bit random tokens, stored as SHA-256 hashes, single use, revocable, regenerable, expiring. Invitation pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- **Rate limits** (per process, 15-minute windows): 30 sign-in attempts per address, 8 failed sign-ins per account (named by username or email), 30 invitation-link requests per address, 10 setup submissions per address. An unknown username takes as long to refuse as a wrong password and gets the same message.
- **Authorization** is on the server: the request hook sends signed-out visitors to `/login` (or 401 for non-page requests); campaign pages check membership and role (`#lib/server/access`); configuration checks `system.configure` and User Management `users.manage` on every load and action. Form posts are checked against `ORIGIN` by SvelteKit (CSRF).
- **Audit log**: Game Master setup, account create/edit/role change/disable/reactivate/delete, invitation create/regenerate/revoke/redeem, password reset start/finish, with when, from which address, and who: their display name (else username) and role *at the time*, stored with the event, so entries stay right after renames, role changes and deletions. Actions with no account behind them show as **System**. Kept to the last 5,000 events.
- **Secrets stay out of user records**: password hashes, invitation hashes and session hashes are separate tables, never part of the user object pages receive.

## Storage and upgrading

Data version 10 added `credentials`, `invitations`, `sessions` and `auditLog` to the ledger, and `email`, `systemRole`, `status`, `createdAt`, `lastLoginAt` to users. Data version 11 renames the roles (`admin` becomes `game_master`; `assistant_game_master` is new) and gives audit entries `actorName`, `actorRole` and `targetName`. With PostgreSQL, schema migration `0004_accounts` added the tables `user_credentials`, `invitations`, `auth_sessions` and `audit_log` and the `users` columns `email` (unique), `status` and `system_role`; `0005_gm_roles` relabels `system_role` and adds `audit_log.actor_role`.

**From the first accounts release (data version 10):** Administrator accounts become Game Masters. Passwords, sessions, invitations and the audit log are kept. Older audit entries get the actor's current name and role (the best available) and "Deleted account" for accounts that no longer exist; "Administrator set up" entries read "Game Master account initialized".

**From before accounts (version 9 or older):** every user keeps its id, name, memberships and bookmarks and becomes a **pending** account with no password. Game masters become Game Master accounts, everyone else players; usernames are made lowercase and unique. Start once with `GM_SETUP_ENABLED=true`: setup takes over the existing game master profile (the page says which), then invite the others from User Management.

The JSON store keeps a copy of the old file as `ledger.json.v<N>.bak`. Demonstration mode (`LEDGER_DEMO=true`) works the same way: setup takes over the demo's game master profile, and the demo players are pending accounts you can invite.

## Room to grow

Permissions are layered so later features slot in without a rewrite (see `src/lib/server/auth/permissions.ts`):

1. **Account status**: only active accounts have sessions.
2. **System role → capabilities** (`can(user, 'users.manage')`): `users.manage`, `audit.read`, `system.configure`, `content.manage`. A new role or capability is one table entry; routes ask for capabilities, never role names.
3. **Campaign role** (`Campaign.members[].role`) through `roleIn` and `canView` in `#lib/server/access`. Campaign-specific roles extend this.
4. Next: explicit grants (narrowing what an Assistant Game Master sees of GM content, for example) (subject, resource kind, resource id, permission) for character assignments, directory permissions and individual pages, consulted by `canView` and `restrictedForPlayers`, which already walk directories and parent pages.
