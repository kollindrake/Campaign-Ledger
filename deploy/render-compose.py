#!/usr/bin/env python3
"""Writes the four Compose files from one definition, so the database
start-up script and the app settings stay identical in all of them.

    python3 deploy/render-compose.py

Edit this file, not the compose*.yml files. src/lib/server/compose.test.ts
checks that the committed files match its output.
"""
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

# Runs as root in the postgres image before PostgreSQL starts.
WRAPPER = r'''set -eu
# Campaign Ledger database start-up:
# 1. the app's password: POSTGRES_PASSWORD if set, otherwise one generated
#    once into the shared app-data volume (single stack);
# 2. start PostgreSQL;
# 3. create or update the app's account (can log in, not a superuser) and
#    make it the owner of the database, on every start, so the password in
#    use always matches;
# 4. only then report healthy.
ready=/tmp/ledger-db-ready
rm -f "$ready"
cfg=/ledger-config
if [ -n "${LEDGER_DB_PASSWORD:-}" ]; then
  app_pw="$LEDGER_DB_PASSWORD"
elif [ -d "$cfg" ]; then
  if [ ! -s "$cfg/db-password" ]; then
    (umask 077; head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40 > "$cfg/db-password")
    echo "[ledger-db] generated the database password (kept in the app-data volume)"
  fi
  chown 1000:1000 "$cfg" "$cfg/db-password"
  chmod 700 "$cfg"
  chmod 400 "$cfg/db-password"
  app_pw="$(cat "$cfg/db-password")"
else
  echo "[ledger-db] POSTGRES_PASSWORD is not set"
  exit 1
fi
# The "postgres" superuser is for maintenance from inside this container
# (docker exec ... psql -U postgres). Its network password is random unless
# POSTGRES_ADMIN_PASSWORD is set.
export POSTGRES_USER=postgres
export POSTGRES_PASSWORD="${POSTGRES_ADMIN_PASSWORD:-$(head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40)}"
docker-entrypoint.sh postgres &
pid=$!
trap 'kill -TERM $pid 2>/dev/null' TERM INT
until pg_isready -q -h 127.0.0.1 -p 5432; do
  kill -0 $pid 2>/dev/null || exit 1
  sleep 1
done
psql -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d postgres \
  --set=role="$LEDGER_DB_USER" --set=pw="$app_pw" --set=db="$POSTGRES_DB" <<'SQL'
select format('create role %I login', :'role') where not exists (select from pg_roles where rolname = :'role') \gexec
select format('alter role %I with login nosuperuser nocreatedb nocreaterole password %L', :'role', :'pw') \gexec
select format('create database %I owner %I', :'db', :'role') where not exists (select from pg_database where datname = :'db') \gexec
select format('alter database %I owner to %I', :'db', :'role') \gexec
SQL
psql -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U postgres -d "$POSTGRES_DB" --set=role="$LEDGER_DB_USER" <<'SQL'
select format('alter schema public owner to %I', :'role') \gexec
SQL
touch "$ready"
echo "[ledger-db] ready"
while kill -0 $pid 2>/dev/null; do wait $pid || true; done
'''


def esc(s):
    return s.replace('$', '$$')


def block(text, indent):
    return '\n'.join((' ' * indent + l) if l else '' for l in text.rstrip('\n').split('\n'))


def db_service(name, shared_cfg, required_pw):
    pw = '${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}' if required_pw else '${POSTGRES_PASSWORD:-}'
    vols = '      - db-data:/var/lib/postgresql/data\n' + ('      - app-data:/ledger-config\n' if shared_cfg else '')
    return f'''  {name}:
    image: postgres:17.12-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${{POSTGRES_DB:-campaign_ledger}}
      LEDGER_DB_USER: ${{POSTGRES_USER:-ledger}}
      LEDGER_DB_PASSWORD: {pw}
      POSTGRES_ADMIN_PASSWORD: ${{POSTGRES_ADMIN_PASSWORD:-}}
      TZ: ${{TZ:-UTC}}
    entrypoint:
      - sh
      - -c
      - |
{block(esc(WRAPPER), 8)}
    volumes:
{vols}    shm_size: 128mb
    security_opt:
      - no-new-privileges:true
    healthcheck:
      test: ['CMD-SHELL', 'test -f /tmp/ledger-db-ready && pg_isready -q -h 127.0.0.1 -U "$${{LEDGER_DB_USER}}" -d "$${{POSTGRES_DB}}"']
      interval: 5s
      timeout: 5s
      retries: 30
      start_period: 60s
    stop_grace_period: 60s
'''


