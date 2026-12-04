# Accounts and sign-in

Every page of Campaign Ledger needs a sign-in. There is no public sign-up and no default account: the first Game Master is created once, on a setup page that only exists while the server allows it, and everyone else is invited by a Game Master.

Code: `src/lib/server/auth/` (accounts, sessions, invitations, passwords, two-factor, throttling, security settings, permissions), `src/hooks.server.ts` (the sign-in check on every request), routes `/login`, `/login/mfa`, `/logout`, `/setup`, `/invite/[token]`, `/account/two-factor`, `/c/[campaign]/profile/*` (Your account) and `/c/[campaign]/configuration/users/*` (User Management).

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `GM_SETUP_ENABLED` | `false` | `true` serves `/setup` and, while no Game Master account exists, shows **Create Game Master Account** on the sign-in page. Anything else: no link, and the page and its form answer 404. The old name `ADMIN_SETUP_ENABLED` is still read when `GM_SETUP_ENABLED` is unset (the server log suggests renaming it). |
| `INVITE_EXPIRY_HOURS` | `72` | Default lifetime of invitation and password-reset links. Game Masters can also pick 1, 3, 7 or 14 days per link. |
| `SESSION_DAYS` | `14` | Default for the longest sign-in, in days. |
| `SESSION_IDLE_HOURS` | `168` | Default for signing out after this many hours without use. |
| `LEDGER_SECRET_KEY` | unset | Key that encrypts two-factor secrets: 32 bytes as base64 or hex (`openssl rand -base64 32`). Unset: a random key is made in `LEDGER_KEY_FILE`. |
| `LEDGER_KEY_FILE` | `secret.key` next to the data file; `/data/keys/secret.key` in Docker | Where that key is kept when `LEDGER_SECRET_KEY` is unset. Compose keeps it in the `keys` volume. |
| `PASSWORD_BLOCKLIST_FILE` | unset | Extra passwords to refuse, one per line. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | unset | Behind a reverse proxy: the header with the client's address (`X-Forwarded-For`) and how many proxies sit in front. Sign-in limits and the audit log use this address, so set it only when the proxy overwrites the header. |

`SESSION_DAYS`, `SESSION_IDLE_HOURS` and `INVITE_EXPIRY_HOURS` are defaults: a Game Master can change each one under Configuration → User Management → **Security**, and that setting wins.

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

## Your account

Everyone opens **Your account** from the account box in the sidebar. It has four tabs, and every one of them only ever changes the signed-in account:

- **Profile**: display name and avatar.
- **Security**: change your password (the current one is always asked for; your other sessions are signed out), set up or turn off two-factor sign-in, make new recovery codes, and a list of recent security activity (sign-ins, failed attempts, changes).
- **Sessions**: every browser signed in to your account, with device, IP address, when it signed in, when it was last active, when it expires and which one is this session. Sign out one, or all the others.
- **Preferences**: stay signed in after the browser closes (off = signed out when the browser closes), and a notice after signing in when someone tried wrong passwords or codes on your account.

