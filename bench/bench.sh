#!/usr/bin/env bash
# One full benchmark run of a built image tag against every fixture size.
# Usage: bench/bench.sh TAG LABEL [SIZES]     e.g. bench/bench.sh a430f50 baseline-run1 "500 3000 10000"
# Results: bench/results/LABEL/ (environment.json, <size>-full.json, <size>-short.json, cold-*.txt)
#
# Per size, on its own disposable stack:
#   full   (20,000 audit events): cold restarts x3, memory, every read, writes, sign-in
#   short  (the seed's few audit events): writes and sign-in only, to separate the audit cost
# Fixtures live in $BENCH_WORK/fixtures (default /tmp/cl-bench); they are made on
# first use: a demo stack seeds the Owner with TOTP, then gen.mjs inflates its export.
set -euo pipefail
TAG=$1 LABEL=$2 SIZES=${3:-"500 3000 10000"}
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
B=$ROOT/bench
W=${BENCH_WORK:-/tmp/cl-bench}
F=$W/fixtures
OUT=$B/results/$LABEL
mkdir -p "$F" "$OUT"
N=${BENCH_N:-30}
PORT=${BENCH_PORT:-3201}

if [ ! -f "$F/seed.json" ] || [ ! -f "$F/owner.json" ]; then
	"$B/stack.sh" seed clb-seed "$TAG" "$PORT"
	node "$B/seed.mjs" "http://127.0.0.1:$PORT" "$F/owner.json"
	docker compose -p clb-seed exec -T campaign-ledger node build-cli/ledger.js export-json /tmp/seed.json >/dev/null
	docker compose -p clb-seed exec -T campaign-ledger cat /tmp/seed.json >"$F/seed.json"
	"$B/stack.sh" down clb-seed
fi
for n in $SIZES; do
	for a in full short; do
		[ -f "$F/e$n-$a.json" ] || node "$B/gen.mjs" "$F/seed.json" "$F/e$n-$a.json" "$n" "$a" >/dev/null
	done
done

node "$B/environment.mjs" "$TAG" "$F" >"$OUT/environment.json"

for n in $SIZES; do
	for a in full short; do
		p=clb-$n-$a
		rm -f /tmp/cl-bench-step-$p /tmp/cl-bench-cap-$p
		"$B/stack.sh" down "$p"
		echo "[$LABEL] $n $a: importing" >&2
		"$B/stack.sh" up "$p" "$TAG" "$PORT" "$F/e$n-$a.json" 2>/dev/null
		if [ "$a" = full ]; then
			echo "[$LABEL] $n $a: cold restarts" >&2
			"$B/stack.sh" cold "$p" "$PORT" 3 >"$OUT/cold-$n.txt"
			"$B/stack.sh" mem "$p" >"$OUT/mem-$n-start.txt"
			echo "[$LABEL] $n $a: reads, writes, sign-in" >&2
			node "$B/run.mjs" "http://127.0.0.1:$PORT" "$p" "$F/owner.json" --n="$N" >"$OUT/$n-$a.json"
			"$B/stack.sh" mem "$p" >"$OUT/mem-$n-after.txt"
		else
			echo "[$LABEL] $n $a: writes, sign-in" >&2
			node "$B/run.mjs" "http://127.0.0.1:$PORT" "$p" "$F/owner.json" --writes --signin >"$OUT/$n-$a.json"
		fi
		"$B/stack.sh" down "$p"
	done
done
node "$B/report.mjs" "$OUT" >"$OUT/summary.md"
echo "$OUT/summary.md"
