Commit phase1-55c736f: `55c736f`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase1-55c736f | size |
| --- | --- | --- |
| dashboard | 47.9 (80.1) | 567 KB |
| layout only | 16.9 (23.9) | 211 KB |
| directory page | 29.8 (43.4) | 757 KB |
| directory nav page only | 4.9 (8.8) | 22 KB |
| world page | 53.1 (66) | 1.57 MB |
| entry page | 77.1 (96.9) | 949 KB |
| entry nav page only | 52.3 (64.7) | 212 KB |
| editor page | 40.8 (48.9) | 943 KB |
| directory manager | 48 (65.5) | 1.49 MB |
| quick search json | 5.7 (8.6) | 8 KB |
| api health | 0.6 (1.2) | 0 KB |
| layout only player preview | 12.1 (16.2) | 164 KB |
| directory page player preview | 25.7 (34.3) | 598 KB |

| Write | phase1-55c736f | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 220 (284) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 232 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 305 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1341 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 200 / 249 | idle: 1.7 ms median |
| text save, short audit log, median (p95) ms | 183 (224) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 237 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 290 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 809 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 199 / 273 | idle: 1.7 ms median |

| Startup and memory | phase1-55c736f |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.86, 2.97, 2.75 |
| app memory after start | 420.7MiB |
| app memory after the run | 432.9MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase1-55c736f | size |
| --- | --- | --- |
| dashboard | 183 (215) | 1.52 MB |
| layout only | 57.8 (63.6) | 647 KB |
| directory page | 96.5 (110) | 1.92 MB |
| directory nav page only | 12.5 (19.9) | 25 KB |
| world page | 161 (191) | 4.71 MB |
| entry page | 267 (318) | 2.79 MB |
| entry nav page only | 196 (259) | 666 KB |
| editor page | 123 (131) | 2.80 MB |
| directory manager | 141 (191) | 3.20 MB |
| quick search json | 19.2 (26.6) | 8 KB |
| api health | 0.8 (1.4) | 0 KB |
| layout only player preview | 44.6 (87.3) | 493 KB |
| directory page player preview | 70.2 (100) | 1.42 MB |

| Write | phase1-55c736f | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (959) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 816 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 867 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2945 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 743 / 969 | idle: 1.9 ms median |
| text save, short audit log, median (p95) ms | 808 (914) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 713 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 727 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2168 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 680 / 832 | idle: 1.6 ms median |

| Startup and memory | phase1-55c736f |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.73, 6.85, 6.88 |
| app memory after start | 1.503GiB |
| app memory after the run | 1.081GiB |

