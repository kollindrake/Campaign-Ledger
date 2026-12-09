Commit baseline-a430f50-run1: `a430f50`, phase3-13cf72f: `13cf72f`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase3-13cf72f | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 157 (208) | −1% | 567 KB → 567 KB |
| layout only | 120 (171) | 113 (125) | −6% | 211 KB → 211 KB |
| directory page | 220 (250) | 207 (238) | −6% | 757 KB → 757 KB |
| directory nav page only | 89.1 (118) | 87.9 (113) | −1% | 22 KB → 22 KB |
| world page | 204 (248) | 190 (231) | −7% | 1.57 MB → 1.57 MB |
| entry page | 253 (301) | 233 (278) | −8% | 949 KB → 949 KB |
| entry nav page only | 114 (156) | 110 (147) | −3% | 212 KB → 212 KB |
| editor page | 152 (191) | 134 (179) | −12% | 943 KB → 943 KB |
| directory manager | 211 (238) | 180 (209) | −15% | 1.49 MB → 1.49 MB |
| quick search json | 6.7 (9.7) | 4 (6) | −40% | 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.6 (0.7) | −33% | 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 85.3 (91) | −5% | 164 KB → 164 KB |
| directory page player preview | 153 (172) | 156 (190) | +2% | 598 KB → 598 KB |

| Write | baseline-a430f50-run1 | phase3-13cf72f | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 5.5 (34.9) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 6.6 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 27.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 56.7 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 1.5 / 4.3 | idle: 1.2, 1.1 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 8.9 (46.2) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 5.4 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 21.1 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 14.2 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 1.5 / 3.6 | idle: 1.2, 1.3 ms median |

| Startup and memory | baseline-a430f50-run1 | phase3-13cf72f |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.59, 2.67, 2.69 |
| app memory after start | 397.2MiB | 389.4MiB |
| app memory after the run | 482.1MiB | 309.7MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase3-13cf72f | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 1077 (1233) | 1174 (1316) | +9% | 1.52 MB → 1.52 MB |
| layout only | 966 (1067) | 1012 (1126) | +5% | 647 KB → 647 KB |
| directory page | 1376 (1707) | 1605 (1971) | +17% | 1.92 MB → 1.92 MB |
| directory nav page only | 439 (630) | 356 (399) | −19% | 25 KB → 25 KB |
| world page | 1308 (1865) | 1367 (1474) | +5% | 4.71 MB → 4.71 MB |
| entry page | 1964 (2181) | 2014 (2231) | +3% | 2.79 MB → 2.79 MB |
| entry nav page only | 981 (1257) | 938 (1104) | −4% | 666 KB → 666 KB |
| editor page | 1148 (1354) | 1115 (1245) | −3% | 2.80 MB → 2.80 MB |
| directory manager | 1207 (1448) | 1310 (1445) | +9% | 3.20 MB → 3.20 MB |
| quick search json | 14.1 (16.1) | 14.4 (27.8) | +2% | 8 KB → 8 KB |
| api health | 0.6 (0.9) | 0.6 (0.9) | +0% | 0 KB → 0 KB |
| layout only player preview | 728 (780) | 765 (895) | +5% | 493 KB → 493 KB |
| directory page player preview | 1037 (1144) | 1078 (1200) | +4% | 1.42 MB → 1.42 MB |

| Write | baseline-a430f50-run1 | phase3-13cf72f | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (902) | 13.4 (66.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 781 | 17.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 900 | 68.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 2473 | 50.2 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 755 / 975 | 5.2 / 13.7 | idle: 1.6, 1.3 ms median |
| text save, short audit log, median (p95) ms | 746 (870) | 19.1 (116) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 709 | 15.3 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 835 | 64.2 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 2137 | 9.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 691 / 856 | 5.8 / 14.4 | idle: 1.4, 1.8 ms median |

| Startup and memory | baseline-a430f50-run1 | phase3-13cf72f |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 6.82, 6.59, 6.41 | 7.49, 9.12, 9.14 |
| app memory after start | 1.495GiB | 1.326GiB |
| app memory after the run | 1.555GiB | 969.4MiB |

