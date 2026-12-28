#!/usr/bin/env bash
# Runs Campaign Ledger in a GitHub Codespace, or on any Linux machine (WSL
# Ubuntu included) with Node 22 and the PostgreSQL server programs installed
# (sudo apt install postgresql). `npm run host:start` and friends call it.
# Everything it keeps is in .ledger/ inside the workspace, which survives
# stopping and rebuilding a codespace (but not deleting it: take backups).
# See DEPLOYMENT.md.
#
#   bash scripts/codespace.sh start      database, install/build if needed, app
#   bash scripts/codespace.sh stop       every copy of the app, then database
#   bash scripts/codespace.sh restart    stops every running copy of the app
#                                        (and anything on its port), keeps the
#                                        database running, then start
#   bash scripts/codespace.sh status     what runs, the address, the setup code
#   bash scripts/codespace.sh logs       follow the app's log
#   bash scripts/codespace.sh share      make port 3000 public (players need no GitHub sign-in)
#   bash scripts/codespace.sh backup     database + uploads + key into .ledger/backups/
#   bash scripts/codespace.sh restore FILE   replace everything with a backup
#   bash scripts/codespace.sh reset [--yes]  for development: back up, then delete
#                                        the database and uploads and start empty
#   bash scripts/codespace.sh ledger ARGS    the operations CLI (status, export-json FILE, import-json FILE ...)
#
# Settings: .ledger/settings.env (made on first start; see the comments in it)
# or Codespaces secrets. Every setting in DEPLOYMENT.md works.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA="${LEDGER_HOME:-$ROOT/.ledger}"
PGDATA_DIR="$DATA/postgres"
RUN="$DATA/run"
LOGS="$DATA/logs"
BACKUPS="$DATA/backups"
SETTINGS="$DATA/settings.env"
APP_PID="$RUN/app.pid"

say() { printf '[ledger] %s\n' "$*"; }
die() { printf '[ledger] %s\n' "$*" >&2; exit 1; }

mkdir -p "$DATA" "$RUN" "$LOGS" "$BACKUPS"
chmod 700 "$DATA"

# ---- settings ----
if [ ! -f "$SETTINGS" ]; then
	cat >"$SETTINGS" <<'EOS'
# Campaign Ledger settings for this codespace. Uncomment a line to use it,
# then run: bash scripts/codespace.sh restart
# Every setting is described in DEPLOYMENT.md ("Settings"). Codespaces
# secrets with the same names work too, and win over this file.

# true makes port 3000 public every time the app starts, so players can open
# it without a GitHub account (same as: bash scripts/codespace.sh share).
# LEDGER_SHARE_PUBLIC=false

# Name of the empty campaign a new installation starts with.
# LEDGER_CAMPAIGN_NAME=My Campaign

# true fills an EMPTY database with the demonstration campaign.
# DEMO_MODE=false

# Time zone, e.g. America/Chicago.
# TZ=UTC

# Largest upload request in MB.
# MAX_UPLOAD_SIZE_MB=50

