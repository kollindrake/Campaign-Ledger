# Deploying with Docker Compose

> **Accounts.** Every page needs a sign-in, and a new stack has no accounts. Create the Campaign Owner with `GM_SETUP_ENABLED=true` (below), then turn it off. Serve the app over HTTPS through a reverse proxy before exposing it to the internet, so the sign-in cookie is marked `Secure`. Details: [docs/authentication.md](../authentication.md).

## What runs

| Service | Role |
| --- | --- |
| `campaign-ledger-db` | PostgreSQL 17 (`postgres:17.12-alpine`). On a private network only; its port is not published. Data in the `db-data` volume. |
| `campaign-ledger-migrate` | One-shot job: applies schema and data migrations, then exits. The web service starts only after it succeeds. |
| `campaign-ledger` | The web app (`node scripts/start.js`), non-root user, health check on `/healthz`. Uploads in the `uploads` volume. |

One image serves both app roles. Exactly one web container per database: a second one refuses to start.

## First start

```sh
cp .env.example .env
# edit .env: set POSTGRES_PASSWORD to a long random value and ORIGIN to the URL you open
docker compose up -d --build
docker compose ps          # campaign-ledger should become "healthy"
```

With an empty database the web service starts a new, blank campaign (name it with `LEDGER_CAMPAIGN_NAME`) and no accounts.

### Create the Game Master

```sh
# in .env
GM_SETUP_ENABLED=true
docker compose up -d
```

Open `ORIGIN`, choose **Create Campaign Owner Account** on the sign-in page, fill in username, email and password, and set up an authenticator app (required for the Owner; keep the recovery codes somewhere safe). Then switch setup off again, which removes the link, the page and its form:

```sh
# in .env
GM_SETUP_ENABLED=false
docker compose up -d          # recreates the web container with the new setting
```

Setup also refuses on its own once the Campaign Owner exists (and the link is hidden then); turning it off just removes the page entirely. Invite Game Masters, Assistant Game Masters and players from **Configuration → User Management**. Stacks that still set `ADMIN_SETUP_ENABLED` keep working; rename it when convenient. Optional: `INVITE_EXPIRY_HOURS` (default 72) and `SESSION_DAYS` (default 14).

