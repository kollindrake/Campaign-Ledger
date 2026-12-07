#!/bin/sh
# Campaign Ledger database image: entry point (runs as root in postgres:17-alpine).
set -eu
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
# docker stop: fast shutdown (rolls back open transactions, then stops)
trap 'kill -INT $pid 2>/dev/null' TERM INT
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
