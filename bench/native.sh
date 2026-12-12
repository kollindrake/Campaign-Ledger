#!/usr/bin/env bash
# Disposable benchmark "stacks" for commits without the Docker image (after the
# move to Codespaces/WSL): the app runs as a plain Node process from a built
# worktree, the way scripts/codespace.sh runs it, against a throwaway
# PostgreSQL container (the only Docker use left). Same commands as stack.sh:
#   bench/native.sh build REF                          worktree + npm ci + npm run build (once per commit)
#   bench/native.sh up PROJECT REF PORT FIXTURE.json   database, fixture imported, app ready
#   bench/native.sh seed PROJECT REF PORT              demo instance for bench/seed.mjs
#   bench/native.sh export PROJECT REF OUT.json        export-json of a running instance
#   bench/native.sh cold PROJECT PORT [N]              app restarts to /api/ready (s), one per line
#   bench/native.sh mem PROJECT                        app (RSS) and db memory
#   bench/native.sh down PROJECT                       stop the app, remove the database and files
# The database listens on PORT+1000. BENCH_PG_IMAGE picks its image
# (default postgres:17.12-alpine). Container limits (BENCH_APP_*) don't apply.
set -euo pipefail
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
W=${BENCH_WORK:-/tmp/cl-bench}
PG_IMAGE=${BENCH_PG_IMAGE:-postgres:17.12-alpine}
export ENCRYPTION_KEY=$(node -e "console.log(Buffer.alloc(32,'b').toString('base64'))")
cmd=$1

src() { echo "$W/src-$(git -C "$ROOT" rev-parse --short=7 "$1")"; }
ready() { for _ in $(seq 1 600); do curl -sf "http://127.0.0.1:$1/api/ready" >/dev/null && return 0; sleep 0.1; done; echo "not ready" >&2; return 1; }
state() { echo "$W/run-$1"; }

build() {
	local dir; dir=$(src "$1")
	mkdir -p "$W"
	[ -d "$dir" ] || git -C "$ROOT" worktree add --detach "$dir" "$(git -C "$ROOT" rev-parse "$1")" >/dev/null
	if [ ! -f "$dir/build/index.js" ]; then
		( cd "$dir" && npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null )
	fi
	echo "$dir"
}

db_up() { # PROJECT PORT
	docker rm -f "$1-db" >/dev/null 2>&1 || true
	docker run -d --name "$1-db" -e POSTGRES_USER=ledger -e POSTGRES_PASSWORD=bench -e POSTGRES_DB=campaign_ledger \
		-p "127.0.0.1:$(($2 + 1000)):5432" "$PG_IMAGE" >/dev/null
	for _ in $(seq 1 300); do docker exec "$1-db" pg_isready -q -h 127.0.0.1 -U ledger -d campaign_ledger 2>/dev/null && return 0; sleep 0.2; done
	echo "database not ready" >&2; return 1
}

app_env() { # PROJECT PORT
	local s; s=$(state "$1")
	export NODE_ENV=production PORT=$2 HOST=127.0.0.1 UPLOAD_DIR="$s/uploads" LEDGER_BACKUP_DIR="$s" SHUTDOWN_TIMEOUT=8 \
		DATABASE_URL="postgres://ledger:bench@127.0.0.1:$(($2 + 1000))/campaign_ledger" NODE_OPTIONS="${BENCH_NODE_OPTIONS:-}"
	mkdir -p "$s/uploads"
}

app_start() { # PROJECT DIR PORT
	local s; s=$(state "$1")
	app_env "$1" "$3"
	echo "$2" >"$s/src"; echo "$3" >"$s/port"
	( cd "$2" || exit 1; nohup node scripts/start.js >>"$s/app.log" 2>&1 & echo $! >"$s/app.pid" )
	ready "$3"
}

app_stop() { # PROJECT
	local f; f=$(state "$1")/app.pid
	[ -f "$f" ] || return 0
	local pid; pid=$(cat "$f")
	kill -TERM "$pid" 2>/dev/null || true
	for _ in $(seq 1 200); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
	kill -KILL "$pid" 2>/dev/null || true
	rm -f "$f"
}

case $cmd in
build) build "$2" ;;
seed)
	project=$2 dir=$(build "$3") port=$4
	mkdir -p "$(state "$project")"
	db_up "$project" "$port"
	DEMO_MODE=true INITIAL_SETUP_ENABLED=true INITIAL_SETUP_TOKEN=bench-setup-token-0000000000000000 app_start "$project" "$dir" "$port"
	;;
up)
	project=$2 dir=$(build "$3") port=$4 fixture=$(realpath "$5")
	mkdir -p "$(state "$project")"
	db_up "$project" "$port"
	app_start "$project" "$dir" "$port"
	app_stop "$project"
	( app_env "$project" "$port"; cd "$dir" && node build-cli/ledger.js import-json "$fixture" | tail -3 >&2 )
	app_start "$project" "$dir" "$port"
	;;
export)
	project=$2 dir=$(build "$3") out=$(realpath -m "$4")
	port=$(cat "$(state "$project")/port")
	( app_env "$project" "$port"; cd "$dir" && node build-cli/ledger.js export-json "$out" >/dev/null )
	;;
cold)
	project=$2 port=$3 s=$(state "$2")
	for _ in $(seq 1 "${4:-3}"); do
		app_stop "$project"
		t0=$(date +%s.%N)
		app_start "$project" "$(cat "$s/src")" "$port"
		echo "$(date +%s.%N) - $t0" | bc
	done
	;;
mem)
	project=$2
	rss=$(ps -o rss= -p "$(cat "$(state "$project")/app.pid")" | awk '{printf "%.1fMiB", $1/1024}')
	echo "$project-app $rss"
	docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' "$project-db"
	;;
down)
	project=$2
	app_stop "$project"
	docker rm -f "$project-db" >/dev/null 2>&1 || true
	rm -rf "$(state "$project")"
	;;
esac
