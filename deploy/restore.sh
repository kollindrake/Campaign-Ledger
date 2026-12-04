#!/bin/sh
# Campaign Ledger restore: puts a backup made by deploy/backup.sh back.
#
#   sh deploy/restore.sh ./backups/campaign-ledger-20261204-020000
#
# REPLACES the current database and uploaded files with the backup.
# It stops the app container first and starts it again at the end.
#
# On a new Docker host: create the network, deploy the PostgreSQL stack, run
# this script, then deploy the app stack with the SAME ENCRYPTION_KEY as the
# old server (see DEPLOYMENT.md, "Moving to another server").
set -eu

dir=${1:?usage: restore.sh BACKUP_DIRECTORY}
DB_CONTAINER=${DB_CONTAINER:-campaign-ledger-db}
APP_CONTAINER=${APP_CONTAINER:-campaign-ledger}
UPLOADS_VOLUME=${UPLOADS_VOLUME:-campaign-ledger-uploads}

[ -f "$dir/database.dump" ] || { echo "No database.dump in $dir"; exit 1; }
[ -f "$dir/uploads.tar.gz" ] || { echo "No uploads.tar.gz in $dir"; exit 1; }
if [ -f "$dir/manifest.txt" ]; then
	(cd "$dir" && grep -E '^[0-9a-f]{64}  ' manifest.txt | sha256sum -c -) || { echo "Checksums don't match: the backup is damaged."; exit 1; }
fi

db_user=$(docker exec "$DB_CONTAINER" printenv LEDGER_DB_USER 2>/dev/null || docker exec "$DB_CONTAINER" printenv POSTGRES_USER)
db_name=$(docker exec "$DB_CONTAINER" printenv POSTGRES_DB)
helper_image=$(docker inspect -f '{{.Config.Image}}' "$DB_CONTAINER")

if [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
	printf 'This replaces database "%s" and all uploaded files with the backup in %s.\nType RESTORE to continue: ' "$db_name" "$dir"
	read -r answer
	[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
fi

app_was_running=no
if docker ps --format '{{.Names}}' | grep -qx "$APP_CONTAINER"; then
	app_was_running=yes
	echo "Stopping $APP_CONTAINER ..."
	docker stop "$APP_CONTAINER" > /dev/null
fi

echo "Restoring the database (one transaction: all or nothing) ..."
docker exec "$DB_CONTAINER" psql -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" -q -c 'set client_min_messages = warning; drop schema if exists public cascade; create schema public;'
docker exec -i "$DB_CONTAINER" pg_restore -U "$db_user" -d "$db_name" --no-owner --no-privileges --single-transaction --exit-on-error < "$dir/database.dump"

echo "Restoring uploaded files into volume $UPLOADS_VOLUME ..."
docker volume inspect "$UPLOADS_VOLUME" > /dev/null 2>&1 || docker volume create "$UPLOADS_VOLUME" > /dev/null
docker run --rm --entrypoint sh -v "$UPLOADS_VOLUME":/uploads -v "$(cd "$dir" && pwd)":/backup:ro "$helper_image" \
	-c 'find /uploads -mindepth 1 -delete && tar xzf /backup/uploads.tar.gz -C /uploads && chown -R 1000:1000 /uploads'

if [ "$app_was_running" = yes ]; then
	echo "Starting $APP_CONTAINER ..."
	docker start "$APP_CONTAINER" > /dev/null
fi
echo "Restore finished. Check the app: its /api/ready page should answer {\"status\":\"ready\"}."
