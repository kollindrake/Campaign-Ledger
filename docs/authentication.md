# Accounts and sign-in

Every page of Campaign Ledger needs a sign-in. There is no public sign-up and no default account: the Campaign Owner is created once, on a setup page that only exists while the server allows it, and everyone else is invited from User Management.

Code: `src/lib/server/auth/` (accounts, sessions, invitations, passwords, two-factor, throttling, security settings, permissions), `src/hooks.server.ts` (the sign-in check on every request), routes `/login`, `/login/mfa`, `/logout`, `/setup`, `/invite/[token]`, `/account/two-factor`, `/c/[campaign]/profile/*` (Your account) and `/c/[campaign]/configuration/users/*` (User Management).

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `INITIAL_SETUP_ENABLED` | `false` (`true` in the Docker compose files) | `true` serves `/setup` and, while no Campaign Owner account exists, shows **Create Campaign Owner Account** on the sign-in page. Anything else: no link, and the page and its form answer 404. The earlier names `GM_SETUP_ENABLED` and `ADMIN_SETUP_ENABLED` are still read when the newer ones are unset. |
| `INITIAL_SETUP_TOKEN` | random | The one-time **setup code** `/setup` asks for. Unset: a random code is printed in the server log at start-up (new on every restart). |
| `INVITE_EXPIRY_HOURS` | `72` | Default lifetime of invitation and password-reset links. Game Masters can also pick 1, 3, 7 or 14 days per link. |
| `SESSION_DAYS` | `14` | Default for the longest sign-in, in days. |
| `SESSION_IDLE_HOURS` | `168` | Default for signing out after this many hours without use. |
| `ENCRYPTION_KEY` | unset | Key that encrypts two-factor secrets: 32 bytes as base64 or hex (`openssl rand -base64 32`). Older name `LEDGER_SECRET_KEY`. Unset: a random key is made once in `ENCRYPTION_KEY_FILE` (the Docker image keeps it in the `app-data` volume, `/app/data/encryption.key`). In production one of the two must be set. With PostgreSQL the app refuses to start with a key other than the one the database was set up with. |
| `ENCRYPTION_KEY_FILE` | `secret.key` next to the data file | Where that key is kept when `ENCRYPTION_KEY` is unset (older name `LEDGER_KEY_FILE`). Made once if missing on a new database; if the database already has data and the file is gone, the app refuses to start rather than make a new key. |
| `PASSWORD_BLOCKLIST_FILE` | unset | Extra passwords to refuse, one per line. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | unset | Behind a reverse proxy: the header with the client's address (`X-Forwarded-For`) and how many proxies sit in front. Sign-in limits and the audit log use this address, so set it only when the proxy overwrites the header. |

`SESSION_DAYS`, `SESSION_IDLE_HOURS` and `INVITE_EXPIRY_HOURS` are defaults: the Campaign Owner can change each one under Configuration → User Management → **Security**, and that setting wins.

In Docker they go in the app stack's environment (see `.env.example` and DEPLOYMENT.md).

## The Campaign Owner

There is exactly one **Campaign Owner**, above every Game Master. It is the account made at setup.

1. Start with `INITIAL_SETUP_ENABLED=true`. The server log shows a one-time **setup code**.
2. On the sign-in page choose **Create Campaign Owner Account**: the setup code, username, email address, password, confirm password.
3. You are signed in and taken straight to two-factor setup (an authenticator app, then your recovery codes). The Owner always uses two-factor; nothing else opens until it is set up.
4. Setup closes by itself once the Owner exists. You may also set `INITIAL_SETUP_ENABLED=false`.

Setup refuses once the Owner exists (and the link disappears), checked on the server inside the same write that creates the account, so two submissions can't both succeed. The data enforces it too: in PostgreSQL a unique index (`users_one_owner`) allows one `campaign_owner` row. The server log warns at start-up if setup is still enabled after the Owner exists, or if there is no Owner and setup is off.

Nobody can delete, suspend, disable or demote the Owner, or reset its two-factor, through User Management, the Owner included; it changes its own name, password and authenticator from Your account. If the Owner loses both its phone and its recovery codes there is no way back from the web pages yet; a server-side recovery command is planned (see Room to grow).

## Accounts and invitations

