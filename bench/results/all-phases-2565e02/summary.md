Commit all-phases-2565e02: `2565e02`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-2565e02 | size |
| --- | --- | --- |
| dashboard | 14.1 (17.6) | 387 KB |
| layout only | 4.6 (7.2) | 30 KB |
| directory page | 15.4 (17) | 491 KB |
| directory nav page only | 3.8 (5.6) | 22 KB |
| world page | 37.3 (43.9) | 1.39 MB |
| entry page | 19.1 (28.5) | 404 KB |
| entry nav page only | 9.9 (14.3) | 11 KB |
| editor page | 23.2 (26.7) | 581 KB |
| directory manager | 34.1 (52) | 1.31 MB |
| quick search json | 4.7 (8.4) | 8 KB |
| api health | 0.6 (0.9) | 0 KB |
| layout only player preview | 5.3 (7.8) | 26 KB |
| directory page player preview | 14.4 (19.5) | 397 KB |

| Write | all-phases-2565e02 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 8.7 (40.7) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 5.8 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 25.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 56.7 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.6 / 5.8 | idle: 1.3 ms median |
| text save, short audit log, median (p95) ms | 7.9 (58.4) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 7 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 22.8 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 11.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.7 / 4.8 | idle: 1.4 ms median |

| Startup and memory | all-phases-2565e02 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.90, 3.10, 2.83 |
| app memory after start | 397.7MiB |
| app memory after the run | 178.9MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-2565e02 | size |
| --- | --- | --- |
| dashboard | 45.8 (75.5) | 920 KB |
| layout only | 18.3 (27.5) | 50 KB |
| directory page | 47.5 (78) | 1.06 MB |
| directory nav page only | 11 (13.9) | 25 KB |
| world page | 119 (132) | 4.11 MB |
| entry page | 83.1 (127) | 956 KB |
| entry nav page only | 44.6 (54.8) | 12 KB |
| editor page | 76.7 (120) | 1.62 MB |
| directory manager | 93.7 (138) | 2.60 MB |
| quick search json | 16.4 (25) | 8 KB |
| api health | 0.9 (3.2) | 0 KB |
| layout only player preview | 16.7 (24.6) | 41 KB |
| directory page player preview | 40.7 (54.3) | 770 KB |

| Write | all-phases-2565e02 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 11.8 (55.5) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 17.8 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 78.8 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 61.6 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 5 / 15 | idle: 1.2 ms median |
| text save, short audit log, median (p95) ms | 18.9 (241) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 13.9 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 64.3 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 11.2 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 5.9 / 12.7 | idle: 1.2 ms median |

| Startup and memory | all-phases-2565e02 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 7.17, 6.98, 7.02 |
| app memory after start | 1.157GiB |
| app memory after the run | 451.6MiB |

