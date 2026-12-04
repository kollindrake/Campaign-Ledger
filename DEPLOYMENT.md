# Deploying Campaign Ledger with Docker and Portainer

Campaign Ledger runs as two independent parts:

| Stack | File | What it holds |
| --- | --- | --- |
| **Campaign Ledger** (the app) | `compose.app.yml` | The web app: pages, sign-in, two-factor, uploads, health checks. Disposable: replace it any time. |
| **PostgreSQL** (the database) | `compose.db.yml` | Every campaign record, account, session, two-factor secret (encrypted), setting and audit entry. |

They talk over a shared Docker network called **`campaign-ledger`**. You can update, restart or roll back the app without touching the database, and back up or maintain the database without rebuilding the app. Prefer one stack? `compose.yml` holds both, with the same names, so you can split it later without moving data. Already run PostgreSQL somewhere? Skip the database stack and point the app at your server ([below](#using-an-existing-postgresql-server)).

Where things live:

| Data | Where |
| --- | --- |
| Campaigns, pages, maps (records), accounts, sessions, two-factor, settings, audit log | PostgreSQL, volume `campaign-ledger-db-data` |
| Uploaded images (banners, site icon, avatars, map and marker images) | volume `campaign-ledger-uploads`, mounted at `/app/uploads`. The records that use them (and their names, types and sizes) are in PostgreSQL. |
| Encryption key for two-factor secrets | **your** `ENCRYPTION_KEY` setting (keep a copy with your backups) |
| Everything else in the app container | nothing: the container is read-only apart from uploads |

Contents: [Before you start](#before-you-start) · [Install with Portainer](#install-with-portainer) · [One-stack install](#one-stack-install-compose-yml) · [Existing PostgreSQL server](#using-an-existing-postgresql-server) · [Import your ledger.json](#importing-your-existing-ledgerjson) · [Settings](#settings) · [Reverse proxies](#reverse-proxies-and-https) · [Start-up and health](#start-up-and-health-checks) · [Updating and rolling back](#updating) · [Backups](#backups-and-restoring) · [Security](#security) · [Troubleshooting](#troubleshooting) · [How storage works](#how-storage-works) · [Known limitations](#known-limitations)

---

## Before you start

You need a Docker host with Portainer (or plain Docker Compose v2), and the image `ghcr.io/kollindrake/campaign-ledger`. Tags:

| Tag | Meaning |
| --- | --- |
| `latest` | the newest stable release (from `main`) |
| `v0.2.0`, `0.2.0`, `0.2` | one release; pin this in production so updates happen only when you choose |
| `dev` | the newest `develop` build: for trying things, not for your real campaign |
| `sha-1a2b3c4` | one exact commit (reproducible) |

Images are built for **amd64** (most PCs and servers) and **arm64** (Raspberry Pi 4/5, Apple Silicon, ARM servers).

### If the image is private

GitHub packages from a private repository are private too. Either make the package public (GitHub → your profile → **Packages** → `campaign-ledger` → **Package settings** → **Change visibility**), or let Portainer sign in:

1. GitHub → **Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token**. Tick only **`read:packages`**. Copy the token.
2. Portainer → **Registries → Add registry → Custom registry**: name `GHCR`, URL `ghcr.io`, turn on **Authentication**, username = your GitHub username, password = the token.
3. When deploying a stack, Portainer now pulls from `ghcr.io` with it.

(Plain Docker: `echo TOKEN | docker login ghcr.io -u YOUR_GITHUB_NAME --password-stdin`.)

### Make your secrets

Run these anywhere with `openssl` (your WSL Ubuntu works), and paste each result into a password manager **now**:

```sh
echo "POSTGRES_PASSWORD=$(openssl rand -base64 32 | tr -d '/+=')"
echo "POSTGRES_ADMIN_PASSWORD=$(openssl rand -base64 32 | tr -d '/+=')"
echo "ENCRYPTION_KEY=$(openssl rand -base64 32)"
```

- `POSTGRES_PASSWORD`: the app's database account. Same value in both stacks.
- `POSTGRES_ADMIN_PASSWORD`: the database superuser, for maintenance only. Only the database stack uses it.
- `ENCRYPTION_KEY`: encrypts two-factor secrets. **Never change or lose it**; a backup without it can't restore two-factor sign-in. The app refuses to start with a different key than the database was set up with, so a typo can't silently lock you out.

There is no `SESSION_SECRET`: sign-in sessions are random tokens stored (hashed) in the database, so there's nothing to sign.

---

## Install with Portainer

### 1. Create the shared network (once)

Portainer → **Networks → Add network** → name `campaign-ledger`, driver `bridge` → **Create the network**.

(Command line: `docker network create campaign-ledger`.)

### 2. Deploy the database stack

Portainer → **Stacks → Add stack** → name `campaign-ledger-db` → **Web editor** → paste the contents of [`compose.db.yml`](compose.db.yml).

Under **Environment variables** add:

| Name | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | from above |
| `POSTGRES_ADMIN_PASSWORD` | from above |
| `TZ` (optional) | e.g. `America/Chicago` |

**Deploy the stack.** After about 20 seconds `campaign-ledger-db` shows **healthy**. On its first start it creates the database `campaign_ledger` and the account `ledger`, which owns that database but is not a superuser. No port is opened on the host.

### 3. Deploy the app stack

**Stacks → Add stack** → name `campaign-ledger` → **Web editor** → paste [`compose.app.yml`](compose.app.yml). Environment variables (the **Advanced mode** button lets you paste a whole `.env`, see [`.env.example`](.env.example)):

| Name | Value |
| --- | --- |
| `ORIGIN` | the exact address people will open, e.g. `https://ledger.example.com` or `http://192.168.1.20:3000` (no trailing slash) |
| `POSTGRES_PASSWORD` | the same as in the database stack |
| `ENCRYPTION_KEY` | from above |
| `INITIAL_SETUP_ENABLED` | `true` (for the first start only) |
| `LEDGER_TAG` (optional) | an image tag, e.g. `v0.2.0` (default `latest`) |
| `LEDGER_PORT` (optional) | host port, default `3000` |
| `TZ` (optional) | e.g. `America/Chicago` |

**Deploy the stack.** The app waits for the database, creates its tables, and starts a new, empty campaign. When it shows **healthy**, open **Containers → campaign-ledger → Logs**. You'll see:

```
[setup] No Campaign Owner yet. Open /setup in the browser and enter
[setup] this one-time setup code:  7KQ2-M9XA-...
```

### 4. Create the Campaign Owner

Open your `ORIGIN` in a browser → **Create Campaign Owner Account** → paste the **setup code**, choose a username, email and password (at least 8 characters) → set up your authenticator app (required for the Owner) → save the recovery codes somewhere safe.

The setup code proves you run the server: without it, whoever reached the page first could claim the Owner account. It changes on every restart and stops working once the Owner exists. (For scripted installs you can set your own with `INITIAL_SETUP_TOKEN`, 16+ characters.)

### 5. Close setup

Stacks → `campaign-ledger` → **Editor** → set `INITIAL_SETUP_ENABLED` to `false` → **Update the stack**. Setup is closed anyway once the Owner exists; this removes the page entirely.

Now invite people from **Configuration → User Management** (Game Masters, Assistant Game Masters, Players). Accounts, passwords and two-factor live in PostgreSQL, so they survive every app update.

---

## One-stack install (`compose.yml`)

Everything on one host in one stack:

```sh
mkdir -p ~/campaign-ledger && cd ~/campaign-ledger
# put compose.yml and .env.example here (from the repository), then:
cp .env.example .env
nano .env                  # fill in ORIGIN, POSTGRES_PASSWORD, POSTGRES_ADMIN_PASSWORD, ENCRYPTION_KEY
docker compose up -d
docker compose logs campaign-ledger | grep setup     # the one-time setup code
```

In Portainer: one stack, paste `compose.yml`, add the same variables. It creates the `campaign-ledger` network itself. To split later: remove this stack (volumes stay), create the network, then deploy `compose.db.yml` and `compose.app.yml`; they find the same volumes.

---

## Using an existing PostgreSQL server

Any PostgreSQL 14 or newer works (tested with 17). On that server, as an administrator:

```sql
create role ledger login password 'a-long-random-password';
create database campaign_ledger owner ledger;
\c campaign_ledger
alter schema public owner to ledger;
revoke all on database campaign_ledger from public;
```

The account needs to own its database (the app creates and migrates its own tables), and nothing more: not superuser, no `createdb`, no `createrole`.

Then deploy only the app stack and set **either**

- `DATABASE_URL=postgres://ledger:PASSWORD@db.example.lan:5432/campaign_ledger` (percent-encode special characters in the password), **or**
- `POSTGRES_HOST=db.example.lan`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`.

`DATABASE_URL` wins when both are set. TLS: add `?sslmode=require` to the URL or set `POSTGRES_SSLMODE=require` (the server certificate is verified; use `no-verify` for a self-signed certificate on a trusted network). If the server is another container on this Docker host, attach it to the `campaign-ledger` network and use its container name as the host. If it's elsewhere, the app stack still needs the `campaign-ledger` network to exist (create it once) or remove the `networks` lines from `compose.app.yml`.

Only **one** app container may use a database at a time; a second one waits, then refuses to start.

---

## Importing your existing `ledger.json`

The importer copies your current `data/ledger.json` into PostgreSQL. It keeps every id and link, upgrades old data versions in memory, checks every record (missing or cross-campaign references, duplicates) before writing, writes everything in **one transaction** (all or nothing), reads it all back to confirm it matches, and **never changes your file**. It refuses a database that already holds an imported or used ledger, so it can't run twice. It does replace the empty starter campaign the app creates on its first start, so you can import after step 3 above (before creating the Owner if your file already has accounts; your old Owner/GM account comes with it).

From WSL, on the Docker host (copy-paste; adjust the first line to where your file is):

```sh
cd ~/Campaign-Ledger                        # the folder that holds data/ledger.json
docker stop campaign-ledger                 # the importer needs the database to itself

# 1. a dry run: checks the file, writes nothing
docker run --rm --network campaign-ledger \
  -e POSTGRES_HOST=campaign-ledger-db -e POSTGRES_PASSWORD='YOUR_POSTGRES_PASSWORD' \
  -v "$PWD/data:/import:ro" \
  ghcr.io/kollindrake/campaign-ledger:latest \
  node build-cli/ledger.js import-json /import/ledger.json --dry-run

# 2. if it ends with "Dry run OK", import for real (same command without --dry-run)
docker run --rm --network campaign-ledger \
  -e POSTGRES_HOST=campaign-ledger-db -e POSTGRES_PASSWORD='YOUR_POSTGRES_PASSWORD' \
  -v "$PWD/data:/import:ro" \
  ghcr.io/kollindrake/campaign-ledger:latest \
  node build-cli/ledger.js import-json /import/ledger.json

docker start campaign-ledger
```

It ends with `Import OK: every row read back identically.` or lists what is wrong (nothing is written then). Also copy your uploads:

```sh
docker run --rm -v campaign-ledger-uploads:/to -v "$PWD/data/uploads:/from:ro" postgres:17.12-alpine \
  sh -c 'cp -a /from/. /to/ && chown -R 1000:1000 /to'
```

**Two-factor from the old install:** if anyone already set up an authenticator app, the old server's key is in `data/secret.key`. Set `ENCRYPTION_KEY` in the app stack to its contents (`cat data/secret.key`) before you `docker start campaign-ledger` after the import (an import that replaced the empty starter campaign lets the next start adopt that key). Otherwise those accounts sign in with a recovery code and set up their app again.

Other commands in the image: `node build-cli/ledger.js status` (schema, data version, row counts), `export-json FILE` (database back to a JSON file), `migrate`.

---

## Settings

All settings are environment variables. Defaults suit Docker; the ones in **bold** are required in production. The app checks them at start-up and refuses to start with a clear message if something is missing or malformed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `production` (in the image) | Production mode: PostgreSQL, `ORIGIN` and `ENCRYPTION_KEY` required; no JSON file storage. |
| `HOST` | `0.0.0.0` | Listening address inside the container. |
| `PORT` | `3000` | Listening port inside the container. |
| **`ORIGIN`** | none | Public address, e.g. `https://ledger.example.com`. Must match the browser's address bar exactly (form posts are checked against it, and `https://` makes sign-in cookies `Secure`). |
| `DATABASE_URL` | none | Full PostgreSQL connection string. **Wins** over the `POSTGRES_*` variables. |
| `POSTGRES_HOST` | `campaign-ledger-db` (in the compose files) | Database host, used when `DATABASE_URL` is empty. |
| `POSTGRES_PORT` | `5432` | |
| `POSTGRES_DB` | `campaign_ledger` | |
| `POSTGRES_USER` | `ledger` | |
| **`POSTGRES_PASSWORD`** | none | Or `POSTGRES_PASSWORD_FILE` (Docker secrets). |
| `POSTGRES_SSLMODE` | none | `disable`, `require`, `verify-full` or `no-verify`. |
| `POSTGRES_ADMIN_PASSWORD` | none | Database stack only: the `postgres` superuser. |
| **`ENCRYPTION_KEY`** | none | 32 random bytes (`openssl rand -base64 32`). Encrypts two-factor secrets. Never change it. Older name `LEDGER_SECRET_KEY`; a key file via `ENCRYPTION_KEY_FILE` also works. |
| `INITIAL_SETUP_ENABLED` | `false` | `true` opens `/setup` until the Campaign Owner exists. Older names `GM_SETUP_ENABLED`, `ADMIN_SETUP_ENABLED` still work (the newest name set wins). |
| `INITIAL_SETUP_TOKEN` | random | Fixed setup code instead of the random one in the log (16+ characters). |
| `DEMO_MODE` | `false` | `true` (or a demo campaign's slug) fills an **empty** database with the demonstration campaign. Demo people have no passwords and can't sign in. Older name `LEDGER_DEMO`. |
| `LEDGER_CAMPAIGN_NAME` | `My Campaign` | Name of the empty campaign a new installation starts with. |
| `UPLOAD_DIR` | `/app/uploads` | Where uploads are stored (mount a volume there). Older name `LEDGER_UPLOADS`. |
| `MAX_UPLOAD_SIZE_MB` | `50` | Largest request (an upload plus its form). Individual limits stay: map images 24 MB, banners 5 MB, avatars 2 MB. |
| `TZ` | `UTC` | Server time zone (log times, "today" for calendars that advance on their own). |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug`. Passwords and keys are removed from every log line. |
| `MIGRATE_ON_START` | `true` | Apply database migrations at start-up. Set `false` to run `node build-cli/ledger.js migrate` yourself. |
| `INVITE_EXPIRY_HOURS` | `72` | Lifetime of invitation and password-reset links. |
| `SESSION_DAYS`, `SESSION_IDLE_HOURS` | `14`, `168` | Sign-in lifetime defaults (the Owner can change them in Configuration → User Management → Security). |
| `ADDRESS_HEADER`, `XFF_DEPTH`, `PROTOCOL_HEADER`, `HOST_HEADER` | none | Behind a reverse proxy, see below. |
| `LEDGER_IMAGE`, `LEDGER_TAG` | `ghcr.io/kollindrake/campaign-ledger`, `latest` | Which image the compose files run. |
| `LEDGER_BIND`, `LEDGER_PORT` | `0.0.0.0`, `3000` | Host address and port the app is published on. Use `127.0.0.1` when only a proxy on the same host should reach it. |
| `DATABASE_POOL_MAX`, `DATABASE_CONNECT_RETRIES`, `WRITER_LOCK_WAIT_SECONDS` | `10`, `30`, `90` | Tuning; rarely needed. |

---

## Reverse proxies and HTTPS

Any proxy works; none is required. Terminate HTTPS at the proxy and forward plain HTTP to the app on port 3000. Three rules:

1. **`ORIGIN` = the public `https://` address**, exactly. That's what makes form posts pass SvelteKit's CSRF check, cookies `Secure`, and links and redirects right. Use one address for everyone: with `ORIGIN=https://…`, opening the app by `http://192.168.x.x:3000` will refuse sign-in forms.
2. **Upload size**: let the proxy accept at least `MAX_UPLOAD_SIZE_MB` + 1 MB.
3. **Client addresses** (for sign-in limits and the audit log): set `ADDRESS_HEADER` only if the proxy *overwrites* that header, otherwise visitors could fake it.

**Nginx Proxy Manager.** Add a Proxy Host: domain `ledger.example.com`, scheme `http`, forward host = the Docker host's IP (or `campaign-ledger` if NPM's container is attached to the `campaign-ledger` network), port `3000`, turn on **Websockets Support** and **Block Common Exploits**; SSL tab: request a certificate, **Force SSL**. If big uploads fail with "413", add to **Advanced**: `client_max_body_size 51m;`. App settings: `ADDRESS_HEADER=X-Forwarded-For`, `XFF_DEPTH=1`.

**Cloudflare Tunnel.** Run `cloudflared` attached to the `campaign-ledger` network and point the public hostname at `http://campaign-ledger:3000`. Then `LEDGER_BIND=127.0.0.1` (nothing needs the host port), `ADDRESS_HEADER=CF-Connecting-IP`. Cloudflare's free plan accepts uploads up to 100 MB.

**nginx.**

```nginx
server {
    listen 443 ssl;
    server_name ledger.example.com;
    # ssl_certificate ... ;
    client_max_body_size 51m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

With `ADDRESS_HEADER=X-Forwarded-For`, `XFF_DEPTH=1`, `LEDGER_BIND=127.0.0.1`.

**Traefik.** Attach Traefik to the `campaign-ledger` network and add to the app service in `compose.app.yml`:

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.ledger.rule=Host(`ledger.example.com`)
      - traefik.http.routers.ledger.entrypoints=websecure
      - traefik.http.routers.ledger.tls.certresolver=letsencrypt
      - traefik.http.services.ledger.loadbalancer.server.port=3000
```

Traefik has no upload limit by default. `ADDRESS_HEADER=X-Forwarded-For`, `XFF_DEPTH=1`.

**Direct on your network.** No proxy: `ORIGIN=http://192.168.1.20:3000` (your host's address). Fine at home; don't expose plain HTTP to the internet.

---

## Start-up and health checks

On every start the app:

1. checks the settings (stops with a list of problems if any);
2. connects to PostgreSQL, retrying with growing waits (0.5 s up to 10 s, about 4 minutes in all) while the database starts;
3. takes the **writer lock** (a PostgreSQL advisory lock), waiting up to 90 s for an old container that is still shutting down;
4. applies pending **migrations** (under Kysely's migration lock);
5. verifies every table exists;
6. upgrades stored records to this version's data format, or starts an empty campaign in a new database;
7. checks `ENCRYPTION_KEY` against the database;
8. logs whether Campaign Owner setup is needed (and the setup code);
9. starts the web server;
10. reports **ready**.

Endpoints (no sign-in needed; they reveal nothing about your data, versions or addresses):

- `GET /api/health`: `200 {"status":"ok"}` whenever the process runs (liveness).
- `GET /api/ready`: `200 {"status":"ready"}` when start-up finished and PostgreSQL answers; `503` otherwise (readiness). The Docker health check uses this one, so Portainer shows **unhealthy** if the database is unreachable. (`/healthz` is the old name and still works.)

If the database goes away: pages already loaded keep reading; a change waits and retries for about 30 seconds, then the app stops and Docker restarts it, and it waits for the database again (step 2). It **never** falls back to file storage, and nothing is reported saved until PostgreSQL has committed it.

`docker stop` (and Portainer's stop/update) sends SIGTERM: the app stops accepting connections, finishes requests in flight (up to 25 s), commits queued saves and disconnects.

---

## Updating

The database stack is not touched by app updates.

1. **Back up** (always before a release that lists a migration, see below): `sh deploy/backup.sh`.
2. Portainer → Stacks → `campaign-ledger` → **Editor** → set `LEDGER_TAG` to the new version (or keep `latest`) → **Update the stack** with **Re-pull image** on.
   Command line: `docker compose -f compose.app.yml pull && docker compose -f compose.app.yml up -d`.
3. The new container applies pending migrations on start. Watch its logs for `[startup] ready`.
4. Check it shows **healthy** and sign in.

### Rolling back

Rolling back means running the older image again. Whether you also need the database backup depends on the update:

- **No migration in between** (same schema list and data version): set `LEDGER_TAG` back to the old version and update the stack. Done.
- **A migration in between**: older versions refuse to start on a newer database (they don't know the new tables or record format, and the app never downgrades a database automatically). Restore the backup you took *before* updating (`deploy/restore.sh`), then run the old tag. Changes made after the update are lost, which is why step 1 matters.

The release notes and `CHANGELOG.md` name every migration. Current list:

| Migration | Data version | Arrived with | Older apps after it? |
| --- | --- | --- | --- |
| `0001_ledger_tables` … `0006_maps` | up to 13 | releases up to 0.1.x | — |
| `0007_account_security` | 14 | account security phase II | no: restore a backup to go back |
| `0008_campaign_owner` | 15 | Campaign Owner role | no: restore a backup to go back |

The PostgreSQL major version (17) changes only when you change the image in `compose.db.yml`, which needs a dump and restore (see below); minor versions (17.x) can be updated in place.

---

## Backups and restoring

`deploy/backup.sh` and `deploy/restore.sh` run on the Docker host (copy them from the repository). They need no passwords: they read the account from the database container.

```sh
sh deploy/backup.sh                       # -> ./backups/campaign-ledger-YYYYMMDD-HHMMSS/
sh deploy/backup.sh --with-key            # also saves ENCRYPTION_KEY into the backup (keep it private)
BACKUP_DIR=/srv/backups KEEP_DAYS=30 sh deploy/backup.sh
```

Each backup holds `database.dump` (`pg_dump` custom format, checked after writing), `uploads.tar.gz`, `manifest.txt` (date, versions, checksums) and optionally `encryption.key`. The app keeps running: `pg_dump` reads one consistent snapshot, and uploads are copied right after. Uploaded files are named by their content and never changed in place, so everything the snapshot refers to is in the copy.

Nightly at 03:00 (on the host: `crontab -e`):

```
0 3 * * * cd /home/YOU/campaign-ledger && BACKUP_DIR=/home/YOU/backups sh deploy/backup.sh >> /home/YOU/backups/backup.log 2>&1
```

Copy the backups off the machine too (another disk, a NAS, cloud storage).

**Restore** (replaces the database and uploads; stops and restarts the app):

```sh
sh deploy/restore.sh ./backups/campaign-ledger-20261204-030000
```

It checks the checksums, asks you to type `RESTORE`, restores the database in one transaction and puts the uploads back.

### Encryption key and configuration

Keep a copy of your stack settings (Portainer → Stacks → Editor, or your `.env`) and especially `ENCRYPTION_KEY` in a password manager. A database backup without the key restores everything except authenticator-app sign-in (people then use a recovery code and set it up again; the Owner needs the Owner's recovery codes).

### Moving to another server (complete recovery)

Nothing has to be rebuilt from source:

1. On the new host: install Docker/Portainer, sign in to GHCR if the image is private.
2. Create the `campaign-ledger` network and deploy the database stack (same `POSTGRES_PASSWORD`).
3. Copy the backup folder and `deploy/restore.sh` over, then `RESTORE_CONFIRM=yes sh deploy/restore.sh ./campaign-ledger-…`.
4. Deploy the app stack with the **same `ENCRYPTION_KEY`** and your `ORIGIN`, `INITIAL_SETUP_ENABLED=false`.
5. Point your DNS or proxy at the new host.

### Backups with your own PostgreSQL server

```sh
pg_dump  -h db.example.lan -U ledger -d campaign_ledger -Fc -f ledger.dump
pg_restore -h db.example.lan -U ledger -d campaign_ledger --clean --if-exists --no-owner --single-transaction ledger.dump
```

Stop the app container before `pg_restore`. Back up the uploads volume as in `deploy/backup.sh`.

---

## Security

- The app runs as the unprivileged `node` user, with a read-only filesystem except `/app/uploads`, all Linux capabilities dropped and `no-new-privileges`. No privileged mode, no Docker socket.
- PostgreSQL publishes no port; only containers on the `campaign-ledger` network reach it. The app's database account owns its database but isn't a superuser.
- No secrets in the image or the repository. Secrets come from Portainer's environment variables (or `.env`, which git and the Docker build ignore). Log lines are scrubbed of database passwords and keys.
- No default accounts or passwords. The Campaign Owner is created once, through the app, with a one-time setup code from the server log, and must use two-factor sign-in. Demo data only when `DEMO_MODE` is on, only into an empty database, and demo people have no passwords. There is no simulated or "view as" sign-in.
- Start-up never drops or recreates tables; migrations only add. Restores happen only through `deploy/restore.sh`, which asks first.
- All database access uses parameterized queries (Kysely); every write is a transaction.

---

## Troubleshooting

| You see | Do this |
| --- | --- |
| `[config] ORIGIN is not set` / `ENCRYPTION_KEY is not set` / `No database configured` | Add the variable to the stack and update it. |
| `ENCRYPTION_KEY does not match the key this database was set up with` | Use the original key from your password manager or backup. |
| `[db] not ready (...); retry 3/29` | The database is starting or unreachable: check the database stack is healthy and both are on the `campaign-ledger` network. |
| `password authentication failed for user "ledger"` | `POSTGRES_PASSWORD` differs between the stacks. The database keeps the password from its *first* start; change it with `docker exec -it campaign-ledger-db psql -U postgres -c "alter role ledger password 'NEW'"`. |
| `Another Campaign Ledger web process already owns this database` | Two app containers point at one database. Stop the extra one. |
| `network campaign-ledger declared as external, but could not be found` | Create the network (step 1). |
| Forms answer "Cross-site POST form submissions are forbidden" | `ORIGIN` doesn't match the address in the browser. |
| Can't find the setup code | Portainer → Containers → `campaign-ledger` → Logs, search for `setup code`; or `docker logs campaign-ledger 2>&1 | grep -A1 "setup code"`. Restart to get a new one. |
| Uploads fail with 413 | Raise the proxy's body limit (see Reverse proxies). |

---

## How storage works

Every kind of record has its own table (users, campaigns and memberships, worlds, entries/pages, directories, GM notes, bookmarks, relations, relationship types, properties and kits, page templates, calendar reminders, timelines, revisions, themes, maps, map folders, markers and categories, webhooks and deliveries, invitations, sign-in sessions, two-factor (`user_mfa`, with encrypted secrets and hashed recovery codes), sign-in throttles, security settings and the audit log), with foreign keys, campaign/world isolation enforced by composite foreign keys, check constraints and indexes. Rich text and other nested content stay in a JSONB column per row, next to the indexed columns. The app keeps a working copy in memory for fast permission checks and saves each change as one transaction before answering. Schema changes are versioned migrations in `src/lib/server/db/migrations.ts`; record-format changes are data versions in `src/lib/server/migrations.ts`. Details: [docs/production/architecture.md](docs/production/architecture.md).

**Why Kysely and not Drizzle.** The brief asked to evaluate Drizzle. The app already uses [Kysely](https://kysely.dev) (type-safe, parameterized SQL builder with its own versioned migrator and migration lock) on the pure-JavaScript `pg` driver, with 8 migrations and a test suite that runs the same migrations on PGlite (PostgreSQL in WebAssembly) and on PostgreSQL 17 in CI. Drizzle would bring the same capabilities plus `drizzle-kit` for generating migrations, but switching means rewriting the schema definitions, migration history and data layer for no gain in safety or speed, and `drizzle-kit`'s toolchain would need checking against this project's no-native-binaries rule (`.npmrc`). So Kysely stays, and there is no `drizzle.config.ts`.

---

## Known limitations

- **One app container per database.** The app keeps a working copy of the ledger in memory, so it can't run as several replicas; a second container waits and then refuses to start. Fine for a campaign group; it's what keeps permission checks fast.
- **Memory grows with the ledger.** Everything is loaded at start-up; a very large world (tens of thousands of pages) needs a few hundred MB of RAM.
- **Upload limits** per kind are fixed in code (map images 24 MB). `MAX_UPLOAD_SIZE_MB` caps requests and can lower, not raise, them.
- **Database passwords** set at the database stack's first start stay until changed in PostgreSQL (that is how the official image works).
- **arm64 images** are built in CI but were only smoke-tested on amd64.
- **Local development** (`npm run dev` without a database) still uses `data/ledger.json`; production never does.
