Commit all-phases-5fe0690: `5fe0690`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-5fe0690 | size |
| --- | --- | --- |
| dashboard | 43.7 (58.2) | 387 KB |
| layout only | 6 (8.7) | 30 KB |
| directory page | 17 (26.5) | 491 KB |
| directory nav page only | 4.3 (6) | 22 KB |
| world page | 49.9 (92.2) | 1.39 MB |
| entry page | 50.8 (72.4) | 404 KB |
| entry nav page only | 38.5 (57.9) | 11 KB |
| editor page | 24.3 (29.3) | 581 KB |
| directory manager | 38.8 (59.3) | 1.31 MB |
| quick search json | 4.5 (6.4) | 8 KB |
| api health | 0.9 (2.9) | 0 KB |
| layout only player preview | 5.8 (10.8) | 26 KB |
| directory page player preview | 17 (31.5) | 397 KB |

| Write | all-phases-5fe0690 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 6.2 (27.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 4.2 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 16.3 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 56.6 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 2 / 5 | idle: 1.7 ms median |
| text save, short audit log, median (p95) ms | 8.1 (46) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 5.7 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 22.8 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 16 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.7 / 4.5 | idle: 1.9 ms median |

| Startup and memory | all-phases-5fe0690 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.96, 2.93, 2.81 |
| app memory after start | 415.6MiB |
| app memory after the run | 182.8MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-5fe0690 | size |
| --- | --- | --- |
| dashboard | 134 (194) | 920 KB |
| layout only | 16.4 (19.4) | 50 KB |
| directory page | 43.5 (48.3) | 1.06 MB |
| directory nav page only | 10.7 (13.4) | 25 KB |
| world page | 113 (141) | 4.11 MB |
| entry page | 162 (233) | 956 KB |
| entry nav page only | 135 (158) | 12 KB |
| editor page | 77.8 (118) | 1.62 MB |
| directory manager | 91.1 (125) | 2.60 MB |
| quick search json | 15.3 (18.5) | 8 KB |
| api health | 0.8 (1.1) | 0 KB |
| layout only player preview | 16.7 (23.8) | 41 KB |
| directory page player preview | 41 (49.9) | 770 KB |

| Write | all-phases-5fe0690 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 11.7 (57.8) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 17.9 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 82.9 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 69.9 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 5.6 / 15 | idle: 1.5 ms median |
| text save, short audit log, median (p95) ms | 16.7 (102) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 16.1 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 59 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 8.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 4.1 / 10.2 | idle: 1.1 ms median |

| Startup and memory | all-phases-5fe0690 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.77, 6.84, 6.89 |
| app memory after start | 1.147GiB |
| app memory after the run | 457.5MiB |

