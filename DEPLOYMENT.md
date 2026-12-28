# Hosting Campaign Ledger

Campaign Ledger runs as one Node.js process with its own PostgreSQL database. There are two supported ways to host it:

- **[GitHub Codespaces](#github-codespaces)**: nothing to install; a codespace builds and runs the app, and players open its forwarded address.
- **[Your own Linux machine or WSL](#your-own-linux-machine-or-wsl)**: the same start script, with PostgreSQL installed from your distribution.

One deployment is one campaign. For a second campaign, use a second codespace (or a second copy of the repository with its own `.ledger/` folder and port).

Everything the app keeps (database, uploads, encryption key, settings, backups, logs) lives in `.ledger/` at the top of the repository. Git ignores it.

---

## GitHub Codespaces

### Start it

1. On the repository's GitHub page choose **Code → Codespaces → Create codespace on main** (or on `develop`). A 2-core machine is enough.
2. Wait while the codespace is set up. The first time it installs PostgreSQL 17 and the app's packages, then builds and starts the app. That takes a few minutes; `.ledger/logs/start.log` shows progress.
3. In the terminal, run `npm run host:status`. It shows the app's address and, on a new installation, the one-time **setup code**:

   ```text
   [ledger] App: ready at https://NAME-3000.app.github.dev
   [ledger] No Master User yet: open https://NAME-3000.app.github.dev/setup and enter the setup code ABCD-EFGH-...
   ```

4. Open that address (or the **Ports** tab → port 3000 → the globe icon), go to `/setup`, enter the code and create the Master User account.

Every time the codespace starts again, the database and the app start by themselves. After a `git pull`, run `npm run host:restart`: it installs changed packages, rebuilds, and starts the new version, which applies any database migrations as it starts.

### Let players in

Forwarded ports are **private** by default: only you, signed in to GitHub, can open them. To let players in without a GitHub account, make the port public:

- `npm run host:share`, or
- the **Ports** tab → right-click port 3000 → **Port Visibility → Public**.

Then send players the `https://NAME-3000.app.github.dev` address. Everything else (accounts, invitations, two-factor sign-in) works as usual. To make the port public on every start, set `LEDGER_SHARE_PUBLIC=true` in `.ledger/settings.env`.

### What to know about Codespaces as a host

- **It sleeps.** A codespace stops after a period without activity in the editor or terminal (30 minutes by default; up to 4 hours in [your Codespaces settings](https://github.com/settings/codespaces) under *Default idle timeout*). Players' visits do not count as activity. While it is stopped, the address doesn't answer. Start it again from [github.com/codespaces](https://github.com/codespaces); the app comes back on its own with all data.
- **It costs usage.** Running time and storage count against your account's monthly Codespaces allowance; see [Codespaces billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-codespaces/about-billing-for-github-codespaces).
- **Stopped codespaces are deleted eventually** (after 30 days unused, by default). Stopping or rebuilding keeps `.ledger/`; **deleting the codespace deletes the campaign**. Take [backups](#backups) and download them.
- **The address is tied to the codespace.** A new codespace gets a new name and a new address.

### How the address works

Codespaces' port forwarding calls the app with `Host: localhost:3000` and puts the public address in `X-Forwarded-Host`. You don't need to set `ORIGIN`: `scripts/start.js` recognizes requests forwarded for this codespace's own address (`https://$CODESPACE_NAME-3000.$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`), treats them as HTTPS (so sign-in cookies are `Secure`), and takes the visitor's address from `X-Forwarded-For` for sign-in limits and the audit log. Any other request (VS Code's own `localhost` forwarding, `curl` inside the codespace) is plain `http://localhost:3000`. A request that claims some other forwarded host is treated as local, so form posts from it fail the cross-site check.

### Development in a codespace

`npm run dev` works too, but the dev server is for coding: it uses the JSON file store unless `DATABASE_URL` is set, and its forms only work at `http://localhost:5173` through VS Code's port forwarding. Host the campaign with `npm run host:start`.

---

## Your own Linux machine or WSL

The same script runs on Ubuntu, Debian and WSL Ubuntu on Windows.

```sh
sudo apt install -y git curl postgresql      # PostgreSQL server programs (16 or newer)
# Node.js 22 or newer, e.g. from NodeSource:
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
cd ~/Campaign-Ledger
npm run host:start                           # http://localhost:3000
```

The script makes its own database in `.ledger/postgres` on port **5433**, so it doesn't touch the PostgreSQL service Ubuntu starts on 5432 (you can stop that one: `sudo service postgresql stop`). It doesn't need `sudo` and must not run as root. On WSL, open http://localhost:3000 in Windows; other devices on your network need Windows port forwarding, and the internet needs an HTTPS reverse proxy or tunnel (set `ORIGIN` then, see below).

**Already running your own PostgreSQL?** Set `DATABASE_URL` (or `POSTGRES_HOST` and friends) in `.ledger/settings.env` or the environment; the script then uses that server and starts none of its own. `npm run dev` without a database still uses `data/ledger.json`, as before.

**Without the script.** `npm run build`, then `NODE_ENV=production DATABASE_URL=postgres://... ENCRYPTION_KEY_FILE=/path/encryption.key npm start`. Production never uses the JSON file store.

---

## Commands

| Command | What it does |
| --- | --- |
| `npm run host:start` | Starts the database, installs packages and builds if the code changed, starts the app and waits until it's ready. |
| `npm run host:stop` | Stops every running copy of the app, then the database. |
| `npm run host:restart` | Stops every running copy of the app, leaves the database running, then starts the app like `host:start`. Use after `git pull`, a settings change, or when the app is stuck or "already running". |
| `npm run host:status` | What's running, the address, and the setup code while no Master User exists. |
| `npm run host:logs` | Follows the app's log (`.ledger/logs/app.log`). |
| `npm run host:share` | Makes port 3000 public in a codespace. |
| `npm run host:backup` | Writes a backup to `.ledger/backups/`. |
| `bash scripts/codespace.sh restore FILE` | Replaces the campaign with a backup (asks first). |
| `npm run host:reset` | For development: deletes the database and uploads and starts an empty ledger, after a backup (asks first). |
| `bash scripts/codespace.sh ledger ARGS` | The operations CLI: `status`, `migrate`, `export-json FILE`, `import-json FILE`, `renumber-history`, `split-campaign ...`. |

If the app stops on its own (for example the database went away), the script starts it again after 5 seconds.

`host:restart` and `host:stop` don't rely only on the copy the script remembers starting. They also stop leftover copies of the app from this folder (an old supervisor, a bare `node scripts/start.js` or `node build/index.js`, a background start that is still building) and any program of yours listening on port 3000, then check that the port is free. PostgreSQL is left alone by `host:restart`. If the port is held by a program the script can't stop (another user's, or on WSL a Windows program), it says so and stops without starting.

---

## Settings

All optional. Put them in `.ledger/settings.env` (made on the first start, one `NAME=value` per line, no quotes) and run `npm run host:restart`. In a codespace, [Codespaces secrets](https://docs.github.com/en/codespaces/managing-your-codespaces/managing-your-account-specific-secrets-for-github-codespaces) with the same names work too and win over the file. The app checks its settings when it starts and stops with a clear message if one is malformed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LEDGER_CAMPAIGN_NAME` | `My Campaign` | Name of the empty campaign a new install starts with. |
| `LEDGER_SHARE_PUBLIC` | `false` | Codespaces: make port 3000 public on every start. |
| `INITIAL_SETUP_ENABLED` | `true` | Shows **Create Master User Account** until it exists (then setup closes by itself). `false` hides it entirely. Older names `GM_SETUP_ENABLED` and `ADMIN_SETUP_ENABLED` still work. |
| `INITIAL_SETUP_TOKEN` | random | A fixed setup code (16+ letters or digits) instead of a new random one on each start. |
| `ORIGIN` | worked out per request | The public address when you put the app behind your own HTTPS proxy or tunnel, e.g. `https://ledger.example.com` (no trailing slash). Not needed in Codespaces or on `localhost`. |
| `PORT` | `3000` | The app's port. Give a second copy on the same machine its own. |
| `LEDGER_DB_PORT` | `5433` | Port of the script's own PostgreSQL (listens on 127.0.0.1 only). |
| `ENCRYPTION_KEY` | generated | Encrypts two-factor secrets. Without it a key is generated once into `.ledger/encryption.key`. Never change it once in use; the app refuses to start with a different key than the database was set up with. Older name `LEDGER_SECRET_KEY`. |
| `DEMO_MODE` | `false` | `true` fills an **empty** database with the demonstration campaign (demo people have no passwords). |
| `MAX_UPLOAD_SIZE_MB` | `50` | Largest upload request. Per-kind limits stay: map images 24 MB, banners 5 MB, avatars 2 MB. |
| `IMPORT_MAX_FILE_MB`, `IMPORT_MAX_RECORDS`, `IMPORT_ZIP_MAX_MB`, `IMPORT_ZIP_MAX_FILES`, `IMPORT_ZIP_MAX_RATIO` | `50`, `50000`, `200`, `2000`, `200` | Data import limits (Campaign Settings → Data Management): largest file, most records per import, total unpacked size and file count of a ZIP archive, and the largest compression ratio of one archived file (higher looks like a zip bomb and is refused). Files are read in the browser; records reach the server in batches. See docs/data-import.md. |
| `TZ` | system | Time zone, e.g. `America/Chicago`. |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug`. Passwords and keys are removed from every log line. |
| `COMPRESS_RESPONSES` | `true` | Gzip pages and JSON for browsers that accept it. `false` when your own proxy already compresses. |
| `LEDGER_VERIFY_WRITES`, `LEDGER_WRITE_STATS` | `false` | Troubleshooting saves: check each tracked save against a full comparison (slower); log how each save was prepared, its rows and time. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | none | Behind your own reverse proxy: where the visitor's address is. Set only when the proxy overwrites the header. |
| `INVITE_EXPIRY_HOURS`, `SESSION_DAYS`, `SESSION_IDLE_HOURS` | `72`, `14`, `168` | Invitation link lifetime, sign-in lifetime (the Master User can change these in the app). |
| `DATABASE_URL` or `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_SSLMODE` | the script's own database | Use another PostgreSQL server. `DATABASE_URL` wins over the parts. |
| `MIGRATE_ON_START` | `true` | Apply database migrations at start-up. |

There is no `SESSION_SECRET`: sign-in sessions are random tokens stored hashed in the database, so nothing needs signing.

---

## Backups

`npm run host:backup` writes `.ledger/backups/campaign-ledger-DATE-TIME.tar.gz` with the database (`pg_dump` custom format), the uploads, the encryption key and `settings.env`. The file holds the encryption key, so keep it private. In a codespace, download it: in the Explorer, right-click the file → **Download**. Back up before every update that lists a migration in the CHANGELOG.

To restore, put the file in the repository (in a codespace, drag it into the Explorer), then:

```sh
bash scripts/codespace.sh restore .ledger/backups/campaign-ledger-DATE-TIME.tar.gz
```

It asks first, stops the app, replaces the database, uploads and key, and starts the app again. This also moves a campaign to a new codespace or from WSL to a codespace: back up on the old one, restore on the new one.

### Starting over with an empty database

For development, `npm run host:reset` deletes the campaign, every account and all uploads, builds a new empty database and starts the app. It asks first; `npm run host:reset -- --yes` doesn't. At the end it shows the setup code for a new Master User.

- It makes a backup first and reads it back. If that fails, nothing is deleted. The last line it prints is the command that restores that backup.
- `.ledger/settings.env`, the encryption key, the database password and earlier backups stay. With `DEMO_MODE=true` in the settings, the new database is filled with the demonstration campaign.
- Each reset adds a backup to `.ledger/backups/`; delete old ones yourself.
- It refuses to run when `DATABASE_URL` or `POSTGRES_HOST` points at your own server.

### Rolling back an update

Older versions refuse to start on a newer database (the app never downgrades one). If no migration came in between, check out the old version and `npm run host:restart`. Otherwise restore the backup you made before updating, then run the old version; changes made after the update are lost. `CHANGELOG.md` names every migration.

**Back to a version without stable history positions** (any build before the release that lists "stable audit and history order"): that release added no migration, but older builds expect the audit log and page history numbered 0, 1, 2… with no gaps. Renumber with the current version before you check out the old one. Nothing is lost and the order does not change:

```bash
npm run host:stop
bash scripts/codespace.sh ledger renumber-history
git checkout OLD-VERSION      # for example v0.4.0
npm run host:start
```

Rolling forward again needs nothing: the newer build reads either numbering.

---

## Importing an existing `ledger.json`

From a ledger that ran without a database (`npm run dev`, data in `data/ledger.json`). The importer keeps every id and link, upgrades old data versions, checks every record before writing, writes everything in one transaction, reads it back to confirm it matches, and never changes your file. It replaces the empty starter campaign of a fresh install and refuses a database that already holds accounts or content.

Copy `data/ledger.json` (and `data/secret.key`, `data/uploads/` if you have them) into the repository folder, start once with `npm run host:start` (don't create the Master User if your file has accounts), then:

```sh
npm run host:stop
bash scripts/codespace.sh ledger import-json data/ledger.json --dry-run   # must end with "Dry run OK"
bash scripts/codespace.sh ledger import-json data/ledger.json             # must end with "Import OK"
cp data/secret.key .ledger/encryption.key 2>/dev/null; chmod 600 .ledger/encryption.key
cp -a data/uploads/. .ledger/uploads/ 2>/dev/null
npm run host:start
```

Copy the key **before** starting again if anyone already used an authenticator app. `ledger export-json FILE` turns the database back into a JSON file.

---

## Start-up and health checks

When the app starts it:

1. checks its settings (stops with a list of problems if any);
2. connects to PostgreSQL, retrying with growing waits;
3. takes the writer lock (one app per database);
4. applies pending migrations;
5. verifies every table exists;
6. upgrades stored records to this version, or starts an empty campaign in a new database (never overwriting existing data);
7. checks the encryption key against the database (made once on the first start);
8. logs whether Master User setup is open, with the setup code;
9. starts the web server and reports ready.

- `GET /api/health`: `200 {"status":"ok"}` while the process runs.
- `GET /api/ready`: `200 {"status":"ready"}` when start-up finished and PostgreSQL answers, `503` otherwise. The start script waits for it.

If the database goes away, a change waits and retries for about 30 seconds, then the app stops and the start script starts it again; it never falls back to file storage, and nothing is reported saved until PostgreSQL has committed it.

---

## Security

- The script's PostgreSQL listens on 127.0.0.1 only, with a random password in `.ledger/db-password`; in a codespace its port is never forwarded.
- No secrets in the repository, no default accounts or passwords. Generated secrets stay in `.ledger/` (mode 700) and are never regenerated once in use (the app refuses to start instead).
- The Master User is created once, through the app, with a one-time setup code from the server log, and must use two-factor sign-in. Demo data only when `DEMO_MODE` is on, only into an empty database.
- A public codespace port is reachable by anyone with the address, like any website: everything still needs a sign-in. Keep it private while you're the only one using it.
- Start-up never drops or recreates data; migrations only add. Data is replaced or deleted only through `restore` and `reset`, which ask first.

---

## Troubleshooting

| You see | Do this |
| --- | --- |
| The address shows a GitHub sign-in page for players | The port is private: `npm run host:share`. |
| The address doesn't answer | The codespace is stopped (idle timeout): start it from github.com/codespaces. |
| `npm run host:status` says starting for a long time | `cat .ledger/logs/start.log` (install and build) and `npm run host:logs`. |
| `PostgreSQL is not installed` | Codespaces: `bash .devcontainer/install-postgres.sh`. WSL: `sudo apt install postgresql`. |
| `initdb: cannot be run as root` | Run the script as your normal user, not with `sudo`. |
| `[db] not ready (...)` | `tail .ledger/logs/postgres.log`. |
| `The encryption key is missing` / `ENCRYPTION_KEY does not match` | `.ledger/encryption.key` was lost or `ENCRYPTION_KEY` changed: restore it from a backup, or set the original key. |
| `Another Campaign Ledger web process already owns this database` | Two apps point at one database; `npm run host:restart` stops the copies from this folder, or `npm run host:stop` the other one. |
| `Could not free port 3000` | Something the script can't stop holds the port: `sudo fuser -k 3000/tcp` for another user's program; on WSL check Windows with `netstat -ano \| findstr :3000` in PowerShell; or set `PORT=3001` in `.ledger/settings.env`. |
| Forms say "Cross-site POST form submissions are forbidden" | Open the app at the address `host:status` shows. Behind your own proxy, set `ORIGIN`. |
| Can't find the setup code | `npm run host:status`, or search `.ledger/logs/app.log` for `setup code`. Each restart prints a new one. |

---

## How storage works

Every kind of record has its own table, with foreign keys, campaign isolation enforced by composite foreign keys, check constraints and indexes. Rich text and other nested content stay in a JSONB column next to the indexed columns. The app keeps a working copy in memory for fast permission checks and saves each change as one transaction before answering. Schema changes are versioned migrations (`src/lib/server/db/migrations.ts`) applied by Kysely under a lock. More: [docs/production/architecture.md](docs/production/architecture.md).

## Known limitations

- One app process per database (it keeps a working copy in memory); not for running several replicas.
- Memory grows with the ledger; a very large world needs a few hundred MB of RAM.
- Per-kind upload limits are fixed in code; `MAX_UPLOAD_SIZE_MB` can lower, not raise, them.
- A codespace is a development machine, not an always-on server: it sleeps when idle and its address changes with each new codespace.
