# Deploying Campaign Ledger with Docker and Portainer

Campaign Ledger runs as **one stack with two containers**: the app and its own PostgreSQL database. Each can be updated on its own. Paste one file into Portainer, deploy, open the page, create your account. Nothing has to be filled in first: the database password and the encryption key are generated on the first start and kept in a volume.

| File | Use it for |
| --- | --- |
| [`compose.test.yml`](compose.test.yml) | **A first test** on your local network: `http://SERVER-IP:3000`, image tag `dev`. No settings needed. |
| [`compose.yml`](compose.yml) | **The standard install** (recommended): the same, with the stable `latest` image and room for HTTPS settings. |
| [`compose.app.yml`](compose.app.yml) + [`compose.db.yml`](compose.db.yml) | Advanced: app and database as separate stacks, or the app with your own PostgreSQL server. |
| [`.env.example`](.env.example) | Every optional setting, explained. |

What lives where (each stack gets its own copies, so several installs can share one host):

| Volume | Holds |
| --- | --- |
| `db-data` | The database: campaigns, pages, maps, accounts, sessions, two-factor (encrypted), settings, audit log. |
| `uploads` | Uploaded images: banners, site icon, avatars, map and marker images. The records that use them are in the database. |
| `app-data` | Generated settings: the encryption key for two-factor secrets and the database password. |

The app container itself keeps nothing: it is read-only apart from those volumes, so replacing it loses nothing.

