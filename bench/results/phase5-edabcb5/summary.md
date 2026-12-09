Commit phase5-edabcb5: `edabcb5`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase5-edabcb5 | size |
| --- | --- | --- |
| dashboard | 153 (195) | 567 KB |
| layout only | 125 (139) | 211 KB |
| directory page | 207 (257) | 757 KB |
| directory nav page only | 87.1 (113) | 22 KB |
| world page | 190 (212) | 1.57 MB |
| entry page | 246 (343) | 949 KB |
| entry nav page only | 107 (128) | 212 KB |
| editor page | 139 (176) | 943 KB |
| directory manager | 185 (214) | 1.49 MB |
| quick search json | 4.7 (8) | 8 KB |
| api health | 0.8 (1.2) | 0 KB |
| layout only player preview | 91.5 (133) | 164 KB |
| directory page player preview | 160 (177) | 598 KB |

| Write | phase5-edabcb5 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 5.7 (29.3) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 9.5 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 22.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 54.4 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.7 / 4.6 | idle: 1.4 ms median |
| text save, short audit log, median (p95) ms | 6.1 (40.4) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 8.8 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 20.9 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 10.2 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.2 / 4.4 | idle: 1.4 ms median |

| Startup and memory | phase5-edabcb5 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.70, 2.81, 2.93 |
| app memory after start | 407.1MiB |
| app memory after the run | 229.1MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase5-edabcb5 | size |
| --- | --- | --- |
| dashboard | 1069 (1239) | 1.52 MB |
| layout only | 910 (1007) | 647 KB |
| directory page | 1345 (1503) | 1.92 MB |
| directory nav page only | 396 (462) | 25 KB |
| world page | 1258 (1505) | 4.71 MB |
| entry page | 1975 (2174) | 2.79 MB |
| entry nav page only | 870 (1060) | 666 KB |
| editor page | 1025 (1159) | 2.80 MB |
| directory manager | 1214 (1403) | 3.20 MB |
| quick search json | 14.9 (21.1) | 8 KB |
| api health | 0.7 (1) | 0 KB |
| layout only player preview | 719 (782) | 493 KB |
| directory page player preview | 1030 (1187) | 1.42 MB |

| Write | phase5-edabcb5 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 15 (64.3) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 15.8 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 60.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 60.5 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 6.3 / 16 | idle: 1.6 ms median |
| text save, short audit log, median (p95) ms | 17.8 (105) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 11.2 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 58.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 13.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 6.1 / 16.5 | idle: 1.3 ms median |

| Startup and memory | phase5-edabcb5 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.78, 6.61, 6.47 |
| app memory after start | 1.145GiB |
| app memory after the run | 580MiB |

