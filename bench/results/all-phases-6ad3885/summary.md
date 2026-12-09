Commit all-phases-6ad3885: `6ad3885`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-6ad3885 | size |
| --- | --- | --- |
| dashboard | 42.2 (52.4) | 387 KB |
| layout only | 5.2 (7.4) | 30 KB |
| directory page | 16.3 (20.6) | 491 KB |
| directory nav page only | 3.9 (5.4) | 22 KB |
| world page | 38.5 (55.9) | 1.39 MB |
| entry page | 49.7 (71.7) | 404 KB |
| entry nav page only | 37.7 (58.8) | 11 KB |
| editor page | 25.1 (27.1) | 581 KB |
| directory manager | 38.1 (71) | 1.31 MB |
| quick search json | 4.6 (7) | 8 KB |
| api health | 0.6 (0.9) | 0 KB |
| layout only player preview | 5.3 (9.7) | 26 KB |
| directory page player preview | 14.6 (18.1) | 397 KB |

| Write | all-phases-6ad3885 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 15.6 (28.2) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 8.3 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 21.5 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 58.5 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 8.2 / 13.6 | idle: 1.6 ms median |
| text save, short audit log, median (p95) ms | 16.5 (44.6) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 8 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 20.5 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 10.6 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 8.1 / 15.5 | idle: 1.7 ms median |

| Startup and memory | all-phases-6ad3885 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.97, 2.88, 2.90 |
| app memory after start | 412.8MiB |
| app memory after the run | 183.1MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | all-phases-6ad3885 | size |
| --- | --- | --- |
| dashboard | 138 (176) | 920 KB |
| layout only | 16.7 (24.3) | 50 KB |
| directory page | 46.5 (51) | 1.06 MB |
| directory nav page only | 10.6 (18.1) | 25 KB |
| world page | 111 (128) | 4.11 MB |
| entry page | 161 (206) | 956 KB |
| entry nav page only | 137 (197) | 12 KB |
| editor page | 79.6 (101) | 1.62 MB |
| directory manager | 98.3 (139) | 2.60 MB |
| quick search json | 15.6 (18.9) | 8 KB |
| api health | 0.8 (1.5) | 0 KB |
| layout only player preview | 16.8 (20.5) | 41 KB |
| directory page player preview | 39 (42.7) | 770 KB |

| Write | all-phases-6ad3885 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 56.4 (92.9) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 17.6 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 63 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 56 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 33.3 / 50.9 | idle: 1.4 ms median |
| text save, short audit log, median (p95) ms | 60.3 (98.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 21 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 61.3 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 8.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 33.5 / 58.4 | idle: 1.5 ms median |

| Startup and memory | all-phases-6ad3885 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 7.13, 7.21, 7.02 |
| app memory after start | 1.147GiB |
| app memory after the run | 436MiB |

