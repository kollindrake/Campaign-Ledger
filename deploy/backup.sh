#!/bin/sh
# Campaign Ledger backup: PostgreSQL database + uploaded files, while the app keeps running.
#
#   sh deploy/backup.sh                      # writes ./backups/campaign-ledger-<date>/
#   BACKUP_DIR=/srv/backups KEEP_DAYS=30 sh deploy/backup.sh
#   sh deploy/backup.sh --with-key           # also saves ENCRYPTION_KEY (file mode 600)
#
# Run it on the Docker host as a user that may use docker. It reads the
# database name and account from the database container, so it needs no
# passwords. For a database on another server, see DEPLOYMENT.md ("Backups
# with your own PostgreSQL server").
#
# Consistency: pg_dump reads one consistent snapshot without stopping anyone.
# Uploads are copied right after. Uploaded files are named by their content
# and never changed in place, so every file the database snapshot refers to
# is in the copy (a file added a moment later may be in the copy too, which
# is harmless).
set -eu

DB_CONTAINER=${DB_CONTAINER:-campaign-ledger-db}
APP_CONTAINER=${APP_CONTAINER:-campaign-ledger}
UPLOADS_VOLUME=${UPLOADS_VOLUME:-campaign-ledger-uploads}
BACKUP_DIR=${BACKUP_DIR:-./backups}
KEEP_DAYS=${KEEP_DAYS:-14}
WITH_KEY=no
[ "${1:-}" = "--with-key" ] && WITH_KEY=yes

stamp=$(date +%Y%m%d-%H%M%S)
out="$BACKUP_DIR/campaign-ledger-$stamp"
mkdir -p "$out"
chmod 700 "$out"

db_user=$(docker exec "$DB_CONTAINER" printenv LEDGER_DB_USER 2>/dev/null || docker exec "$DB_CONTAINER" printenv POSTGRES_USER)
db_name=$(docker exec "$DB_CONTAINER" printenv POSTGRES_DB)
helper_image=$(docker inspect -f '{{.Config.Image}}' "$DB_CONTAINER")

echo "Backing up database $db_name ..."
docker exec "$DB_CONTAINER" pg_dump -U "$db_user" -d "$db_name" --format=custom --no-owner --no-privileges > "$out/database.dump"
# check the dump is readable before calling it a backup
docker exec -i "$DB_CONTAINER" pg_restore --list < "$out/database.dump" > /dev/null

echo "Backing up uploaded files (volume $UPLOADS_VOLUME) ..."
docker run --rm --entrypoint tar -v "$UPLOADS_VOLUME":/uploads:ro -v "$(cd "$out" && pwd)":/backup "$helper_image" \
	czf /backup/uploads.tar.gz -C /uploads .

if [ "$WITH_KEY" = yes ]; then
	(umask 077; docker exec "$APP_CONTAINER" printenv ENCRYPTION_KEY > "$out/encryption.key")
	echo "Saved the encryption key to $out/encryption.key: keep this backup private."
fi

{
	echo "created: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
	echo "database: $db_name"
	echo "app image: $(docker inspect -f '{{.Config.Image}}' "$APP_CONTAINER" 2>/dev/null || echo unknown)"
	echo "app version: $(docker exec "$APP_CONTAINER" printenv LEDGER_VERSION 2>/dev/null || echo unknown)"
	echo "postgres: $(docker exec "$DB_CONTAINER" postgres --version)"
	(cd "$out" && sha256sum database.dump uploads.tar.gz)
} > "$out/manifest.txt"

echo "Backup written to $out"
ls -lh "$out"

if [ "$KEEP_DAYS" -gt 0 ] 2>/dev/null; then
	find "$BACKUP_DIR" -maxdepth 1 -type d -name 'campaign-ledger-*' -mtime +"$KEEP_DAYS" -exec rm -rf {} + 2>/dev/null || true
fi
