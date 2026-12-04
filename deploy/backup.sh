#!/bin/sh
# Campaign Ledger backup: database, uploaded files and generated settings
# (encryption key, database password), while the app keeps running.
#
#   sh backup.sh                     # stack "campaign-ledger" -> ./backups/campaign-ledger-<date>/
#   sh backup.sh my-ledger           # another stack (its name in Portainer)
#   BACKUP_DIR=/srv/backups KEEP_DAYS=30 sh backup.sh
#   sh backup.sh campaign-ledger --with-key   # also save ENCRYPTION_KEY if you set it as a variable
#
# Run it on the Docker host. It finds the stack's containers and volumes by
# their Compose labels, so it needs no passwords and works for stacks made in
# Portainer. Split stacks: DB_STACK=campaign-ledger-db sh backup.sh campaign-ledger
#
# Consistency: pg_dump reads one consistent snapshot without stopping anyone.
# Files are copied right after. Uploaded files are named by their content and
# never changed in place, so everything the snapshot refers to is in the copy.
#
# The backup holds the encryption key and database password: keep it private.
set -eu

STACK=${1:-campaign-ledger}
WITH_KEY=no
[ "${2:-}" = "--with-key" ] && WITH_KEY=yes
DB_STACK=${DB_STACK:-$STACK}
BACKUP_DIR=${BACKUP_DIR:-./backups}
KEEP_DAYS=${KEEP_DAYS:-14}

container() { # stack service-names...
	stack=$1; shift
	for s in "$@"; do
		c=$(docker ps -q --filter "label=com.docker.compose.project=$stack" --filter "label=com.docker.compose.service=$s" | head -n 1)
		[ -n "$c" ] && { echo "$c"; return 0; }
	done
	return 1
}
volume() { # stack volume-key
	docker volume ls -q --filter "label=com.docker.compose.project=$1" --filter "label=com.docker.compose.volume=$2" | head -n 1
}

db=$(container "$DB_STACK" db campaign-ledger-db) || { echo "No running database container in stack \"$DB_STACK\"."; exit 1; }
app=$(container "$STACK" campaign-ledger || true)
uploads=$(volume "$STACK" uploads)
appdata=$(volume "$STACK" app-data)
[ -n "$uploads" ] || { echo "No uploads volume in stack \"$STACK\"."; exit 1; }

db_user=$(docker exec "$db" printenv LEDGER_DB_USER)
db_name=$(docker exec "$db" printenv POSTGRES_DB)
helper=$(docker inspect -f '{{.Config.Image}}' "$db")

stamp=$(date +%Y%m%d-%H%M%S)
out="$BACKUP_DIR/$STACK-$stamp"
mkdir -p "$out"
chmod 700 "$out"
umask 077

echo "Backing up database $db_name ..."
docker exec "$db" pg_dump -U "$db_user" -d "$db_name" --format=custom --no-owner --no-privileges > "$out/database.dump"
docker exec -i "$db" pg_restore --list < "$out/database.dump" > /dev/null   # readable?

echo "Backing up uploaded files ..."
docker run --rm --entrypoint tar -v "$uploads":/v:ro -v "$(cd "$out" && pwd)":/backup "$helper" czf /backup/uploads.tar.gz -C /v .

if [ -n "$appdata" ]; then
	echo "Backing up generated settings (encryption key, database password) ..."
	docker run --rm --entrypoint tar -v "$appdata":/v:ro -v "$(cd "$out" && pwd)":/backup "$helper" czf /backup/app-data.tar.gz -C /v .
fi

if [ "$WITH_KEY" = yes ] && [ -n "$app" ]; then
	docker exec "$app" printenv ENCRYPTION_KEY > "$out/encryption.key" || true
fi

{
	echo "stack: $STACK"
	echo "created: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
	echo "database: $db_name"
	[ -n "$app" ] && echo "app image: $(docker inspect -f '{{.Config.Image}}' "$app")"
	[ -n "$app" ] && echo "app version: $(docker exec "$app" printenv LEDGER_VERSION 2>/dev/null || echo unknown)"
	echo "postgres: $(docker exec "$db" postgres --version)"
	(cd "$out" && sha256sum database.dump uploads.tar.gz $( [ -f "$out/app-data.tar.gz" ] && echo app-data.tar.gz ))
} > "$out/manifest.txt"

chmod 600 "$out"/*
echo "Backup written to $out"
ls -lh "$out"

if [ "$KEEP_DAYS" -gt 0 ] 2>/dev/null; then
	find "$BACKUP_DIR" -maxdepth 1 -type d -name "$STACK-*" -mtime +"$KEEP_DAYS" -exec rm -rf {} + 2>/dev/null || true
fi
