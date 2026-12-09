Commit baseline-a430f50-run1: `a430f50`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 500 generated entries (523 entries, 655 relations, 2,202 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | size |
| --- | --- | --- |
| dashboard | 19.7 (32.7) | 206 KB |
| layout only | 12.6 (18.4) | 57 KB |
| directory page | 31.2 (34.2) | 271 KB |
| directory nav page only | 11 (18.1) | 18 KB |
| world page | 21.2 (29.9) | 362 KB |
| entry page | 32.9 (50.5) | 415 KB |
| entry nav page only | 11.4 (17.2) | 55 KB |
| editor page | 19.9 (22.5) | 267 KB |
| directory manager | 34.3 (43.6) | 858 KB |
| quick search json | 2.1 (2.8) | 8 KB |
| api health | 0.8 (1) | 0 KB |
| layout only player preview | 9.4 (12.8) | 46 KB |
| directory page player preview | 21.2 (28.1) | 238 KB |

| Write | baseline-a430f50-run1 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 98.1 (113) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 79.1 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 129 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 785 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 48.8 / 74.4 | idle: 1.5 ms median |
| text save, short audit log, median (p95) ms | 39.7 (63.5) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 51.6 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 79.3 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 123 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 19.4 / 40.7 | idle: 1.4 ms median |

| Startup and memory | baseline-a430f50-run1 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 1.27, 1.52, 1.34 |
| app memory after start | 128.4MiB |
| app memory after the run | 206.2MiB |

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | size |
| --- | --- | --- |
| dashboard | 158 (188) | 567 KB |
| layout only | 120 (171) | 211 KB |
| directory page | 220 (250) | 757 KB |
| directory nav page only | 89.1 (118) | 22 KB |
| world page | 204 (248) | 1.57 MB |
| entry page | 253 (301) | 949 KB |
| entry nav page only | 114 (156) | 212 KB |
| editor page | 152 (191) | 943 KB |
| directory manager | 211 (238) | 1.49 MB |
| quick search json | 6.7 (9.7) | 8 KB |
| api health | 0.9 (1.2) | 0 KB |
| layout only player preview | 89.6 (136) | 164 KB |
| directory page player preview | 153 (172) | 598 KB |

| Write | baseline-a430f50-run1 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | idle: 1.2 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | idle: 1.2 ms median |

| Startup and memory | baseline-a430f50-run1 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 |
| app memory after start | 397.2MiB |
| app memory after the run | 482.1MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | size |
| --- | --- | --- |
| dashboard | 1077 (1233) | 1.52 MB |
| layout only | 966 (1067) | 647 KB |
| directory page | 1376 (1707) | 1.92 MB |
| directory nav page only | 439 (630) | 25 KB |
| world page | 1308 (1865) | 4.71 MB |
| entry page | 1964 (2181) | 2.79 MB |
| entry nav page only | 981 (1257) | 666 KB |
| editor page | 1148 (1354) | 2.80 MB |
| directory manager | 1207 (1448) | 3.20 MB |
| quick search json | 14.1 (16.1) | 8 KB |
| api health | 0.6 (0.9) | 0 KB |
| layout only player preview | 728 (780) | 493 KB |
| directory page player preview | 1037 (1144) | 1.42 MB |

| Write | baseline-a430f50-run1 | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (902) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 781 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 900 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2473 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 755 / 975 | idle: 1.6 ms median |
| text save, short audit log, median (p95) ms | 746 (870) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 709 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 835 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2137 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 691 / 856 | idle: 1.4 ms median |

| Startup and memory | baseline-a430f50-run1 |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 6.82, 6.59, 6.41 |
| app memory after start | 1.495GiB |
| app memory after the run | 1.555GiB |