# error | warn | info | debug
# LOG_LEVEL=info
EOS
fi
# Values already in the environment (Codespaces secrets) win over the file.
while IFS= read -r line || [ -n "$line" ]; do
	case "$line" in '' | \#*) continue ;; esac
	name="${line%%=*}"
	[[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
	[ -n "${!name:-}" ] || export "$name=${line#*=}"
done <"$SETTINGS"

APP_PORT="${PORT:-3000}"
DB_PORT="${LEDGER_DB_PORT:-5433}"
DB_NAME="${POSTGRES_DB:-campaign_ledger}"
DB_USER="${POSTGRES_USER:-ledger}"
# DATABASE_URL or POSTGRES_HOST set: use that server instead of our own.
OWN_DB=true
[ -z "${DATABASE_URL:-}" ] && [ -z "${POSTGRES_HOST:-}" ] || OWN_DB=false

public_url() {
	if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
		echo "https://${CODESPACE_NAME}-${APP_PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
	else
		echo "${ORIGIN:-http://localhost:${APP_PORT}}"
	fi
}

# ---- PostgreSQL ----
pg_bin() {
	local dir
	dir="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -n 1)"
	[ -n "$dir" ] || dir="$(dirname "$(command -v pg_ctl 2>/dev/null || echo /nonexistent/x)")"
	[ -x "$dir/pg_ctl" ] || die "PostgreSQL is not installed. In a codespace: bash .devcontainer/install-postgres.sh"
	echo "$dir"
}

db_running() { [ -f "$PGDATA_DIR/PG_VERSION" ] && "$(pg_bin)/pg_ctl" -D "$PGDATA_DIR" status >/dev/null 2>&1; }

db_password() { cat "$DATA/db-password"; }

db_start() {
	[ "$OWN_DB" = true ] || return 0
	local bin
	bin="$(pg_bin)"
	if [ ! -f "$PGDATA_DIR/PG_VERSION" ]; then
		say "Creating the database in $PGDATA_DIR"
		umask 077
		[ -s "$DATA/db-password" ] || node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('hex'))" >"$DATA/db-password"
		"$bin/initdb" -D "$PGDATA_DIR" --username="$DB_USER" --pwfile="$DATA/db-password" \
			--auth=scram-sha-256 --encoding=UTF8 --no-locale >"$LOGS/initdb.log" 2>&1 ||
			{ cat "$LOGS/initdb.log" >&2; die "initdb failed."; }
		umask 022
		cat >>"$PGDATA_DIR/postgresql.conf" <<EOC

# Campaign Ledger: only this machine can connect (the port and socket
# folder are passed by scripts/codespace.sh when it starts the server).
listen_addresses = '127.0.0.1'
EOC
	fi
	if ! db_running; then
		say "Starting PostgreSQL ($("$bin/postgres" --version | awk '{print $3}'), port $DB_PORT)"
		"$bin/pg_ctl" -D "$PGDATA_DIR" -l "$LOGS/postgres.log" -o "-p $DB_PORT -k $RUN" -w -t 60 start >/dev/null ||
			{ tail -n 20 "$LOGS/postgres.log" >&2; die "PostgreSQL did not start."; }
	fi
	PGPASSWORD="$(db_password)" "$bin/psql" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" -d postgres -tAc \
		"SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1 ||
		PGPASSWORD="$(db_password)" "$bin/createdb" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" "$DB_NAME"
}

db_stop() {
	if [ "$OWN_DB" = true ] && db_running; then
		say "Stopping PostgreSQL"
		"$(pg_bin)/pg_ctl" -D "$PGDATA_DIR" -m fast -w stop >/dev/null
	fi
}

# ---- app ----
app_env() {
	export NODE_ENV=production
	export PORT="$APP_PORT"
	export HOST="${HOST:-0.0.0.0}"
	if [ "$OWN_DB" = true ]; then
		export POSTGRES_HOST="${POSTGRES_HOST:-127.0.0.1}"
		export POSTGRES_PORT="${POSTGRES_PORT:-$DB_PORT}"
		export POSTGRES_DB="$DB_NAME" POSTGRES_USER="$DB_USER"
		[ -n "${POSTGRES_PASSWORD:-}" ] || export POSTGRES_PASSWORD_FILE="${POSTGRES_PASSWORD_FILE:-$DATA/db-password}"
	fi
	export ENCRYPTION_KEY_FILE="${ENCRYPTION_KEY_FILE:-$DATA/encryption.key}"
	export UPLOAD_DIR="${UPLOAD_DIR:-$DATA/uploads}"
	export LEDGER_BACKUP_DIR="${LEDGER_BACKUP_DIR:-$BACKUPS}"
	export INITIAL_SETUP_ENABLED="${INITIAL_SETUP_ENABLED:-true}"
	export SHUTDOWN_TIMEOUT="${SHUTDOWN_TIMEOUT:-10}"
	mkdir -p "$UPLOAD_DIR"
}

app_pid() { [ -f "$APP_PID" ] && kill -0 "$(cat "$APP_PID")" 2>/dev/null && cat "$APP_PID"; }

hash_of() { sha256sum | cut -c1-64; }

ensure_deps() {
	local want
	want="$(cat "$ROOT/package-lock.json" "$ROOT/.npmrc" | hash_of)"
	if [ ! -d "$ROOT/node_modules" ] || [ "$(cat "$DATA/.deps-stamp" 2>/dev/null)" != "$want" ]; then
		say "Installing packages (npm ci)"
		(cd "$ROOT" && npm ci --no-audit --no-fund)
		echo "$want" >"$DATA/.deps-stamp"
	fi
}

ensure_build() {
	local want
	want="$(cd "$ROOT" && { git rev-parse HEAD 2>/dev/null; git status --porcelain -uall -- src static scripts package.json svelte.config.js vite.config.ts vite.cli.config.ts tsconfig.json 2>/dev/null; git diff HEAD -- src static scripts package.json svelte.config.js vite.config.ts vite.cli.config.ts 2>/dev/null; } | hash_of)"
	if [ ! -f "$ROOT/build/index.js" ] || [ ! -f "$ROOT/build-cli/ledger.js" ] || [ "$(cat "$DATA/.build-stamp" 2>/dev/null)" != "$want" ]; then
		say "Building the app (a minute or two)"
		(cd "$ROOT" && npm run build) >"$LOGS/build.log" 2>&1 || { tail -n 30 "$LOGS/build.log" >&2; die "The build failed; full output in $LOGS/build.log"; }
		echo "$want" >"$DATA/.build-stamp"
	fi
}

app_ready() { curl -fsS -o /dev/null --max-time 3 "http://127.0.0.1:${APP_PORT}/api/ready" 2>/dev/null; }

# Keeps the app running: starts it again 5 seconds after it stops on its own
# (for example after the database went away). TERM stops it for good.
supervise() {
	set +e
	local child="" stopping=0 code
	trap 'stopping=1; [ -n "$child" ] && kill -TERM "$child" 2>/dev/null' TERM INT
	while :; do
		node scripts/start.js &
		child=$!
		while kill -0 "$child" 2>/dev/null; do wait "$child"; done
		wait "$child"; code=$?
		[ "$stopping" = 1 ] && exit 0
		echo "[ledger] The app stopped (exit code $code); starting it again in 5 seconds."
		sleep 5 &
		wait $!
		[ "$stopping" = 1 ] && exit 0
	done
}

app_start() {
	if app_pid >/dev/null; then
		say "The app is already running (pid $(app_pid))."
		return 0
	fi
	app_env
	[ -f "$LOGS/app.log" ] && mv -f "$LOGS/app.log" "$LOGS/app.previous.log"
	say "Starting Campaign Ledger on port $APP_PORT"
	cd "$ROOT"
	setsid nohup bash "$ROOT/scripts/codespace.sh" _supervise >"$LOGS/app.log" 2>&1 </dev/null &
	echo $! >"$APP_PID"
	local i
	for i in $(seq 1 240); do
		if app_ready; then
			say "Ready: $(public_url)"
			return 0
		fi
		if grep -q "\[startup\] failed\|can't start" "$LOGS/app.log" 2>/dev/null; then
			app_stop
			tail -n 30 "$LOGS/app.log" >&2
			die "The app could not start; full log in $LOGS/app.log"
		fi
		sleep 1
	done
	die "The app did not become ready within 4 minutes; see $LOGS/app.log"
}

app_stop() {
	local pid i
	pid="$(app_pid || true)"
	if [ -n "$pid" ]; then
		say "Stopping the app"
		kill -TERM "$pid" 2>/dev/null || true
		for i in $(seq 1 40); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
		kill -KILL "$pid" 2>/dev/null || true
	fi
	rm -f "$APP_PID"
}

# ---- stopping every running copy (restart, stop) ----
# The pid file only knows the copy this script started last. After a crash,
# a closed WSL window or a second `start`, other copies can be left over: a
# supervisor, a bare `node scripts/start.js`, a `start --background` still
# building, or something else holding the app's port. app_stop_all finds and
# stops all of them. PostgreSQL is never touched here (db_stop does that).

# Pids listening on TCP port $1 (only processes this user may see).
port_pids() {
	{
		if command -v ss >/dev/null 2>&1; then
			ss -Hltnp "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2
		elif command -v lsof >/dev/null 2>&1; then
			lsof -t -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null
		elif command -v fuser >/dev/null 2>&1; then
			fuser -n tcp "$1" 2>/dev/null | tr -s ' \t' '\n'
		fi
	} | grep -E '^[0-9]+$' | sort -un || true
}

# True while something accepts connections on the app's port.
port_busy() { timeout 2 bash -c "exec 3<>/dev/tcp/127.0.0.1/$APP_PORT" 2>/dev/null; }

# $1 and every process below it.
descendants() {
	local child
	echo "$1"
	for child in $(ps -o pid= --ppid "$1" 2>/dev/null); do descendants "$child"; done
}

# This script and the processes that started it (npm, the shell): never stopped.
self_chain() {
	local p=$$
	while [ -n "$p" ] && [ "$p" -gt 1 ]; do
		echo "$p"
		p="$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')"
	done
}

# Every running copy of the app for this folder, plus whatever holds its port.
ledger_pids() {
	local pid cwd args
	app_pid || true
	for pid in $(pgrep -u "$(id -u)" -f 'codespace\.sh (start|_supervise)|node (scripts/start\.js|build/index\.js)' 2>/dev/null); do
		cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
		args="$(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null || true)"
		if [ "$cwd" = "$ROOT" ] || [[ "$args" == *"$ROOT/"* ]]; then echo "$pid"; fi
	done
	port_pids "$APP_PORT"
}

app_stop_all() {
	local self root pid targets="" i alive=""
	self=" $(self_chain | tr '\n' ' ') "
	for root in $(ledger_pids | sort -un); do
		# A match among the processes that started this script (a shell whose
		# command line mentions the app) is never stopped, nor anything under it.
		[[ "$self" == *" $root "* ]] && continue
		for pid in $(descendants "$root"); do
			[[ "$self" == *" $pid "* ]] && continue
			[ "$(cat "/proc/$pid/comm" 2>/dev/null)" = postgres ] && continue
			[[ " $targets " == *" $pid "* ]] || targets="$targets $pid"
		done
	done
	if [ -n "${targets// /}" ]; then
		say "Stopping every running copy of the app (pids:$targets)"
		# shellcheck disable=SC2086
		kill -TERM $targets 2>/dev/null || true
		for i in $(seq 1 30); do
			alive=""
			for pid in $targets; do kill -0 "$pid" 2>/dev/null && alive="$alive $pid"; done
			[ -z "$alive" ] && break
			sleep 1
		done
		if [ -n "$alive" ]; then
			say "Forcing the rest to stop (pids:$alive)"
			# shellcheck disable=SC2086
			kill -KILL $alive 2>/dev/null || true
		fi
	fi
	rm -f "$APP_PID"
	for i in $(seq 1 10); do port_busy || return 0; sleep 1; done
	{
		say "Port $APP_PORT is still in use by a program this script can't stop:"
		if command -v ss >/dev/null 2>&1; then ss -ltnp "sport = :$APP_PORT" 2>/dev/null || true
		elif command -v lsof >/dev/null 2>&1; then lsof -nP -iTCP:"$APP_PORT" -sTCP:LISTEN 2>/dev/null || true; fi
		say "If it belongs to another user, stop it with sudo (sudo fuser -k $APP_PORT/tcp)."
		say "On WSL it can be a Windows program: in PowerShell, netstat -ano | findstr :$APP_PORT shows its PID."
		say "Or start the app on another port: PORT=3001 in .ledger/settings.env."
	} >&2
	die "Could not free port $APP_PORT."
}

setup_code() { grep -o 'setup code: *[^ ]*' "$LOGS/app.log" 2>/dev/null | tail -n 1 | awk '{print $NF}'; }

# True while /setup still shows its form (it closes once the Master User exists).
setup_open() { curl -fsS --max-time 3 "http://127.0.0.1:${APP_PORT}/setup" 2>/dev/null | grep 'id="username"' >/dev/null; }

status() {
	echo
	if [ "$OWN_DB" != true ]; then say "Database: your own server (DATABASE_URL / POSTGRES_HOST)"
	elif db_running; then say "Database: running"; else say "Database: stopped"; fi
	if app_ready; then
		say "App: ready at $(public_url)"
	elif app_pid >/dev/null || pgrep -f "scripts/codespace.sh start" >/dev/null 2>&1; then
		say "App: starting (bash scripts/codespace.sh logs to watch; build output in .ledger/logs/start.log)"
	else
		say "App: stopped (bash scripts/codespace.sh start)"
	fi
	local code
	code="$(setup_code || true)"
	if [ -n "$code" ] && setup_open; then
		say "No Master User yet: open $(public_url)/setup and enter the setup code $code"
	fi
	if [ -n "${CODESPACE_NAME:-}" ]; then
		say "Players: make port $APP_PORT public (bash scripts/codespace.sh share), then send them $(public_url)"
	fi
	echo
}

# ---- backups ----
backup() {
	[ "$OWN_DB" = true ] || die "backup and restore work on this machine's own database only; you set DATABASE_URL or POSTGRES_HOST, so back that server up with its own tools."
	db_start
	local bin stamp tmp file
	bin="$(pg_bin)"
	stamp="$(date -u +%Y%m%d-%H%M%S)"
	tmp="$(mktemp -d)"
	trap 'rm -rf "$tmp"' RETURN
	app_env
	say "Backing up the database"
	PGPASSWORD="$(db_password)" "$bin/pg_dump" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -Fc -f "$tmp/database.dump"
	[ -f "$ENCRYPTION_KEY_FILE" ] && cp "$ENCRYPTION_KEY_FILE" "$tmp/encryption.key"
	cp "$SETTINGS" "$tmp/settings.env"
	mkdir -p "$tmp/uploads" && cp -a "$UPLOAD_DIR/." "$tmp/uploads/"
	file="$BACKUPS/campaign-ledger-$stamp.tar.gz"
	tar -czf "$file" -C "$tmp" .
	chmod 600 "$file"
	say "Backup written: ${file#"$ROOT"/}"
	BACKUP_FILE="$file"
	say "It holds your encryption key: keep it private. Download it (right-click > Download in the Explorer) to keep it outside the codespace."
}

restore() {
	local file="${1:-}" yes="${2:-}" bin tmp
	[ -n "$file" ] && [ -f "$file" ] || die "Usage: bash scripts/codespace.sh restore BACKUP.tar.gz [--yes]"
	file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
	tmp="$(mktemp -d)"
	trap 'rm -rf "$tmp"' RETURN
	tar -xzf "$file" -C "$tmp"
	[ "$OWN_DB" = true ] || die "backup and restore work on this machine's own database only (DATABASE_URL or POSTGRES_HOST is set)."
	[ -f "$tmp/database.dump" ] || die "$file is not a Campaign Ledger backup (no database.dump)."
	if [ "$yes" != "--yes" ]; then
		read -r -p "[ledger] This REPLACES the campaign, its uploads and its encryption key with the backup. Type yes to go on: " answer
		[ "$answer" = "yes" ] || die "Nothing changed."
	fi
	app_stop
	db_start
	bin="$(pg_bin)"
	app_env
	say "Restoring the database"
	PGPASSWORD="$(db_password)" "$bin/dropdb" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" --if-exists "$DB_NAME"
	PGPASSWORD="$(db_password)" "$bin/createdb" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" "$DB_NAME"
	PGPASSWORD="$(db_password)" "$bin/pg_restore" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl "$tmp/database.dump"
	if [ -f "$tmp/encryption.key" ]; then
		umask 077
		cp "$tmp/encryption.key" "$ENCRYPTION_KEY_FILE"
		umask 022
	fi
	rm -rf "$UPLOAD_DIR" && mkdir -p "$UPLOAD_DIR"
	[ -d "$tmp/uploads" ] && cp -a "$tmp/uploads/." "$UPLOAD_DIR/"
	say "Restored. Starting the app."
	ensure_deps
	ensure_build
	app_start
}

# For development: an empty database again. The old one goes into a backup
# first, and nothing is deleted unless that backup reads back completely.
# settings.env, encryption.key, db-password and earlier backups stay.
reset_ledger() {
	local yes="${1:-}" bin answer=""
	case "$yes" in '' | --yes) ;; *) die "Usage: bash scripts/codespace.sh reset [--yes]" ;; esac
	[ "$OWN_DB" = true ] || die "reset works on this machine's own database only (DATABASE_URL or POSTGRES_HOST is set)."
	if [ "$yes" != "--yes" ]; then
		say "This DELETES the campaign, every account and all uploads, and starts an empty ledger. A backup is made first."
		read -r -p "[ledger] Type yes to go on: " answer || true
		[ "$answer" = "yes" ] || die "Nothing changed."
	fi
	bin="$(pg_bin)"
	app_stop_all
	backup
	trap - RETURN
	tar -xOzf "$BACKUP_FILE" ./database.dump | "$bin/pg_restore" -f /dev/null ||
		die "The backup can't be read back, so nothing was deleted. The app is stopped: npm run host:start starts it again."
	say "Deleting the database"
	PGPASSWORD="$(db_password)" "$bin/dropdb" -h 127.0.0.1 -p "$DB_PORT" -U "$DB_USER" --force "$DB_NAME"
	if [ "$UPLOAD_DIR" = "$DATA/uploads" ]; then
		rm -rf "$DATA/uploads"
	else
		say "Uploads in $UPLOAD_DIR were left alone (UPLOAD_DIR is set)."
	fi
	# start makes the empty database; the app adds its tables and a blank campaign.
	start
	say "To undo: bash scripts/codespace.sh restore ${BACKUP_FILE#"$ROOT"/}"
}

