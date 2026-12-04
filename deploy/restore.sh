#!/bin/sh
# Campaign Ledger restore: puts a backup made by backup.sh back into a stack.
#
#   sh restore.sh ./backups/campaign-ledger-20261204-030000            # into stack "campaign-ledger"
#   sh restore.sh ./backups/campaign-ledger-20261204-030000 my-ledger  # into another stack
#
# REPLACES the stack's database, uploaded files and generated settings with
# the backup. Stops the app first and starts it again at the end.
#
# On a new Docker host: deploy the stack (it starts empty), then run this.
# Split stacks: DB_STACK=campaign-ledger-db sh restore.sh DIR campaign-ledger
set -eu

dir=${1:?usage: restore.sh BACKUP_DIRECTORY [STACK]}
STACK=${2:-campaign-ledger}
DB_STACK=${DB_STACK:-$STACK}

container() {
	stack=$1; shift
	for s in "$@"; do
		c=$(docker ps -aq --filter "label=com.docker.compose.project=$stack" --filter "label=com.docker.compose.service=$s" | head -n 1)
		[ -n "$c" ] && { echo "$c"; return 0; }
	done
	return 1
}
volume() {
	docker volume ls -q --filter "label=com.docker.compose.project=$1" --filter "label=com.docker.compose.volume=$2" | head -n 1
}

[ -f "$dir/database.dump" ] || { echo "No database.dump in $dir"; exit 1; }
[ -f "$dir/uploads.tar.gz" ] || { echo "No uploads.tar.gz in $dir"; exit 1; }
if [ -f "$dir/manifest.txt" ]; then
	(cd "$dir" && grep -E '^[0-9a-f]{64}  ' manifest.txt | sha256sum -c --quiet -) || { echo "Checksums don't match: the backup is damaged."; exit 1; }
fi

db=$(container "$DB_STACK" db campaign-ledger-db) || { echo "No database container in stack \"$DB_STACK\". Deploy the stack first."; exit 1; }
app=$(container "$STACK" campaign-ledger) || { echo "No app container in stack \"$STACK\". Deploy the stack first."; exit 1; }
uploads=$(volume "$STACK" uploads)
appdata=$(volume "$STACK" app-data)
db_user=$(docker exec "$db" printenv LEDGER_DB_USER)
db_name=$(docker exec "$db" printenv POSTGRES_DB)
helper=$(docker inspect -f '{{.Config.Image}}' "$db")

if [ "${RESTORE_CONFIRM:-}" != "yes" ]; then
	printf 'This replaces the database, uploads and settings of stack "%s" with the backup in %s.\nType RESTORE to continue: ' "$STACK" "$dir"
	read -r answer
	[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
fi

echo "Stopping the app ..."
docker stop "$app" > /dev/null

echo "Restoring the database (one transaction: all or nothing) ..."
docker exec "$db" psql -q -v ON_ERROR_STOP=1 -U "$db_user" -d "$db_name" -c 'set client_min_messages = warning; drop schema if exists public cascade; create schema public;'
docker exec -i "$db" pg_restore -U "$db_user" -d "$db_name" --no-owner --no-privileges --single-transaction --exit-on-error < "$dir/database.dump"

echo "Restoring uploaded files ..."
docker run --rm --entrypoint sh -v "$uploads":/v -v "$(cd "$dir" && pwd)":/backup:ro "$helper" \
	-c 'find /v -mindepth 1 -delete && tar xzf /backup/uploads.tar.gz -C /v && chown -R 1000:1000 /v'

if [ -f "$dir/app-data.tar.gz" ] && [ -n "$appdata" ]; then
	echo "Restoring generated settings (encryption key, database password) ..."
	docker run --rm --entrypoint sh -v "$appdata":/v -v "$(cd "$dir" && pwd)":/backup:ro "$helper" \
		-c 'find /v -mindepth 1 -delete && tar xzf /backup/app-data.tar.gz -C /v && chown -R 1000:1000 /v'
	# the database container sets the app's password from that file when it starts
	echo "Restarting the database so it uses the restored password ..."
	docker restart "$db" > /dev/null
	until [ "$(docker inspect -f '{{.State.Health.Status}}' "$db")" = healthy ]; do sleep 2; done
fi

echo "Starting the app ..."
docker start "$app" > /dev/null
echo "Restore finished. The app's /api/ready page should answer {\"status\":\"ready\"} within a minute."