Before a sensitive change (two-factor, recovery codes, the Security settings, resetting someone's two-factor) you confirm your password, unless you did in the last ten minutes. Turning two-factor off also needs a code.

## Two-factor sign-in

An authenticator app (Microsoft or Google Authenticator, Aegis, Bitwarden, 1Password and the like) makes a 6-digit code every 30 seconds (TOTP, RFC 6238).

- **Setup** (`/account/two-factor`): scan the QR code or type the key, then enter a code to confirm. Nothing is stored until the code is right. You then get **10 recovery codes**, shown once, to copy, download or print.
- **Signing in**: after the password, the code (or a recovery code). Each code works once; one step of clock drift either way is accepted. Five wrong codes end the attempt.
- **By role** (Configuration → User Management → Security): *Required* or *Optional*. By default Game Masters are required, Assistant Game Masters and Players optional. A required account is sent to setup right after signing in and can open nothing else until it's done, and it can't turn two-factor off.
- **Lost phone**: use a recovery code, then set up again or make new codes. Without codes, a Game Master opens the account in Accounts → Manage → **Reset two-factor sign-in** (they confirm their own password; the account is signed out everywhere and, if its role requires two-factor, sets it up again at the next sign-in). A Game Master can't reset their own this way.
- **Storage**: the secret is encrypted with AES-256-GCM using the server key (see `LEDGER_SECRET_KEY`), bound to the account. Recovery codes have 80 bits of randomness and only their SHA-256 is stored.

**Back up the key.** If the key is lost or changed, authenticator codes stop working (sign-in says so and offers recovery codes, which keep working). In Docker without `LEDGER_SECRET_KEY`, the key is in the `keys` volume; copy `/data/keys/secret.key` somewhere safe, or set `LEDGER_SECRET_KEY` in `.env` and back up `.env`.

## Passwords

At least 8 characters, at most 256, anything allowed (spaces and long passphrases welcome; no rules about symbols or capitals, and no forced periodic changes). Refused: the 20,000 most common passwords of 8 or more characters (from the NCSC list in SecLists), your username, name or email address, one repeated character, keyboard and alphabet runs, plus anything in `PASSWORD_BLOCKLIST_FILE`. The rules apply when a password is chosen (setup, invitation, reset, change); existing passwords keep working. Password fields have a Show button and the `autocomplete` hints password managers use.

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

- **Passwords**: Argon2id (`hash-wasm`, a WebAssembly build, in line with the no-native-binaries rule), 19 MiB memory, 2 iterations, 1 lane (OWASP's first recommended setting), random 16-byte salt, PHC string. See Passwords above for the rules. Parameters live in each hash; older weaker hashes are upgraded at the next sign-in.
- **Sessions**: 256-bit random token in the `ledger_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` when the site is served over HTTPS, so set `ORIGIN` to the `https://` address behind a proxy). Only its SHA-256 is stored, and the Sessions tab names sessions by a further hash, never the stored id. A new token at every sign-in. Every request re-reads the account, so a disabled or deleted account is out on its next click. A session ends after the inactivity timeout or the longest-session limit, whichever comes first. Changing your password, turning two-factor on or off, or a Game Master resetting it signs out the account's other sessions.
- **Invitations**: 256-bit random tokens, stored as SHA-256 hashes, single use, revocable, regenerable, expiring. Invitation pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- **Sign-in limits** (stored with the data, so in PostgreSQL in production, and kept across restarts): wrong passwords, wrong codes and wrong current passwords count against the account and the address. An account pauses for 1 minute after 5 failures, 5 minutes after 10, 15 after 15, then an hour for every further 5; an address after 20, 40, 60, then hourly per 20. Pauses end on their own (no permanent lockouts) and a successful sign-in clears the account's count; a quiet day clears any count. Names that match no account are counted in memory with the same rule, so a pause looks the same for real and made-up usernames, and the table can't be filled with junk. An unknown username takes as long to refuse as a wrong password and gets the same message. On top of that, per process: 60 sign-in requests, 30 invitation-link requests and 10 setup submissions per address per 15 minutes.
- **Authorization** is on the server: the request hook sends signed-out visitors to `/login` (or 401 for non-page requests); campaign pages check membership and role (`#lib/server/access`); configuration checks `system.configure` and User Management `users.manage` on every load and action. Form posts are checked against `ORIGIN` by SvelteKit (CSRF).
- **Audit log**: Game Master setup; account create/edit/role change/disable/reactivate/delete; invitation create/regenerate/revoke/redeem; password reset start/finish and password changes; sign-in, sign-out, failed sign-in and pauses (account and address); sessions signed out; two-factor on/off/reset, recovery codes used and regenerated; Security settings changes. Each with when, from which address, and who: their display name (else username) and role *at the time*, stored with the event, so entries stay right after renames, role changes and deletions. Actions with no account behind them (failed sign-ins, pauses) show as **System**. Passwords, codes, secrets and session tokens are never written to it; failed sign-ins for names that match no account aren't logged at all, because people sometimes type a password into the username box. Kept for the retention period in the Security settings (default 365 days) and at most the newest 20,000 events.
- **Secrets stay out of user records**: password hashes, invitation hashes and session hashes are separate tables, never part of the user object pages receive.

## Storage and upgrading

Data version 14 adds `mfa` (two-factor enrolments), `authThrottles` (sign-in counters and pauses) and `securitySettings` (one row), and session fields `mfa`, `authAt` and `notice`; PostgreSQL schema migration `0007_account_security` adds the tables `user_mfa`, `auth_throttles` and `security_settings`. Nothing existing changes: every account, password and session is kept. After upgrading, Game Masters are asked to set up two-factor at their next request (change that in the Security settings if you'd rather not).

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
