Commit baseline-a430f50-run1: `a430f50`, baseline-a430f50-run2: `a430f50`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 500 generated entries (523 entries, 655 relations, 2,202 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | baseline-a430f50-run2 | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 19.7 (32.7) | 18.8 (27.1) | −5% | 206 KB → 206 KB |
| layout only | 12.6 (18.4) | 10.3 (15) | −18% | 57 KB → 57 KB |
| directory page | 31.2 (34.2) | 18.8 (22.5) | −40% | 271 KB → 271 KB |
| directory nav page only | 11 (18.1) | 8.1 (14.4) | −26% | 18 KB → 18 KB |
| world page | 21.2 (29.9) | 18.6 (27.5) | −12% | 362 KB → 362 KB |
| entry page | 32.9 (50.5) | 22.9 (32.4) | −30% | 415 KB → 415 KB |
| entry nav page only | 11.4 (17.2) | 10.8 (15.9) | −5% | 55 KB → 55 KB |
| editor page | 19.9 (22.5) | 16.8 (20.7) | −16% | 267 KB → 267 KB |
| directory manager | 34.3 (43.6) | 28.8 (38.9) | −16% | 858 KB → 858 KB |
| quick search json | 2.1 (2.8) | 2.2 (3.7) | +5% | 8 KB → 8 KB |
| api health | 0.8 (1) | 0.8 (1.2) | +0% | 0 KB → 0 KB |
| layout only player preview | 9.4 (12.8) | 9.3 (14.4) | −1% | 46 KB → 46 KB |
| directory page player preview | 21.2 (28.1) | 17.7 (23.3) | −17% | 238 KB → 238 KB |

| Write | baseline-a430f50-run1 | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 98.1 (113) | 96.1 (125) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 79.1 | 75.5 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 129 | 170 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 785 | 789 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 48.8 / 74.4 | 46.3 / 72.4 | idle: 1.5, 1.1 ms median |
| text save, short audit log, median (p95) ms | 39.7 (63.5) | 36.7 (78.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 51.6 | 43.8 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 79.3 | 85.6 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 123 | 147 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 19.4 / 40.7 | 16.5 / 28.5 | idle: 1.4, 1.8 ms median |

| Startup and memory | baseline-a430f50-run1 | baseline-a430f50-run2 |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 1.27, 1.52, 1.34 | 1.34, 1.25, 1.29 |
| app memory after start | 128.4MiB | 128MiB |
| app memory after the run | 206.2MiB | 192.9MiB |

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | baseline-a430f50-run2 | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 160 (222) | +2% | 567 KB → 567 KB |
| layout only | 120 (171) | 114 (123) | −5% | 211 KB → 211 KB |
| directory page | 220 (250) | 205 (261) | −7% | 757 KB → 757 KB |
| directory nav page only | 89.1 (118) | 87 (114) | −2% | 22 KB → 22 KB |
| world page | 204 (248) | 187 (214) | −9% | 1.57 MB → 1.57 MB |
| entry page | 253 (301) | 248 (279) | −2% | 949 KB → 949 KB |
| entry nav page only | 114 (156) | 110 (199) | −3% | 212 KB → 212 KB |
| editor page | 152 (191) | 150 (203) | −2% | 943 KB → 943 KB |
| directory manager | 211 (238) | 210 (327) | −0% | 1.49 MB → 1.49 MB |
| quick search json | 6.7 (9.7) | 4.6 (9.1) | −31% | 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.8 (1) | −11% | 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 95.2 (137) | +6% | 164 KB → 164 KB |
| directory page player preview | 153 (172) | 170 (209) | +11% | 598 KB → 598 KB |

| Write | baseline-a430f50-run1 | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 222 (277) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 249 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 293 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 1310 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 203 / 256 | idle: 1.2, 1.7 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 188 (225) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 198 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 253 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 659 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 180 / 227 | idle: 1.2, 1.7 ms median |

| Startup and memory | baseline-a430f50-run1 | baseline-a430f50-run2 |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.78, 2.58, 2.70 |
| app memory after start | 397.2MiB | 421.8MiB |
| app memory after the run | 482.1MiB | 492.8MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | baseline-a430f50-run2 | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 1077 (1233) | 1102 (1264) | +2% | 1.52 MB → 1.52 MB |
| layout only | 966 (1067) | 1106 (1269) | +14% | 647 KB → 647 KB |
| directory page | 1376 (1707) | 1350 (1511) | −2% | 1.92 MB → 1.92 MB |
| directory nav page only | 439 (630) | 409 (452) | −7% | 25 KB → 25 KB |
| world page | 1308 (1865) | 1242 (1390) | −5% | 4.71 MB → 4.71 MB |
| entry page | 1964 (2181) | 1860 (2191) | −5% | 2.79 MB → 2.79 MB |
| entry nav page only | 981 (1257) | 893 (1193) | −9% | 666 KB → 666 KB |
| editor page | 1148 (1354) | 983 (1082) | −14% | 2.80 MB → 2.80 MB |
| directory manager | 1207 (1448) | 1386 (1646) | +15% | 3.20 MB → 3.20 MB |
| quick search json | 14.1 (16.1) | 17.5 (28.9) | +24% | 8 KB → 8 KB |
| api health | 0.6 (0.9) | 0.9 (1.2) | +50% | 0 KB → 0 KB |
| layout only player preview | 728 (780) | 733 (796) | +1% | 493 KB → 493 KB |
| directory page player preview | 1037 (1144) | 1076 (1227) | +4% | 1.42 MB → 1.42 MB |

| Write | baseline-a430f50-run1 | baseline-a430f50-run2 | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (902) | 799 (966) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 781 | 739 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 900 | 911 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2473 | 2809 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 755 / 975 | 717 / 912 | idle: 1.6, 1.7 ms median |
| text save, short audit log, median (p95) ms | 746 (870) | 785 (851) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 709 | 733 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 835 | 897 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2137 | 2099 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 691 / 856 | 659 / 790 | idle: 1.4, 1.4 ms median |

| Startup and memory | baseline-a430f50-run1 | baseline-a430f50-run2 |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 6.82, 6.59, 6.41 | 7.24, 7.51, 6.67 |
| app memory after start | 1.495GiB | 1.5GiB |
| app memory after the run | 1.555GiB | 1.387GiB |

