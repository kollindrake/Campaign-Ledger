Commit main-32a6221: `32a6221`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 500 generated entries (523 entries, 655 relations, 2,202 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-32a6221 | size |
| --- | --- | --- |
| dashboard | 4.9 (8.1) | 188 KB |
| layout only | 1.7 (2.8) | 21 KB |
| directory page | 5.4 (6.9) | 226 KB |
| directory nav page only | 1.3 (1.6) | 18 KB |
| world page | 8.5 (9.4) | 320 KB |
| entry page | 7.1 (8.7) | 322 KB |
| entry nav page only | 1.5 (2.5) | 16 KB |
| editor page | 4.4 (4.9) | 175 KB |
| directory manager | 8.2 (10.2) | 619 KB |
| quick search json | 1.4 (2) | 8 KB |
| api health | 0.5 (0.6) | 0 KB |
| layout only player preview | 1.8 (2.6) | 19 KB |
| directory page player preview | 5.1 (6.8) | 180 KB |

| Write | main-32a6221 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 4.4 (12.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 5.5 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 7.7 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 33 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1 / 2.5 | idle: 0.9 ms median |
| text save, short audit log, median (p95) ms | 3.9 (19) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 3.3 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 8.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 10.9 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 0.8 / 1.7 | idle: 0.8 ms median |

| Startup and memory | main-32a6221 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 1.00, 0.88, 0.88 |
| app memory after start | – |
| app memory after the run | – |

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-32a6221 | size |
| --- | --- | --- |
| dashboard | 9.4 (14.3) | 254 KB |
| layout only | 3 (3.9) | 30 KB |
| directory page | 12.8 (15.5) | 324 KB |
| directory nav page only | 2 (3) | 22 KB |
| world page | 8.2 (12.6) | 376 KB |
| entry page | 7.8 (9.2) | 272 KB |
| entry nav page only | 2.8 (3.4) | 11 KB |
| editor page | 8.3 (9.7) | 274 KB |
| directory manager | 11.2 (13.3) | 685 KB |
| quick search json | 3.5 (5) | 8 KB |
| api health | 0.5 (0.7) | 0 KB |
| layout only player preview | 3.4 (4.3) | 26 KB |
| directory page player preview | 10.7 (14.1) | 259 KB |

| Write | main-32a6221 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 5.6 (24.2) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 6.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 22 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 29.5 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.2 / 3.5 | idle: 0.9 ms median |
| text save, short audit log, median (p95) ms | 9.2 (38.5) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 7 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 24.3 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 16.9 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.3 / 4.4 | idle: 1.7 ms median |

| Startup and memory | main-32a6221 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.38, 2.27, 2.27 |
| app memory after start | – |
| app memory after the run | – |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-32a6221 | size |
| --- | --- | --- |
| dashboard | 27.7 (32.9) | 276 KB |
| layout only | 10.7 (16.4) | 50 KB |
| directory page | 26.1 (30) | 361 KB |
| directory nav page only | 3.9 (8.1) | 25 KB |
| world page | 22.7 (26.8) | 529 KB |
| entry page | 21.8 (25.9) | 311 KB |
| entry nav page only | 5.4 (9.3) | 12 KB |
| editor page | 23.9 (30.3) | 390 KB |
| directory manager | 28.9 (49.6) | 707 KB |
| quick search json | 13.9 (16.6) | 8 KB |
| api health | 0.4 (0.6) | 0 KB |
| layout only player preview | 11.6 (14.2) | 42 KB |
| directory page player preview | 27 (29) | 291 KB |

| Write | main-32a6221 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 14.1 (56.9) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 13.9 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 60 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 48.1 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 7.3 / 11.2 | idle: 1.3 ms median |
| text save, short audit log, median (p95) ms | 15 (77.6) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 13.7 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 68.7 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 11.4 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 8.3 / 14.4 | idle: 0.8 ms median |

| Startup and memory | main-32a6221 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.63, 7.05, 6.74 |
| app memory after start | – |
| app memory after the run | – |