**Two-factor key.** Authenticator secrets are encrypted with a server key: `LEDGER_SECRET_KEY` in `.env` (make one with `openssl rand -base64 32`), or, if unset, a key file created in the `keys` volume (`/data/keys/secret.key`). Back it up with the database and never change it: without it, authenticator codes stop working (recovery codes still do, and two-factor can be reset from User Management for every account but the Owner's). After upgrading to data version 15, the Game Master who ran setup becomes the **Campaign Owner** and is asked to set up an authenticator app at its next visit if it hasn't; two-factor for the other roles is optional unless you require it, under **Configuration → User Management → Security**. Behind a reverse proxy, set `ADDRESS_HEADER` (and `XFF_DEPTH`) so sign-in limits and the audit log see the real client address; see docs/authentication.md.

Upgrading a stack from before accounts: the `migrate` job adds the account tables (schemas `0004_accounts` through `0008_campaign_owner`) and the web app upgrades the data to version 11. A stack already on accounts keeps every account, password and invitation; Administrators become Game Masters. Existing users become pending accounts without passwords, so do the steps above once: setup takes over the existing game master profile as the Campaign Owner. To import existing data instead, import it (below) before the first start. To try the demo campaign, set `LEDGER_DEMO=true` in `.env` before the first start. One stack is one campaign: for a second campaign, run a second stack with its own project name, database volume and port (see docs/single-campaign.md).

## Moving your existing ledger.json into PostgreSQL

Your file is read, never changed, and a backup copy is written first.

```sh
docker compose up -d campaign-ledger-db campaign-ledger-migrate   # database + tables, no web app yet
mkdir -p import && cp /path/to/data/ledger.json import/
chmod a+rwx import            # the container runs as uid 1000 and writes the backup copy here
docker compose run --rm --no-deps -v "$PWD/import:/import" -e LEDGER_BACKUP_DIR=/import \
  campaign-ledger node build-cli/ledger.js import-json /import/ledger.json --dry-run
# read the report; if it says "Dry run OK", run it again without --dry-run
docker compose run --rm --no-deps -v "$PWD/import:/import" -e LEDGER_BACKUP_DIR=/import \
  campaign-ledger node build-cli/ledger.js import-json /import/ledger.json
docker compose up -d
```

The report lists row counts per table, any problems found (missing or cross-campaign references, duplicates), and after a real import confirms every object read back identically. The import refuses a database that already has a ledger.

Keep using the JSON file store (`npm run dev` / `npm start` without `DATABASE_URL`) until you are happy with the Postgres instance; the two never touch each other.

## Everyday commands

```sh
docker compose logs -f campaign-ledger
docker compose run --rm --no-deps campaign-ledger node build-cli/ledger.js status     # schema, data version, row counts
docker compose run --rm --no-deps campaign-ledger node build-cli/ledger.js export-json /backups/ledger-export.json
docker compose restart campaign-ledger
```

`./backups` on the host is mounted at `/backups` in the web container. Proper scheduled backups with tested restore arrive in increment 4; until then, also take `docker compose exec campaign-ledger-db pg_dump -U ledger -Fc ledger > ledger.dump` before upgrades.

## Upgrading

```sh
git pull                       # or pull a new image tag
docker compose build
docker compose stop campaign-ledger           # only needed when the release has migrations
docker compose up -d
docker compose logs campaign-ledger-migrate   # "Applied …" or "Schema is up to date"
```

If a release has migrations and the web container is still running, the migrate job stops with "A Campaign Ledger web process is running against this database" and the old version keeps serving. Stop the web service and run `docker compose up -d` again.

## Behind a reverse proxy (HTTPS)

Keep `LEDGER_BIND=127.0.0.1` and point Caddy, Traefik, nginx or Nginx Proxy Manager at `127.0.0.1:${LEDGER_PORT}`. Set `ORIGIN` to the public `https://` URL exactly; SvelteKit rejects form posts from any other origin. If the proxy sets `X-Forwarded-*` headers, uncomment the matching lines in `.env` (`ADDRESS_HEADER`, `XFF_DEPTH`, `PROTOCOL_HEADER`, `HOST_HEADER`); only do so when the proxy overwrites those headers, otherwise clients could spoof them.

## Portainer

1. **Stacks → Add stack → Repository**, repository URL of this project, the branch you deploy, compose path `compose.yaml`. (Or **Web editor** and paste `compose.yaml`.)
2. Under **Environment variables** add `POSTGRES_PASSWORD`, `ORIGIN`, and optionally `LEDGER_PORT`, `LEDGER_BIND`, `LEDGER_DEMO_SEED`. Portainer passes them to Compose the same way `.env` does; don't commit them to the repository.
3. **Deploy the stack.** Portainer builds the image from the Dockerfile. Watch `campaign-ledger-migrate` exit with code 0 and `campaign-ledger` turn healthy.
4. For the import, open a console on a one-off container or run the commands above from a shell on the Docker host in the stack's directory.

## Secrets

- Real values live only in `.env` (git-ignored, and excluded from the image by `.dockerignore`) or Portainer's environment variables. `.env.example` holds placeholders.
- The app never logs `DATABASE_URL`; database errors have passwords redacted.
- PostgreSQL is reachable only on the `internal` network, which has no route out.

## Local development

Nothing changes: `npm run dev` uses `data/ledger.json`. To develop against PostgreSQL, start one (`docker run -d -e POSTGRES_PASSWORD=dev -p 127.0.0.1:5432:5432 postgres:17.12-alpine`), then:

```sh
export DATABASE_URL=postgres://postgres:dev@localhost:5432/postgres
npm run build && npm run ledger -- migrate
LEDGER_DEMO=true npm run dev
```
