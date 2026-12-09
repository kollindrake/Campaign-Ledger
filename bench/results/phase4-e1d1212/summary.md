Commit phase4-e1d1212: `e1d1212`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase4-e1d1212 | size |
| --- | --- | --- |
| dashboard | 19 (26.4) | 387 KB |
| layout only | 6.5 (8.7) | 30 KB |
| directory page | 16.5 (24) | 491 KB |
| directory nav page only | 3.7 (5.4) | 22 KB |
| world page | 37.4 (46.4) | 1.39 MB |
| entry page | 20.8 (26.3) | 404 KB |
| entry nav page only | 9.9 (11.9) | 11 KB |
| editor page | 23.2 (31.3) | 581 KB |
| directory manager | 38.6 (50.7) | 1.31 MB |
| quick search json | 4.5 (10.7) | 8 KB |
| api health | 0.9 (1.3) | 0 KB |
| layout only player preview | 8.1 (10.4) | 26 KB |
| directory page player preview | 16.7 (24.7) | 397 KB |

| Write | phase4-e1d1212 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 238 (301) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 267 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 345 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1335 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 221 / 274 | idle: 1.1 ms median |
| text save, short audit log, median (p95) ms | 195 (296) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 209 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 313 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 642 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 183 / 231 | idle: 1.9 ms median |

| Startup and memory | phase4-e1d1212 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 3.00, 2.94, 2.96 |
| app memory after start | 421.1MiB |
| app memory after the run | 450.8MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase4-e1d1212 | size |
| --- | --- | --- |
| dashboard | 42.2 (63.5) | 920 KB |
| layout only | 16.7 (21.5) | 50 KB |
| directory page | 49.4 (63.3) | 1.06 MB |
| directory nav page only | 13.4 (18.8) | 25 KB |
| world page | 134 (177) | 4.11 MB |
| entry page | 85.1 (95.5) | 956 KB |
| entry nav page only | 53.1 (79.2) | 12 KB |
| editor page | 81.6 (93.7) | 1.62 MB |
| directory manager | 108 (143) | 2.60 MB |
| quick search json | 17.3 (25.8) | 8 KB |
| api health | 0.7 (1) | 0 KB |
| layout only player preview | 14.4 (18) | 41 KB |
| directory page player preview | 43.2 (52.2) | 770 KB |

| Write | phase4-e1d1212 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 775 (980) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 793 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 982 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2833 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 706 / 888 | idle: 1.4 ms median |
| text save, short audit log, median (p95) ms | 721 (827) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 766 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 771 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2162 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 703 / 824 | idle: 1.4 ms median |

| Startup and memory | phase4-e1d1212 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.49, 6.73, 6.66 |
| app memory after start | 1.513GiB |
| app memory after the run | 1.077GiB |

