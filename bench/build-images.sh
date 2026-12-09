#!/usr/bin/env bash
# Build the app and database images for one git ref, tagged cl-bench:<sha>
# and cl-bench:db-<sha> (the names compose.yml expects with LEDGER_IMAGE and
# LEDGER_TAG). Usage: bench/build-images.sh [REF] [--host-build]
#
# Default: the repository Dockerfile, unchanged. --host-build runs `npm ci`
# and `npm run build` on this machine and hands the output to the same
# Dockerfile's runtime stage (named build contexts replace its "build" and
# "prod-deps" stages). Use it where npm can't install inside Docker; the
# runtime image (base, ENV, user, healthcheck) is identical either way.
set -euo pipefail
REF=${1:-HEAD}
HOST_BUILD=${2:-}
ROOT=$(git rev-parse --show-toplevel)
SHA=$(git -C "$ROOT" rev-parse --short=7 "$REF")
WORK=${BENCH_WORK:-/tmp/cl-bench}/src-$SHA
mkdir -p "$(dirname "$WORK")"
if [ ! -d "$WORK" ]; then git -C "$ROOT" worktree add --detach "$WORK" "$SHA" >/dev/null; fi
# the database image depends only on deploy/db: reuse one built from the same
# tree (saves a registry lookup per commit, which Docker Hub rate-limits)
DBTREE=$(git -C "$ROOT" rev-parse --short=12 "$SHA:deploy/db")
if ! docker image inspect cl-bench:dbtree-$DBTREE >/dev/null 2>&1; then
	docker build -q -t cl-bench:dbtree-$DBTREE "$WORK/deploy/db" >/dev/null
fi
docker tag cl-bench:dbtree-$DBTREE cl-bench:db-$SHA
if [ "$HOST_BUILD" = "--host-build" ]; then
	( cd "$WORK" && npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null )
	CTX=$(dirname "$WORK")/ctx-$SHA
	rm -rf "$CTX" && mkdir -p "$CTX/build/app" "$CTX/deps/app"
	cp -r "$WORK/build" "$WORK/build-cli" "$CTX/build/app/"
	cp "$WORK/package.json" "$WORK/package-lock.json" "$WORK/.npmrc" "$CTX/deps/app/"
	( cd "$CTX/deps/app" && npm ci --omit=dev --no-audit --no-fund >/dev/null )
	docker build -q --target runtime --build-arg REVISION=$SHA \
		--build-context build="$CTX/build" --build-context prod-deps="$CTX/deps" \
		-t cl-bench:$SHA "$WORK" >/dev/null
else
	docker build -q --build-arg REVISION=$SHA -t cl-bench:$SHA "$WORK" >/dev/null
fi
echo "$SHA"