share() {
	[ -n "${CODESPACE_NAME:-}" ] || { say "Not in a codespace: nothing to share."; return 0; }
	if gh codespace ports visibility "$APP_PORT:public" -c "$CODESPACE_NAME" >/dev/null 2>&1; then
		say "Port $APP_PORT is public: $(public_url)"
	else
		say "Couldn't make the port public from here. In the Ports tab, right-click port $APP_PORT > Port Visibility > Public."
	fi
}

# ---- commands ----
start() {
	db_start
	ensure_deps
	ensure_build
	app_start
	case "${LEDGER_SHARE_PUBLIC:-}" in true | 1 | yes | on) share ;; esac
	status
}

cmd="${1:-status}"
shift || true
case "$cmd" in
start)
	if [ "${1:-}" = "--background" ]; then
		setsid nohup bash "$ROOT/scripts/codespace.sh" start >"$LOGS/start.log" 2>&1 </dev/null &
		say "Starting the database and the app in the background (log: .ledger/logs/start.log)."
	else
		start
	fi
	;;
stop) app_stop_all; db_stop ;;
_supervise) cd "$ROOT" && supervise ;;
restart) app_stop_all; start ;;
status) status ;;
logs) exec tail -n 100 -F "$LOGS/app.log" ;;
share) share ;;
backup) backup ;;
restore) restore "$@" ;;
reset) reset_ledger "$@" ;;
ledger)
	db_start
	ensure_build
	app_env
	cd "$ROOT" && exec node build-cli/ledger.js "$@"
	;;
*) sed -n '2,/^set -euo/p' "$0" | sed '$d;s/^# \{0,1\}//'; exit 1 ;;
esac