Contents: [Quick start in Portainer](#quick-start-in-portainer) · [Image access](#getting-the-image) · [Command line](#without-portainer) · [Settings](#settings) · [Updating](#updating) · [Backups](#backups-and-restoring) · [Import a ledger.json](#importing-an-existing-ledgerjson) · [HTTPS and reverse proxies](#https-and-reverse-proxies) · [Advanced: split stacks or your own PostgreSQL](#advanced-separate-database-stack-or-your-own-postgresql) · [Start-up and health](#start-up-and-health-checks) · [Security](#security) · [Troubleshooting](#troubleshooting) · [How storage works](#how-storage-works) · [Known limitations](#known-limitations)

---

## Quick start in Portainer

You need a Docker host with Portainer, and access to the image (see [Getting the image](#getting-the-image) if Portainer says "pull access denied" or "unauthorized").

1. In Portainer, open your environment (usually **local**) → **Stacks** → **+ Add stack**.
2. **Name**: `campaign-ledger` (lower case; each install on the same host needs its own name).
3. **Build method**: **Web editor**. Paste the whole contents of [`compose.test.yml`](compose.test.yml) (for a first test) or [`compose.yml`](compose.yml).
4. **Environment variables**: nothing is required. Optional: `LEDGER_PORT` if port 3000 is taken on your host, `LEDGER_CAMPAIGN_NAME` for the campaign's name.
5. Click **Deploy the stack**. Portainer downloads the images and starts two containers, `campaign-ledger-db-1` and then `campaign-ledger-campaign-ledger-1`. Within about a minute both show **healthy** under **Containers**.
6. Click **Containers** → `campaign-ledger-campaign-ledger-1` → **Logs**. Find the box that says:

   ```
   [setup] No Campaign Owner yet. Open /setup in the browser and enter
   [setup] this one-time setup code:  7KQ2-M9XA-P4TD-WB3E-HN6C
   ```

   Copy the code. (It changes every time the container restarts; take the newest one.)
7. In a browser, open `http://SERVER-IP:3000`, where SERVER-IP is your Docker host's address (Portainer shows it as the published port's link under the container, `3000:3000`).
8. On the sign-in page click **Create Campaign Owner Account**. Paste the setup code, choose a username, email and password (at least 8 characters), and click **Create Campaign Owner account**.
9. Set up two-factor sign-in (required for the Owner): scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden, …), type the 6-digit code, then **save the recovery codes** somewhere safe and click **I've saved them, continue**.
10. You're in your new, empty campaign. Invite people from **Campaign Settings → User Management** (Game Masters, Assistant Game Masters, Players): each gets a link to set their own password.

Setup closes by itself once the Owner exists. Your accounts, campaign and uploads survive restarts, updates and container recreation.

> The test stack is plain HTTP for a trusted home network. Before putting the ledger on the internet, put it behind HTTPS (see [HTTPS and reverse proxies](#https-and-reverse-proxies)).

---

## Getting the image

The image is `ghcr.io/kollindrake/campaign-ledger`, for **amd64** (most PCs and servers) and **arm64** (Raspberry Pi 4/5, ARM servers):

| Tag | Meaning |
| --- | --- |
| `latest` | the newest stable release (published when a `vX.Y.Z` release tag is pushed) |
| `vX.Y.Z`, `X.Y.Z`, `X.Y` | one release; pin one to update only when you choose |
| `dev` | the newest `develop` build: for testing (what `compose.test.yml` uses) |
| `sha-1a2b3c4` | one exact commit |

GitHub packages of a private repository are private. Either:

**Make the package public** (simplest; the image holds no secrets): GitHub → your profile picture → **Your profile** → **Packages** → `campaign-ledger` → **Package settings** → **Danger Zone → Change visibility** → **Public**.

**Or let Portainer sign in:**

1. GitHub → **Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic)**. Note: "Portainer", expiry of your choice, tick only **`read:packages`**. Generate, copy the token.
2. Portainer → **Registries** (under Settings or Administration) → **+ Add registry** → **Custom registry**. Name `GHCR`, Registry URL `ghcr.io`, turn on **Authentication**, Username = your GitHub username, Password = the token → **Add registry**.
3. Deploy the stack as above; Portainer uses the login for `ghcr.io` automatically.

(Command line: `echo YOUR_TOKEN | docker login ghcr.io -u YOUR_GITHUB_NAME --password-stdin`.)

**Build it yourself** (development): from a checkout of the repository, `docker build -t campaign-ledger:local . && docker build -t campaign-ledger:db-local deploy/db`, then set `LEDGER_IMAGE=campaign-ledger` and `LEDGER_TAG=local` on the stack.

---

## Without Portainer

```sh
mkdir -p ~/campaign-ledger && cd ~/campaign-ledger
curl -fsSLO https://raw.githubusercontent.com/kollindrake/Campaign-Ledger/main/compose.yml   # or copy the file over
docker compose -p campaign-ledger up -d
docker compose -p campaign-ledger logs campaign-ledger | grep "setup code"
```

Settings go in a `.env` file next to `compose.yml` (copy [`.env.example`](.env.example)).

---

## Settings

All optional. Set them in Portainer under the stack's **Environment variables** (or in `.env`). The app checks its settings when it starts and stops with a clear message if one is malformed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORIGIN` | the address of each request | The public address once behind HTTPS, e.g. `https://ledger.example.com` (no trailing slash). Leave empty for direct `http://SERVER-IP:3000` access. |
| `LEDGER_PORT` | `3000` | The port on your host. |
| `LEDGER_CAMPAIGN_NAME` | `My Campaign` | Name of the empty campaign a new install starts with. |
| `INITIAL_SETUP_ENABLED` | `true` | Shows **Create Campaign Owner Account** until the Owner exists (then setup closes by itself). `false` hides it entirely. Older names `GM_SETUP_ENABLED` and `ADMIN_SETUP_ENABLED` still work. |
| `POSTGRES_PASSWORD` | generated | The database password. Generated once into `app-data` unless you set your own. Changing it later is fine: the database container applies it on its next start. |
| `ENCRYPTION_KEY` | generated | Encrypts two-factor secrets. Generated once into `app-data` (`encryption.key`) unless set (`openssl rand -base64 32`). Never change it once in use; the app refuses to start with a different key than the database was set up with, so a mistake can't silently lock anyone out. Older name `LEDGER_SECRET_KEY`. |
| `LEDGER_TAG` | `latest` (`dev` in the test file) | Image tag. Pin a release like `v0.2.0` to update on purpose. |
| `LEDGER_IMAGE` | `ghcr.io/kollindrake/campaign-ledger` | Image name (for a self-built image). |
| `DEMO_MODE` | `false` | `true` fills an **empty** database with the demonstration campaign (for trying the app; demo people have no passwords). |
| `MAX_UPLOAD_SIZE_MB` | `50` | Largest upload request. Per-kind limits stay: map images 24 MB, banners 5 MB, avatars 2 MB. |
| `TZ` | `UTC` | Time zone, e.g. `America/Chicago`. |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug`. Passwords and keys are removed from every log line. |
| `ADDRESS_HEADER`, `XFF_DEPTH` | none | Behind a reverse proxy: where the visitor's address is (see below). |
| `INVITE_EXPIRY_HOURS`, `SESSION_DAYS`, `SESSION_IDLE_HOURS` | `72`, `14`, `168` | Invitation link lifetime, sign-in lifetime (the Owner can change these in the app). |
| `DATABASE_URL` or `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_SSLMODE` | the stack's own database | Only to use another PostgreSQL server. `DATABASE_URL` wins over the parts. |
| `MIGRATE_ON_START` | `true` | Apply database migrations at start-up. |

There is no `SESSION_SECRET`: sign-in sessions are random tokens stored hashed in the database, so nothing needs signing.

---

## Updating

The database container and all volumes stay as they are.

1. **Back up** ([below](#backups-and-restoring)); always before a release that lists a migration.
2. Portainer → **Stacks** → `campaign-ledger` → **Editor**. If you pinned `LEDGER_TAG`, change it to the new version.
3. Click **Update the stack**, turn on **Re-pull image and redeploy**, confirm **Update**.
4. The new app container applies any database migrations as it starts. Wait for **healthy**; the log ends with `[startup] ready`.

Command line: `docker compose -p campaign-ledger pull campaign-ledger && docker compose -p campaign-ledger up -d campaign-ledger`.

The database runs `ghcr.io/kollindrake/campaign-ledger:db-<tag>`: the official `postgres:17.12-alpine` image plus a start-up script (`deploy/db/`) that sets up the app's database account. It is published with the app under the same tags, prefixed `db-`, so one image setting or registry login covers both. Minor PostgreSQL versions (17.x) are swapped in place by an update; a new major version (18) will need a backup and restore into a fresh database volume, and its release notes will say so.

### Rolling back

- **No migration in between**: set `LEDGER_TAG` back to the old version and update the stack.
- **A migration in between**: older versions refuse to start on a newer database (the app never downgrades a database). Restore the backup you made before updating, then run the old tag. Changes made after the update are lost.
- **Back to a version without stable history positions** (any build before the release that lists "stable audit and history order"): that release added no migration, but older builds expect the audit log and page history numbered 0, 1, 2… with no gaps. Stop the app, renumber with the new image, then switch the tag. Nothing is lost and the order does not change:

  ```bash
  docker compose -p campaign-ledger stop campaign-ledger
  docker compose -p campaign-ledger run --rm --no-deps --entrypoint node campaign-ledger build-cli/ledger.js renumber-history
  # now set LEDGER_TAG to the old version and: docker compose -p campaign-ledger up -d campaign-ledger
  ```

  Rolling forward again needs nothing: the newer build reads either numbering.

`CHANGELOG.md` and the release notes name every migration. So far: `0001`…`0006` (up to data version 13), `0007_account_security` (data 14) and `0008_campaign_owner` (data 15); going back across either of the last two needs a backup.

---

## Backups and restoring

`deploy/backup.sh` and `deploy/restore.sh` run on the Docker host (copy them from the repository's `deploy` folder). They find the stack's containers and volumes by name, need no passwords, and work for stacks made in Portainer.

```sh
sh backup.sh                         # stack "campaign-ledger" -> ./backups/campaign-ledger-YYYYMMDD-HHMMSS/
sh backup.sh my-other-ledger         # another stack
BACKUP_DIR=/srv/backups KEEP_DAYS=30 sh backup.sh
```

A backup holds `database.dump` (pg_dump, checked after writing), `uploads.tar.gz`, `app-data.tar.gz` (the encryption key and database password) and `manifest.txt` (versions and checksums). The app keeps running: pg_dump reads one consistent snapshot, and the files are copied right after; uploaded files are named by their content and never changed in place, so every file the snapshot refers to is in the copy. **Keep backups private**: they contain the encryption key. If you set `ENCRYPTION_KEY` yourself, keep it in a password manager too (`sh backup.sh campaign-ledger --with-key` also saves it).

Nightly at 03:00 (on the host: `crontab -e`):

```
0 3 * * * cd /home/YOU/campaign-ledger && BACKUP_DIR=/home/YOU/backups sh backup.sh >> /home/YOU/backups/backup.log 2>&1
```

Copy backups off the machine too.

**Restore** (replaces the stack's database, uploads and generated settings; stops and restarts the app):

```sh
sh restore.sh ./backups/campaign-ledger-20261204-030000              # into stack "campaign-ledger"
sh restore.sh ./backups/campaign-ledger-20261204-030000 other-stack  # into another stack
```

It checks the checksums, asks you to type `RESTORE`, restores the database in one transaction, puts back the files and settings, and restarts the database so it uses the restored password.

**Moving to another server**: deploy the same stack on the new host (it starts empty), copy the backup folder and `restore.sh` over, run the restore, done. Nothing is built from source, and the restored encryption key keeps everyone's two-factor working.

---

## Importing an existing `ledger.json`

From a ledger that ran without Docker (`npm run dev` / `npm start`, data in `data/ledger.json`). The importer keeps every id and link, upgrades old data versions, checks every record before writing, writes everything in one transaction (all or nothing), reads it back to confirm it matches, and **never changes your file**. It replaces the empty starter campaign of a fresh stack, and refuses a database that already holds accounts or content, so it can't run twice.

Deploy the stack first (don't create the Owner if your file already has accounts), then on the Docker host, in the folder that holds `data/` (stack named `campaign-ledger`; change the name in each line otherwise):

```sh
docker stop campaign-ledger-campaign-ledger-1        # the importer needs the database to itself
IMPORT="docker run --rm --network campaign-ledger_default \
  -v campaign-ledger_app-data:/app/data:ro -e POSTGRES_HOST=db \
  -e POSTGRES_PASSWORD_FILE=/app/data/db-password -v $PWD/data:/import:ro \
  ghcr.io/kollindrake/campaign-ledger:latest node build-cli/ledger.js"
$IMPORT import-json /import/ledger.json --dry-run    # checks only; must end with "Dry run OK"
$IMPORT import-json /import/ledger.json              # must end with "Import OK"
```

If anyone already used an authenticator app in the old install, bring its key (`data/secret.key`) along, **before** starting the app again:

```sh
docker run --rm -v campaign-ledger_app-data:/v -v $PWD/data:/old:ro --entrypoint sh postgres:17.12-alpine \
  -c 'cp /old/secret.key /v/encryption.key && chown 1000:1000 /v/encryption.key && chmod 600 /v/encryption.key'
```

Then the uploads, and start the app:

```sh
docker run --rm -v campaign-ledger_uploads:/to -v $PWD/data/uploads:/from:ro --entrypoint sh postgres:17.12-alpine \
  -c 'cp -a /from/. /to/ && chown -R 1000:1000 /to'
docker start campaign-ledger-campaign-ledger-1
```

Other commands in the image: `node build-cli/ledger.js status` (schema, data version, row counts) and `export-json FILE` (database back to a JSON file).

---

## HTTPS and reverse proxies

Any proxy works; none is required. Terminate HTTPS at the proxy and forward plain HTTP to port 3000. Three rules:

1. **Set `ORIGIN` to the public `https://` address**, exactly. That makes form posts pass SvelteKit's CSRF check, cookies `Secure`, and redirects right. After that, use only that address (`http://SERVER-IP:3000` will refuse sign-in forms).
2. **Upload size**: let the proxy accept at least `MAX_UPLOAD_SIZE_MB` + 1 MB.
3. **Visitor addresses** (sign-in limits, audit log): set `ADDRESS_HEADER` only when the proxy *overwrites* that header.

**Nginx Proxy Manager.** Add a Proxy Host: your domain, scheme `http`, forward host = the Docker host's IP, port `3000` (or attach the app to NPM's network, see the comment at the top of `compose.yml`, and forward to `campaign-ledger:3000`). Turn on **Websockets Support** and **Block Common Exploits**; SSL tab: request a certificate, **Force SSL**. If big uploads fail with "413", add `client_max_body_size 51m;` under **Advanced**. App settings: `ORIGIN=https://your.domain`, `ADDRESS_HEADER=X-Forwarded-For`, `XFF_DEPTH=1`.

**Cloudflare Tunnel.** Run `cloudflared` on the host (or attached to the app's network) and point the public hostname at `http://SERVER-IP:3000` (or `http://campaign-ledger:3000`). App settings: `ORIGIN=https://your.domain`, `ADDRESS_HEADER=CF-Connecting-IP`. Cloudflare's free plan accepts uploads up to 100 MB.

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

**Traefik.** Attach the app to Traefik's network (comment at the top of `compose.yml`) and add labels to the `campaign-ledger` service: `traefik.enable=true`, ``traefik.http.routers.ledger.rule=Host(`ledger.example.com`)``, `traefik.http.routers.ledger.tls.certresolver=letsencrypt`, `traefik.http.services.ledger.loadbalancer.server.port=3000`. Traefik has no upload limit by default.

To keep the app off the plain port once a proxy is in front, change the `ports` line to `'127.0.0.1:${LEDGER_PORT:-3000}:3000'` (proxy on the host) or remove it (proxy on the same Docker network).

---

## Advanced: separate database stack, or your own PostgreSQL

**Two stacks** (manage the database separately):

1. Deploy [`compose.db.yml`](compose.db.yml) as a stack named `campaign-ledger-db`, with `POSTGRES_PASSWORD` set to a long random value. It creates the network `campaign-ledger`.
2. Deploy [`compose.app.yml`](compose.app.yml) as a stack named `campaign-ledger`, with the **same** `POSTGRES_PASSWORD`. It joins that network and reaches the database as `campaign-ledger-db`.

Backups: `DB_STACK=campaign-ledger-db sh backup.sh campaign-ledger` (and the same for `restore.sh`).

**Your own PostgreSQL server** (14 or newer; tested with 17). As an administrator there:

```sql
create role ledger login password 'a-long-random-password';
create database campaign_ledger owner ledger;
\c campaign_ledger
alter schema public owner to ledger;
revoke all on database campaign_ledger from public;
```

Deploy `compose.app.yml` with `DATABASE_URL=postgres://ledger:PASSWORD@db.example.lan:5432/campaign_ledger` (percent-encode special characters), or `POSTGRES_HOST`/`POSTGRES_PORT`/`POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD`, and remove its `networks` lines. TLS: `?sslmode=require` in the URL or `POSTGRES_SSLMODE=require` (`no-verify` for a self-signed certificate on a trusted network). Back up with `pg_dump -Fc` on that server, plus the stack's `uploads` and `app-data` volumes.

Only one app container may use a database at a time; a second one waits, then refuses to start.

---

## Start-up and health checks

The database container starts first: it sets up the app's database account (not a superuser) with the current password, then reports healthy. The app container then:

1. checks its settings (stops with a list of problems if any);
2. connects to PostgreSQL, retrying with growing waits (about 4 minutes in all; each try is logged);
3. takes the writer lock, waiting up to 90 s for an old container that is still stopping;
4. applies pending migrations;
5. verifies every table exists;
6. upgrades stored records to this version, or starts an empty campaign in a new database (never overwriting existing data);
7. checks the encryption key against the database (made once on the first start);
8. logs whether Campaign Owner setup is open, with the setup code;
9. starts the web server and reports ready.

- `GET /api/health`: `200 {"status":"ok"}` while the process runs.
- `GET /api/ready`: `200 {"status":"ready"}` when start-up finished and PostgreSQL answers, `503` otherwise. The container's health check uses it. (`/healthz` is the old name.)

Neither reveals versions, addresses or data. If the database goes away, a change waits and retries for about 30 seconds, then the app stops and Docker restarts it; it never falls back to file storage, and nothing is reported saved until PostgreSQL has committed it.

---

## Security

- App: unprivileged user, read-only filesystem except its two volumes, all capabilities dropped, `no-new-privileges`. No privileged containers, no Docker socket.
- PostgreSQL publishes no port; only the stack's own network reaches it. The app's database account owns its database but isn't a superuser; the `postgres` superuser has a random password and is meant for `docker exec … psql -U postgres` only.
- No secrets in the image or the repository, no default accounts or passwords. Generated secrets are random and stay in the `app-data` volume; they're never regenerated once in use (the app refuses to start instead).
- The Campaign Owner is created once, through the app, with a one-time setup code from the server log, and must use two-factor sign-in. Demo data only when `DEMO_MODE` is on, only into an empty database.
- Start-up never drops or recreates data; migrations only add. Restores happen only through `restore.sh`, which asks first.

---

## Troubleshooting

| You see | Do this |
| --- | --- |
| `pull access denied` / `unauthorized` when deploying | The image is private: see [Getting the image](#getting-the-image). |
| `Bind for 0.0.0.0:3000 failed: port is already allocated` | Set `LEDGER_PORT` to a free port (e.g. `3001`) and deploy again. |
| `[db] not ready (...); retry 3/29` | The database is still starting, or unhealthy: check `…-db-1`'s log. |
| `The encryption key is missing` / `ENCRYPTION_KEY does not match` | The `app-data` volume was lost or `ENCRYPTION_KEY` changed: restore `app-data` from a backup, or set the original key. |
| `Another Campaign Ledger web process already owns this database` | Two app containers point at one database; stop one. |
| Forms say "Cross-site POST form submissions are forbidden" | `ORIGIN` doesn't match the address in the browser: fix it, or clear it for direct `http://` access. |
| Can't find the setup code | Containers → `…-campaign-ledger-1` → Logs, search for `setup code`. Restarting the container prints a new one. |
| Uploads fail with 413 | Raise the proxy's body size limit. |

---

## How storage works

Every kind of record has its own table (users and memberships, campaigns, worlds, pages, directories, GM notes, bookmarks, relations, properties and kits, page templates, calendar reminders, timelines, revisions, themes, maps, markers, webhooks, invitations, sign-in sessions, two-factor with encrypted secrets and hashed recovery codes, sign-in throttles, security settings and the audit log), with foreign keys, campaign isolation enforced by composite foreign keys, check constraints and indexes. Rich text and other nested content stay in a JSONB column next to the indexed columns. The app keeps a working copy in memory for fast permission checks and saves each change as one transaction before answering. Schema changes are versioned migrations (`src/lib/server/db/migrations.ts`) applied by Kysely under a lock. More: [docs/production/architecture.md](docs/production/architecture.md).

**Kysely, not Drizzle**: Kysely (type-safe, parameterized queries, versioned migrations with a lock) on the pure-JavaScript `pg` driver was already in place and tested on PGlite and PostgreSQL 17. Drizzle would add nothing here and its tooling would need checking against the project's no-native-binaries rule, so there is no `drizzle.config.ts`.

The compose files are kept short on purpose: the defaults live in the images (the app's `Dockerfile` and `deploy/db/Dockerfile`), and the compose files only list the settings you are likely to change. Any other setting in the table above can still be added under `environment:`.

---

## Known limitations

- One app container per database (it keeps a working copy in memory); not for running several replicas.
- Memory grows with the ledger; a very large world needs a few hundred MB of RAM.
- Per-kind upload limits are fixed in code; `MAX_UPLOAD_SIZE_MB` can lower, not raise, them.
- Without `ORIGIN`, the app trusts the browser's `Host` header for building links (fine on a home network; set `ORIGIN` for anything public).
- Local development (`npm run dev` without a database) still uses `data/ledger.json`; production never does.
