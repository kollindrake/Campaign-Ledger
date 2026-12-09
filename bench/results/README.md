# Benchmark results

Made with `bench/bench.sh` on one sandbox host (4 vCPU Xeon 2.3 GHz, 15.7 GiB, Docker, PostgreSQL 17, Node 22, no container limits; each run's `environment.json` has the details). Compare medians; run-to-run noise on this host is about ±10% (`baseline-a430f50-compare.md`).

| Run | Commit | What | Sizes |
|---|---|---|---|
| `baseline-a430f50-run1`, `-run2` | `a430f50` | `main` before the plan | 500, 3,000, 10,000 |
| `phase1-55c736f` | `55c736f` | Phase 1 before the backlink cache | 3,000, 10,000 |
| `phase1-721316c` | `721316c` | Phase 1 final | 3,000 |
| `phase2-fde9ebc` | `fde9ebc` | Phase 2 | 3,000 |
| `phase3-13cf72f` | `13cf72f` | Phases 2 + 3 | 3,000, 10,000 |
| `phase4-e1d1212` | `e1d1212` | Phases 1 + 4 | 3,000, 10,000 |
| `phase5-edabcb5` | `edabcb5` | Phases 2 + 3 + 5 | 3,000, 10,000 |
| `all-phases-6ad3885` | `6ad3885` | every phase, before the Phase 3 fast path | 3,000, 10,000 |
| `all-phases-5fe0690` | `5fe0690` | every phase, before the Phase 1 backlink cache | 3,000, 10,000 |
| `all-phases-2565e02` | `2565e02` | every phase, final (Phases 1–5 merged together) | 3,000, 10,000 |

`*-compare.md` are `bench/report.mjs` comparisons against `baseline-a430f50-run1`. Phase commits after the final runs changed documentation only.
