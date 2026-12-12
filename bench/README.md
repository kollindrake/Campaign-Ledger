# Performance benchmark harness

A repeatable workload for Campaign Ledger's backend performance plan
(Phase 0, after the December 9 architecture audit). It builds a production
image of one commit, starts disposable stacks from the repository's own
`compose.yml`, imports deterministic fixtures, and measures reads, saves,
sign-in, health under load, startup and memory. Results go to
`bench/results/<label>/` as JSON plus a `summary.md`.

Nothing here is part of the app.

**Docker was retired as the deployment in December 2026** (Codespaces/WSL, `scripts/codespace.sh`). `bench.sh` picks the runner by commit: commits that still have the `Dockerfile` use `build-images.sh` and `stack.sh` as below; later ones use `native.sh`, which builds the commit in a worktree (`npm ci && npm run build`), runs `node scripts/start.js` directly and keeps only PostgreSQL in a throwaway `postgres:17` container. Native runs report the app's RSS, so their memory figures don't compare with the Docker-era `docker stats` numbers.

## Run it

Requirements: Docker with Compose, Node 22, `curl`, `bc`, and `npm ci` done in
the repository (the harness uses `otpauth` from `node_modules`).

```bash
# 1. images for a commit: cl-bench:<sha> and cl-bench:db-<sha>
bench/build-images.sh a430f50                 # repository Dockerfile, unchanged
bench/build-images.sh a430f50 --host-build    # if `npm ci` fails inside Docker (see below)

# 2. a full run: every size, both audit-log variants (about 25 to 30 minutes)
bench/bench.sh a430f50 baseline-a430f50-run1
bench/bench.sh a430f50 baseline-a430f50-run2  # the repeat

# 3. compare runs (any number of result folders, first to last)
node bench/report.mjs bench/results/baseline-a430f50-run1 bench/results/baseline-a430f50-run2
```

Options (environment variables): `BENCH_N` warm samples per read (default 30),
`BENCH_PORT` host port (3201), `BENCH_WORK` scratch folder for worktrees and
fixtures (`/tmp/cl-bench`), and container limits to match a target host:
`BENCH_APP_CPUS`, `BENCH_APP_MEM`, `BENCH_DB_CPUS`, `BENCH_DB_MEM` (for
example `BENCH_APP_CPUS=2 BENCH_APP_MEM=2g`).

`--host-build` runs `npm ci` and `npm run build` on the machine and passes the
output to the same Dockerfile's runtime stage through named build contexts, so
the runtime image (base, environment, user, health check) is the same. It
exists because `npm ci` inside Docker failed in the audit's sandbox and in this
one ("Exit handler never called").

## Fixtures

`bench.sh` makes them on first use, in `$BENCH_WORK/fixtures`:

1. `stack.sh seed` starts a demo stack (`DEMO_MODE=true`), `seed.mjs` claims the
   Campaign Owner over HTTP with a fixed setup token and enrols TOTP, then the
   ledger is exported (`seed.json`; the authenticator secret goes to
   `owner.json`). The stacks share one fixed, throwaway `ENCRYPTION_KEY`, so
   the sealed TOTP secret opens on every stack made from the fixture.
2. `gen.mjs` inflates the export with a fixed-seed generator. Same seed file,
   same output, byte for byte (`*.meta.json` records SHA-256 and counts).

| Fixture | Entries | Directories | Relations | Revisions | Audit events |
|---|---|---|---|---|---|
| e500-short / e500-full | 523 | 114 | 655 | 2,202 | 3 / 20,000 |
| e3000-short / e3000-full | 3,023 | 114 | 3,905 | 12,053 | 3 / 20,000 |
| e10000-short / e10000-full | 10,023 | 114 | 13,005 | 39,431 | 3 / 20,000 |

Entries include duplicate, accented and punctuated names, 15% GM-only pages,
GM-only and archived directories (so Player preview differs from the Owner's
view), child pages, about 10 references per body, 1 to 7 revisions each, and
ten entries (`gen-cap-0` to `gen-cap-9`) at exactly the 30-revision cap so
their next save crosses it. Timestamps count back from 2026-12-01, inside the
default 365-day audit retention until late 2027; regenerate after that.

The seed step itself is not deterministic (the TOTP secret and the seed's own
timestamps are new each time), so counts match across machines but hashes
match only for fixtures made from the same `seed.json`.

## What a run measures

Per size, `bench.sh` uses two fresh stacks:

- **full** (20,000 audit events): three app restarts timed to `/api/ready`,
  app and db memory after start, then `run.mjs` (all reads, writes, sign-in),
  then memory again.
- **short** (3 audit events): writes and sign-in only, so the cost of the
  audit log can be separated from the cost of the ledger's size.

`run.mjs` signs in as the Owner (password, then TOTP) and measures over plain
`node:http` on 127.0.0.1 with `accept-encoding: identity`:

| Case | What |
|---|---|
| Reads | one first request, then `BENCH_N` warm sequential requests: dashboard, campaign layout loader alone (`__data.json`, `x-sveltekit-invalidated=010`), directory page, directory page data alone (`=001`), World page, entry page, entry data alone, editor, Directory Manager, quick search JSON, `/api/health`, and the layout and directory page again in Player preview. Time to first byte and to last byte (median, p95), bytes. |
| Text save | 10 in-page saves (`?/text`) of `gen-200`, alternating two texts so each one changes the page. Rows inserted, updated and deleted per table (`pg_stat_user_tables`). |
| Health during saves | 100 `/api/health` probes idle, then 100 while saves run back to back. |
| Revision cap | one save of a `gen-cap-N` entry not saved before on this stack: rows written when the 31st revision pushes out the oldest. |
| Create entry | 5 new pages in directory `d-gen-5`. |
| Sign-in | 3 password + TOTP sign-ins (one per 30-second step: codes are single use), and the rows the first one wrote. |

Row counts come from `pg_stat_user_tables` deltas. Backends report them when
idle, within 10 seconds, so the runner waits 11 seconds before each reading
and runs nothing else meanwhile.

## Reading the results

- A first request is reported apart from the warm samples.
- Writes change the fixture, so they run after the reads, in a fixed order.
- Text saves by the same person within ten minutes update one revision
  instead of adding one (by design), so the save rows show one revision update.
- Differences between two runs on one host are noise: compare medians, and
  treat p95 at n=30 as indicative. Each summary names the host, Docker,
  PostgreSQL and limits it ran with.
- These numbers are for this host and synthetic data. Real campaign sizes and
  the target host's CPU, memory and storage still need to be recorded (see the
  plan's Phase 0, step 1), and timings on other hardware compared by ratio.

## Files

| File | Purpose |
|---|---|
| `build-images.sh` | images for one commit |
| `compose.bench.yml` | override for `compose.yml`: setup token, demo switch, optional limits |
| `stack.sh` | create, import, restart, measure memory, remove a stack |
| `native.sh` | the same for commits without a `Dockerfile`: app as a plain Node process, PostgreSQL in a container |
| `seed.mjs` | Owner with TOTP on a demo stack |
| `gen.mjs` | deterministic fixtures |
| `run.mjs` | the measurements for one stack |
| `environment.mjs` | commit, images, PostgreSQL, host, limits, fixture hashes |
| `report.mjs` | Markdown tables from result folders |
| `lib.mjs` | HTTP client, form actions, TOTP, statistics, row counts |