def app_service(db_host, tag_default, single_stack, proxy_env):
    dep = f'''    depends_on:
      {db_host}:
        condition: service_healthy
''' if single_stack else ''
    pw = ('      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-}\n'
          '      POSTGRES_PASSWORD_FILE: /app/data/db-password\n') if single_stack else \
        '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-}\n'
    extra = ('      PROTOCOL_HEADER: ${PROTOCOL_HEADER:-}\n'
             '      HOST_HEADER: ${HOST_HEADER:-}\n') if proxy_env else ''
    return f'''  campaign-ledger:
    image: ${{LEDGER_IMAGE:-ghcr.io/kollindrake/campaign-ledger}}:${{LEDGER_TAG:-{tag_default}}}
    restart: unless-stopped
{dep}    environment:
      ORIGIN: ${{ORIGIN:-}}
      INITIAL_SETUP_ENABLED: ${{INITIAL_SETUP_ENABLED:-true}}
      LEDGER_CAMPAIGN_NAME: ${{LEDGER_CAMPAIGN_NAME:-}}
      ENCRYPTION_KEY: ${{ENCRYPTION_KEY:-}}
      DATABASE_URL: ${{DATABASE_URL:-}}
      POSTGRES_HOST: ${{POSTGRES_HOST:-{db_host}}}
      POSTGRES_PORT: ${{POSTGRES_PORT:-5432}}
      POSTGRES_DB: ${{POSTGRES_DB:-campaign_ledger}}
      POSTGRES_USER: ${{POSTGRES_USER:-ledger}}
{pw}      POSTGRES_SSLMODE: ${{POSTGRES_SSLMODE:-}}
      DEMO_MODE: ${{DEMO_MODE:-false}}
      MAX_UPLOAD_SIZE_MB: ${{MAX_UPLOAD_SIZE_MB:-50}}
      TZ: ${{TZ:-UTC}}
      LOG_LEVEL: ${{LOG_LEVEL:-info}}
      ADDRESS_HEADER: ${{ADDRESS_HEADER:-}}
      XFF_DEPTH: ${{XFF_DEPTH:-}}
{extra}    ports:
      - '${{LEDGER_PORT:-3000}}:3000'
    volumes:
      - uploads:/app/uploads
      - app-data:/app/data
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    stop_grace_period: 40s
'''


HEADER_TEST = '''# Campaign Ledger: TEST deployment. Paste into Portainer (Stacks > Add stack >
# Web editor) and deploy. No variables are needed.
#
# Then open http://SERVER-IP:3000, choose "Create Campaign Owner Account" and
# enter the setup code from the campaign-ledger container's log.
#
# Starts empty (no demo content). Generated and kept in volumes: the database
# password and the two-factor encryption key ("app-data"), uploads
# ("uploads"), the database ("db-data"). Plain HTTP, for a trusted local
# network only; for internet access use compose.yml behind HTTPS.
# Optional variables: LEDGER_PORT (3000), LEDGER_TAG (dev), LEDGER_CAMPAIGN_NAME.
'''

HEADER_STD = '''# Campaign Ledger: standard deployment (recommended). One stack, two
# containers (the app and its PostgreSQL database), each updatable on its own.
# Portainer: Stacks > Add stack > Web editor, paste this file, Deploy.
# Step-by-step guide: DEPLOYMENT.md.
#
# Nothing is required. Secrets are generated on the first start and kept in
# the "app-data" volume (backups include it). Optional variables:
#   ORIGIN                 the public address once behind HTTPS, e.g. https://ledger.example.com
#   LEDGER_PORT            host port (3000)
#   LEDGER_TAG             image tag (latest; pin a version such as v0.2.0)
#   INITIAL_SETUP_ENABLED  true until the Campaign Owner exists (setup then closes by itself)
#   LEDGER_CAMPAIGN_NAME   name of the new, empty campaign
#   POSTGRES_PASSWORD, ENCRYPTION_KEY   your own values instead of generated ones
#
# Several installs can share one host: give each stack its own name and LEDGER_PORT.
#
# Optional, for a reverse proxy container on this host (Nginx Proxy Manager,
# Traefik, cloudflared): let it reach "campaign-ledger:3000" by adding, under
# the campaign-ledger service,
#     networks: [default, proxy]
# and at the end of the file (with the proxy network's real name)
#     networks:
#       proxy:
#         external: true
#         name: nginx-proxy-manager_default
'''

VOLS3 = '''
volumes:
  uploads:
  app-data:
  db-data:
'''

FILES = {
    'compose.test.yml': HEADER_TEST + '\nservices:\n' + app_service('db', 'dev', True, False) + '\n' + db_service('db', True, False) + VOLS3,
    'compose.yml': HEADER_STD + '\nservices:\n' + app_service('db', 'latest', True, True) + '\n' + db_service('db', True, False) + VOLS3,
    'compose.db.yml': '''# Campaign Ledger: PostgreSQL stack (ADVANCED: split deployment).
# Most installs should use compose.yml. Use this pair (with compose.app.yml)
# to manage the database separately from the app.
#
# Deploy this stack FIRST: it creates the network "campaign-ledger" that the
# app stack joins. Required: POSTGRES_PASSWORD (the same value in the app
# stack). No port is published to the host.

name: campaign-ledger-db

services:
''' + db_service('campaign-ledger-db', False, True) + '''    networks:
      - campaign-ledger

volumes:
  db-data:

networks:
  campaign-ledger:
    name: campaign-ledger
''',
    'compose.app.yml': '''# Campaign Ledger: application stack (ADVANCED: split deployment).
# Deploy the database stack (compose.db.yml) first; this one joins its
# "campaign-ledger" network. For your own PostgreSQL server instead, set
# DATABASE_URL or POSTGRES_HOST and remove the networks lines.
#
# Required: POSTGRES_PASSWORD (or DATABASE_URL). The encryption key is
# generated into the "app-data" volume unless ENCRYPTION_KEY is set.

name: campaign-ledger

services:
''' + app_service('campaign-ledger-db', 'latest', False, True) + '''    networks:
      - campaign-ledger

volumes:
  uploads:
  app-data:

networks:
  campaign-ledger:
    external: true
    name: campaign-ledger
''',
}

if __name__ == '__main__':
    check = '--check' in sys.argv
    bad = []
    for name, text in FILES.items():
        path = os.path.join(ROOT, name)
        if check:
            with open(path) as f:
                if f.read() != text:
                    bad.append(name)
        else:
            with open(path, 'w') as f:
                f.write(text)
    if bad:
        print('out of date (run python3 deploy/render-compose.py): ' + ', '.join(bad))
        sys.exit(1)
    print('compose files ' + ('match' if check else 'written'))
