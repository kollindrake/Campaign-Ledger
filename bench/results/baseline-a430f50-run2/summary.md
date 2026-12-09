Commit baseline-a430f50-run2: `a430f50`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 500 generated entries (523 entries, 655 relations, 2,202 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run2 | size |
| --- | --- | --- |
| dashboard | 18.8 (27.1) | 206 KB |
| layout only | 10.3 (15) | 57 KB |
| directory page | 18.8 (22.5) | 271 KB |
| directory nav page only | 8.1 (14.4) | 18 KB |
| world page | 18.6 (27.5) | 362 KB |
| entry page | 22.9 (32.4) | 415 KB |
| entry nav page only | 10.8 (15.9) | 55 KB |
| editor page | 16.8 (20.7) | 267 KB |
| directory manager | 28.8 (38.9) | 858 KB |
| quick search json | 2.2 (3.7) | 8 KB |
| api health | 0.8 (1.2) | 0 KB |
| layout only player preview | 9.3 (14.4) | 46 KB |
| directory page player preview | 17.7 (23.3) | 238 KB |

| Write | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 96.1 (125) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 75.5 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 170 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 789 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 46.3 / 72.4 | idle: 1.1 ms median |
| text save, short audit log, median (p95) ms | 36.7 (78.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 43.8 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 85.6 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 147 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 16.5 / 28.5 | idle: 1.8 ms median |

| Startup and memory | baseline-a430f50-run2 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 1.34, 1.25, 1.29 |
| app memory after start | 128MiB |
| app memory after the run | 192.9MiB |

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run2 | size |
| --- | --- | --- |
| dashboard | 160 (222) | 567 KB |
| layout only | 114 (123) | 211 KB |
| directory page | 205 (261) | 757 KB |
| directory nav page only | 87 (114) | 22 KB |
| world page | 187 (214) | 1.57 MB |
| entry page | 248 (279) | 949 KB |
| entry nav page only | 110 (199) | 212 KB |
| editor page | 150 (203) | 943 KB |
| directory manager | 210 (327) | 1.49 MB |
| quick search json | 4.6 (9.1) | 8 KB |
| api health | 0.8 (1) | 0 KB |
| layout only player preview | 95.2 (137) | 164 KB |
| directory page player preview | 170 (209) | 598 KB |

| Write | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 222 (277) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 249 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 293 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1310 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 256 | idle: 1.7 ms median |
| text save, short audit log, median (p95) ms | 188 (225) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 198 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 253 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 659 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 180 / 227 | idle: 1.7 ms median |

| Startup and memory | baseline-a430f50-run2 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.78, 2.58, 2.70 |
| app memory after start | 421.8MiB |
| app memory after the run | 492.8MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run2 | size |
| --- | --- | --- |
| dashboard | 1102 (1264) | 1.52 MB |
| layout only | 1106 (1269) | 647 KB |
| directory page | 1350 (1511) | 1.92 MB |
| directory nav page only | 409 (452) | 25 KB |
| world page | 1242 (1390) | 4.71 MB |
| entry page | 1860 (2191) | 2.79 MB |
| entry nav page only | 893 (1193) | 666 KB |
| editor page | 983 (1082) | 2.80 MB |
| directory manager | 1386 (1646) | 3.20 MB |
| quick search json | 17.5 (28.9) | 8 KB |
| api health | 0.9 (1.2) | 0 KB |
| layout only player preview | 733 (796) | 493 KB |
| directory page player preview | 1076 (1227) | 1.42 MB |

| Write | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 799 (966) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 739 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 911 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2809 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 717 / 912 | idle: 1.7 ms median |
| text save, short audit log, median (p95) ms | 785 (851) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 733 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 897 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2099 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 659 / 790 | idle: 1.4 ms median |

| Startup and memory | baseline-a430f50-run2 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 7.24, 7.51, 6.67 |
| app memory after start | 1.5GiB |
| app memory after the run | 1.387GiB |

