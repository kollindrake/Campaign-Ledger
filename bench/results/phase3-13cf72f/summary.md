Commit phase3-13cf72f: `13cf72f`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase3-13cf72f | size |
| --- | --- | --- |
| dashboard | 157 (208) | 567 KB |
| layout only | 113 (125) | 211 KB |
| directory page | 207 (238) | 757 KB |
| directory nav page only | 87.9 (113) | 22 KB |
| world page | 190 (231) | 1.57 MB |
| entry page | 233 (278) | 949 KB |
| entry nav page only | 110 (147) | 212 KB |
| editor page | 134 (179) | 943 KB |
| directory manager | 180 (209) | 1.49 MB |
| quick search json | 4 (6) | 8 KB |
| api health | 0.6 (0.7) | 0 KB |
| layout only player preview | 85.3 (91) | 164 KB |
| directory page player preview | 156 (190) | 598 KB |

| Write | phase3-13cf72f | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 5.5 (34.9) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 6.6 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 27.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 56.7 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.5 / 4.3 | idle: 1.1 ms median |
| text save, short audit log, median (p95) ms | 8.9 (46.2) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 5.4 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 21.1 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 14.2 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.5 / 3.6 | idle: 1.3 ms median |

| Startup and memory | phase3-13cf72f |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.59, 2.67, 2.69 |
| app memory after start | 389.4MiB |
| app memory after the run | 309.7MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase3-13cf72f | size |
| --- | --- | --- |
| dashboard | 1174 (1316) | 1.52 MB |
| layout only | 1012 (1126) | 647 KB |
| directory page | 1605 (1971) | 1.92 MB |
| directory nav page only | 356 (399) | 25 KB |
| world page | 1367 (1474) | 4.71 MB |
| entry page | 2014 (2231) | 2.79 MB |
| entry nav page only | 938 (1104) | 666 KB |
| editor page | 1115 (1245) | 2.80 MB |
| directory manager | 1310 (1445) | 3.20 MB |
| quick search json | 14.4 (27.8) | 8 KB |
| api health | 0.6 (0.9) | 0 KB |
| layout only player preview | 765 (895) | 493 KB |
| directory page player preview | 1078 (1200) | 1.42 MB |

| Write | phase3-13cf72f | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 13.4 (66.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 17.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 68.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 50.2 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 5.2 / 13.7 | idle: 1.3 ms median |
| text save, short audit log, median (p95) ms | 19.1 (116) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 15.3 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 64.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 9.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 5.8 / 14.4 | idle: 1.8 ms median |

| Startup and memory | phase3-13cf72f |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 7.49, 9.12, 9.14 |
| app memory after start | 1.326GiB |
| app memory after the run | 969.4MiB |

