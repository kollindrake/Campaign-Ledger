Commit main-34b479a: `34b479a`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-34b479a | size |
| --- | --- | --- |
| dashboard | 16.7 (18.8) | 611 KB |
| layout only | 4.5 (6.1) | 30 KB |
| directory page | 18.4 (20.3) | 724 KB |
| directory nav page only | 3.4 (5) | 22 KB |
| world page | 35.1 (39.6) | 1.62 MB |
| entry page | 22.9 (25.3) | 638 KB |
| entry nav page only | 8.5 (11.9) | 11 KB |
| editor page | 24.4 (26.4) | 805 KB |
| directory manager | 34.7 (37.8) | 1.53 MB |
| quick search json | 3.3 (6.8) | 8 KB |
| api health | 0.4 (0.5) | 0 KB |
| layout only player preview | 4 (5.2) | 26 KB |
| directory page player preview | 11.4 (13.7) | 426 KB |

| Write | main-34b479a | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 4.3 (19.1) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 5.9 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 21.7 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 31.6 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.2 / 2.8 | idle: 0.8 ms median |
| text save, short audit log, median (p95) ms | 6.1 (29) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 7.1 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 18 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 11.8 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.1 / 2.8 | idle: 0.7 ms median |

| Startup and memory | main-34b479a |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.29, 2.28, 2.17 |
| app memory after start | – |
| app memory after the run | – |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-34b479a | size |
| --- | --- | --- |
| dashboard | 44.2 (80.2) | 1.60 MB |
| layout only | 12.3 (19) | 50 KB |
| directory page | 46.7 (54.2) | 1.74 MB |
| directory nav page only | 9.6 (13.1) | 25 KB |
| world page | 104 (123) | 4.78 MB |
| entry page | 69.5 (79.1) | 1.64 MB |
| entry nav page only | 30.7 (34.1) | 12 KB |
| editor page | 64.7 (115) | 2.29 MB |
| directory manager | 83.2 (93.2) | 3.28 MB |
| quick search json | 11.6 (12.7) | 8 KB |
| api health | 0.4 (0.5) | 0 KB |
| layout only player preview | 14.5 (17) | 41 KB |
| directory page player preview | 34.4 (37.1) | 847 KB |

| Write | main-34b479a | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 10.9 (55.1) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 11.4 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 55.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 34.8 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 2.8 / 13.3 | idle: 0.8 ms median |
| text save, short audit log, median (p95) ms | 15.9 (84.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 12.1 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 54.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 8.3 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 5.5 / 7.8 | idle: 0.7 ms median |

| Startup and memory | main-34b479a |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.10, 6.01, 5.88 |
| app memory after start | – |
| app memory after the run | – |