Configuration → **User Management** (in the sidebar's Configuration group and as a Campaign settings tab) is for the Owner and Game Masters. Anyone else, Assistant Game Masters and anyone using Preview as player included, gets 404.

Who manages whom: the **Owner** manages and grants Game Master, Assistant Game Master and Player. A **Game Master** manages and grants only Assistant Game Master and Player; other Game Masters and the Owner show in the table but can't be opened, and the server refuses any action on them however it is sent. Nobody can make a second Owner, change their own role, or suspend, disable or delete themselves.

The table: **Username, Display Name, Role, Account Status, 2FA Required, 2FA Status** (Enabled, Disabled, or Pending Enrollment when required but not set up yet), **Last Login, Actions**. The email address shows when you open an account.

- **Create account**: username, display name, email, role (from the roles you may grant). No password. The account is **Pending** and you get its invitation link, `https://<your ORIGIN>/invite/<token>`, with a Copy button. Send it however you like.
- The player opens the link, sees their username, display name, email and role, chooses and confirms a password, and is sent to sign in. The account is now **Active** and the link is dead.
- **Regenerate** gives a new link and revokes the old one. **Revoke** kills the open link. Links are shown once, when made: only a hash is stored, so a lost link is regenerated, not looked up.
- **Reset password** (active accounts) makes a one-time reset link the same way. The old password keeps working until the new one is set; setting it signs the account out everywhere.
- **Suspend** (for now) and **Disable** both block sign-in, end every session and revoke open links. **Reactivate** restores either (Active if it has a password, else Pending).
- **Require two-factor authentication**: a switch per account. Turning it on for an account without two-factor signs it out; it sets up an authenticator at its next sign-in. The Owner's is always on and can't be changed.
- **Reset 2FA**: removes the account's authenticator and every recovery code (you confirm your own password; the account is signed out everywhere). If two-factor is required for it, it sets up a new authenticator at its next sign-in.
- **Delete** removes the account, its memberships, bookmarks, links and sessions; type the username to confirm. Pages it wrote keep their text.
- **Edit** username, display name, email and role.
- The table has search (username, name, email), role and status filters, and sorting on every column. The audit log below lists the last 100 events, each with who did it as **Display Name (Role)**.

Guard rails, all on the server: the rank rule above; the Owner can't be removed or changed by anyone; you can't suspend, disable, delete or change the role of your own account; usernames and emails are unique, case-insensitively. Every change is in the audit log.

## Your account

Everyone opens **Your account** from the account box in the sidebar. It has four tabs, and every one of them only ever changes the signed-in account:

- **Profile**: display name and avatar.
- **Security**: change your password (your other sessions are signed out), set up, replace or (when it isn't required) turn off two-factor sign-in, make new recovery codes, and a list of recent security activity (sign-ins, failed attempts, changes).
- **Sessions**: every browser signed in to your account, with device, IP address, when it signed in, when it was last active, when it expires and which one is this session. Sign out one, or all the others.
- **Preferences**: stay signed in after the browser closes (off = signed out when the browser closes), and a notice after signing in when someone tried wrong passwords or codes on your account.

Changing your password, turning two-factor off, replacing your authenticator and making new recovery codes always ask for your current password and, when two-factor is on, a code from your app (or a recovery code). Turning two-factor on, saving the Security settings and resetting someone else's two-factor ask for your password unless you confirmed it in the last ten minutes.

## Two-factor sign-in

An authenticator app (Microsoft Authenticator, Google Authenticator, Bitwarden, Aegis, 2FAS, 1Password and the like) makes a 6-digit code every 30 seconds (TOTP, RFC 6238).

- **Setup** (`/account/two-factor`): scan the QR code or type the key, then enter a code to confirm. Nothing is stored until the code is right. You then get **10 recovery codes**, shown once, to copy, download or print.
- **Signing in**: after the password, the code (or a recovery code). Each code works once; one step of clock drift either way is accepted. Five wrong codes end the attempt.
- **Who must use it**: the Campaign Owner, always. Game Masters, Assistant Game Masters and Players are optional by default; the Owner can make a whole role *Required* (Configuration → User Management → Security), and the Owner or a Game Master can require it for one account (Accounts → Require two-factor authentication). Anyone may turn it on for themselves. A required account without it is signed out when the requirement starts, is sent to setup right after its next sign-in, can open nothing else (pages redirect to setup; other requests get 403) and can't turn two-factor off.
- **Replace authenticator** (Your account → Security): set up the new app with your password, a code from the current app and a code from the new one. The old app and old recovery codes stop working only once the new app is confirmed, and you get new recovery codes.
- **Lost phone**: use a recovery code, then set up again or make new codes. Without codes, whoever manages the account (a Game Master for Assistant Game Masters and Players, the Owner for Game Masters) uses Accounts → Manage → **Reset 2FA**. Nobody resets their own this way, and nobody can reset the Owner's.
- **Storage**: the secret is encrypted with AES-256-GCM using the server key (see `ENCRYPTION_KEY`), bound to the account. Recovery codes have 80 bits of randomness and only their SHA-256 is stored.

**Back up the key.** If the key is lost or changed, authenticator codes stop working (sign-in says so and offers recovery codes, which keep working). In Docker without `ENCRYPTION_KEY`, the key is in the stack's `app-data` volume (`/app/data/encryption.key`), which `deploy/backup.sh` includes; or set `ENCRYPTION_KEY` yourself and keep a copy.

## Passwords

At least 8 characters, at most 256, anything allowed (spaces and long passphrases welcome; no rules about symbols or capitals, and no forced periodic changes). Refused: the 20,000 most common passwords of 8 or more characters (from the NCSC list in SecLists), your username, name or email address, one repeated character, keyboard and alphabet runs, plus anything in `PASSWORD_BLOCKLIST_FILE`. The rules apply when a password is chosen (setup, invitation, reset, change, and reset links made by an administrator), checked on the server; the form shows how many characters are still missing as you type. Nothing is cut short: password fields have no length limit in the browser, and a password over the limit gets a message, never silent truncation. Existing passwords keep working. Password fields have a Show button and the `autocomplete` hints password managers use.

## Statuses and roles

| Status | Meaning |
| --- | --- |
| Pending | Waiting for the invitation to be used. Can't sign in. |
| Active | Can sign in. |
| Suspended | Can't sign in for now; sessions were ended. Reactivate to undo. |
| Disabled | Can't sign in; sessions were ended. |

| Role | Identifier | Permissions |
| --- | --- | --- |
| Campaign Owner | `campaign_owner` | Everything, including the Security settings and managing Game Masters. Exactly one; always uses two-factor; can't be deleted, suspended or demoted. |
| Game Master | `game_master` | Everything else: accounts below their rank (Assistant Game Masters and Players), invitations and password resets for them, the audit log, dashboard settings, theme and homepage, Foundry and integrations, and all campaign content. |
| Assistant Game Master | `assistant_game_master` | Campaign content: entries and pages, Directory Manager, property kits, page templates, relationship types, and GM-only material. No settings, integrations or accounts, so no way to promote themselves or change a Game Master. |
| Player | `player` | What is shared with players, their character, bookmarks. No configuration or User Management. |

On the server: configuration pages and their actions require the `system.configure` capability (Game Master), User Management requires `users.manage` (Owner and Game Master) plus the rank rule, the Security settings require `security.manage` (Owner only), and content requires the campaign role `gm`, which Game Masters and Assistant Game Masters both hold. The sidebar and settings tabs hide what a role can't open, but hiding is a convenience: every page and action checks again.

## Security

- **Passwords**: Argon2id (`hash-wasm`, a WebAssembly build, in line with the no-native-binaries rule), 19 MiB memory, 2 iterations, 1 lane (OWASP's first recommended setting), random 16-byte salt, PHC string. See Passwords above for the rules. Parameters live in each hash; older weaker hashes are upgraded at the next sign-in.
- **Sessions**: 256-bit random token in the `ledger_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` when the site is served over HTTPS, so set `ORIGIN` to the `https://` address behind a proxy). Only its SHA-256 is stored, and the Sessions tab names sessions by a further hash, never the stored id. A new token at every sign-in. Every request re-reads the account, so a disabled or deleted account is out on its next click. A session ends after the inactivity timeout or the longest-session limit, whichever comes first. Changing your password, turning two-factor on or off, replacing it, an administrator resetting it, suspending or disabling the account, or requiring two-factor for an account that hasn't set it up signs out the account's other sessions.
- **Invitations**: 256-bit random tokens, stored as SHA-256 hashes, single use, revocable, regenerable, expiring. Invitation pages send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- **Sign-in limits** (stored with the data, so in PostgreSQL in production, and kept across restarts): wrong passwords, wrong codes and wrong current passwords count against the account and the address. An account pauses for 1 minute after 5 failures, 5 minutes after 10, 15 after 15, then an hour for every further 5; an address after 20, 40, 60, then hourly per 20. Pauses end on their own (no permanent lockouts) and a successful sign-in clears the account's count; a quiet day clears any count. Names that match no account are counted in memory with the same rule, so a pause looks the same for real and made-up usernames, and the table can't be filled with junk. An unknown username takes as long to refuse as a wrong password and gets the same message. On top of that, per process: 60 sign-in requests, 30 invitation-link requests and 10 setup submissions per address per 15 minutes.
- **Authorization** is on the server: the request hook sends signed-out visitors to `/login` (or 401 for non-page requests); campaign pages check membership and role (`#lib/server/access`); configuration checks `system.configure` and User Management `users.manage` on every load and action. Form posts are checked against `ORIGIN` by SvelteKit (CSRF).
- **Audit log**: Campaign Owner setup; account create/edit/role change/suspend/disable/reactivate/delete; two-factor required or made optional per account, authenticator replaced; invitation create/regenerate/revoke/redeem; password reset start/finish and password changes; sign-in, sign-out, failed sign-in and pauses (account and address); sessions signed out; two-factor on/off/reset, recovery codes used and regenerated; Security settings changes. Each with when, from which address, and who: their display name (else username) and role *at the time*, stored with the event, so entries stay right after renames, role changes and deletions. Actions with no account behind them (failed sign-ins, pauses) show as **System**. Passwords, codes, secrets and session tokens are never written to it; failed sign-ins for names that match no account aren't logged at all, because people sometimes type a password into the username box. Kept for the retention period in the Security settings (default 365 days) and at most the newest 20,000 events.
- **Secrets stay out of user records**: password hashes, two-factor secrets, recovery-code hashes, invitation hashes and session hashes are separate tables, never part of the user object pages receive or any administrator page's data; User Management only sees whether two-factor is on.

## Storage and upgrading

Data version 15 adds the **Campaign Owner** (`systemRole: 'campaign_owner'`), the `suspended` status and the per-account `mfaRequired` switch. The upgrade makes the Game Master who ran setup (from the audit log, else the earliest active Game Master with a password) the Owner; setup audit entries read "Campaign Owner account initialized". Nothing else changes: every account, password, two-factor enrolment and session is kept. If the new Owner hasn't set up two-factor, it is asked to at its next request. PostgreSQL schema migration `0008_campaign_owner` widens the role and status checks and adds the unique index `users_one_owner` (at most one Owner).

Data version 14 adds `mfa` (two-factor enrolments), `authThrottles` (sign-in counters and pauses) and `securitySettings` (one row), and session fields `mfa`, `authAt` and `notice`; PostgreSQL schema migration `0007_account_security` adds the tables `user_mfa`, `auth_throttles` and `security_settings`. Nothing existing changes: every account, password and session is kept. (Version 14 alone made two-factor required for Game Masters by default; from version 15 only the Owner is required by default.)

Data version 10 added `credentials`, `invitations`, `sessions` and `auditLog` to the ledger, and `email`, `systemRole`, `status`, `createdAt`, `lastLoginAt` to users. Data version 11 renames the roles (`admin` becomes `game_master`; `assistant_game_master` is new) and gives audit entries `actorName`, `actorRole` and `targetName`. With PostgreSQL, schema migration `0004_accounts` added the tables `user_credentials`, `invitations`, `auth_sessions` and `audit_log` and the `users` columns `email` (unique), `status` and `system_role`; `0005_gm_roles` relabels `system_role` and adds `audit_log.actor_role`.

**From the first accounts release (data version 10):** Administrator accounts become Game Masters. Passwords, sessions, invitations and the audit log are kept. Older audit entries get the actor's current name and role (the best available) and "Deleted account" for accounts that no longer exist; "Administrator set up" entries read "Game Master account initialized".

**From before accounts (version 9 or older):** every user keeps its id, name, memberships and bookmarks and becomes a **pending** account with no password. Game masters become Game Master accounts, everyone else players; usernames are made lowercase and unique. Start once with `GM_SETUP_ENABLED=true`: setup takes over the existing game master profile as the Campaign Owner (the page says which), then invite the others from User Management.

The JSON store keeps a copy of the old file as `ledger.json.v<N>.bak`. Demonstration mode (`LEDGER_DEMO=true`) works the same way: setup takes over the demo's game master profile, and the demo players are pending accounts you can invite.

## Room to grow

Permissions are layered so later features slot in without a rewrite (see `src/lib/server/auth/permissions.ts`):

1. **Account status**: only active accounts have sessions.
2. **System role → capabilities** (`can(user, 'users.manage')`): `users.manage`, `audit.read`, `system.configure`, `content.manage`, `security.manage`. Roles also have a rank (Owner 3, Game Master 2, Assistant Game Master 1, Player 0): `outranks(actor, target)` decides who may manage whom. A new role or capability is one table entry; routes ask for capabilities, never role names.
3. **Campaign role** (`Campaign.members[].role`) through `roleIn` and `canView` in `#lib/server/access`. Campaign-specific roles extend this.
4. Next: explicit grants (narrowing what an Assistant Game Master sees of GM content, for example) (subject, resource kind, resource id, permission) for character assignments, directory permissions and individual pages, consulted by `canView` and `restrictedForPlayers`, which already walk directories and parent pages.
5. Planned: an owner recovery command run on the server (for a Campaign Owner who lost both phone and recovery codes), optional email delivery of links, audit filtering and export, and passkeys.
