#!/usr/bin/env bash
# Disposable benchmark stacks from the repository's compose.yml.
#   bench/stack.sh up PROJECT TAG PORT FIXTURE.json   new stack, fixture imported, app ready
#   bench/stack.sh seed PROJECT TAG PORT              new demo stack for bench/seed.mjs
#   bench/stack.sh cold PROJECT PORT [N]              app restarts to /api/ready (s), one per line
#   bench/stack.sh mem PROJECT                        app and db memory (docker stats)
#   bench/stack.sh down PROJECT                       remove the stack and its volumes
# Images are cl-bench:TAG and cl-bench:db-TAG (bench/build-images.sh).
# BENCH_APP_CPUS / BENCH_APP_MEM / BENCH_DB_CPUS / BENCH_DB_MEM set container limits.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cmd=$1 project=$2
export LEDGER_IMAGE=cl-bench
export ENCRYPTION_KEY=$(node -e "console.log(Buffer.alloc(32,'b').toString('base64'))")
dc() { docker compose -p "$project" -f compose.yml -f bench/compose.bench.yml "$@"; }
ready() { for _ in $(seq 1 600); do curl -sf "http://127.0.0.1:$1/api/ready" >/dev/null && return 0; sleep 0.1; done; echo "not ready" >&2; return 1; }

case $cmd in
seed)
	export LEDGER_TAG=$3 LEDGER_PORT=$4 DEMO_MODE=true INITIAL_SETUP_TOKEN=bench-setup-token-0000000000000000
	dc up -d --quiet-pull >/dev/null 2>&1
	ready "$4"
	;;
up)
	export LEDGER_TAG=$3 LEDGER_PORT=$4
	fixture=$(realpath "$5")
	dc up -d --quiet-pull >/dev/null 2>&1
	ready "$4"
	dc stop campaign-ledger >/dev/null 2>&1
	dc run --rm --no-deps -v "$fixture:/fixture.json:ro" --entrypoint node campaign-ledger build-cli/ledger.js import-json /fixture.json | tail -3 >&2
	dc start campaign-ledger >/dev/null 2>&1
	ready "$4"
	;;
cold)
	port=$3
	for _ in $(seq 1 "${4:-3}"); do
		t0=$(date +%s.%N)
		docker restart "$(dc ps -q campaign-ledger)" >/dev/null
		ready "$port"
		echo "$(date +%s.%N) - $t0" | bc
	done
	;;
mem)
	docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' $(dc ps -q)
	;;
down)
	dc down -v >/dev/null 2>&1
	;;
esac
