Commit tuning-f06ab8c: `f06ab8c`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | tuning-f06ab8c | size |
| --- | --- | --- |
| dashboard | 8.5 (13.2) | 253 KB |
| layout only | 3.3 (4.1) | 30 KB |
| directory page | 8.1 (9.8) | 346 KB |
| directory nav page only | 1.8 (2.4) | 22 KB |
| world page | 8.7 (10.4) | 376 KB |
| entry page | 7.6 (8.8) | 271 KB |
| entry nav page only | 2.5 (3.5) | 11 KB |
| editor page | 8.5 (9.9) | 271 KB |
| directory manager | 12.7 (14.5) | 681 KB |
| quick search json | 3.5 (5.5) | 8 KB |
| api health | 0.5 (0.7) | 0 KB |
| layout only player preview | 3.3 (4.3) | 26 KB |
| directory page player preview | 8.5 (9.8) | 281 KB |

| Write | tuning-f06ab8c | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 5.2 (20) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 4.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 21.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 48.2 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.5 / 3 | idle: 0.7 ms median |
| text save, short audit log, median (p95) ms | 5.6 (28.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 5.9 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 21.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 12.2 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.5 / 2.8 | idle: 0.7 ms median |

| Startup and memory | tuning-f06ab8c |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.15, 2.15, 2.16 |
| app memory after start | – |
| app memory after the run | – |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | tuning-f06ab8c | size |
| --- | --- | --- |
| dashboard | 18.5 (22) | 275 KB |
| layout only | 8.2 (10.4) | 50 KB |
| directory page | 15.5 (18.3) | 400 KB |
| directory nav page only | 3.2 (5.4) | 25 KB |
| world page | 16.6 (18.1) | 527 KB |
| entry page | 15.2 (17.2) | 312 KB |
| entry nav page only | 5.4 (7.2) | 12 KB |
| editor page | 17.9 (19.4) | 387 KB |
| directory manager | 22.2 (35.1) | 704 KB |
| quick search json | 11.2 (13.3) | 8 KB |
| api health | 0.4 (0.6) | 0 KB |
| layout only player preview | 9.5 (11.4) | 41 KB |
| directory page player preview | 16.1 (18.1) | 330 KB |

| Write | tuning-f06ab8c | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 12.1 (51.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 9.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 51.1 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 48.1 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 4.6 / 9.8 | idle: 0.6 ms median |
| text save, short audit log, median (p95) ms | 14.5 (76) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 10.1 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 56 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 10.9 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 2 / 10.1 | idle: 0.7 ms median |

| Startup and memory | tuning-f06ab8c |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 5.80, 5.78, 5.75 |
| app memory after start | – |
| app memory after the run | – |

