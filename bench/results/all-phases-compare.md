Commit baseline-a430f50-run1: `a430f50`, baseline-a430f50-run2: `a430f50`, all-phases-6ad3885: `6ad3885`, all-phases-5fe0690: `5fe0690`, all-phases-2565e02: `2565e02`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 | change (median) | size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 160 (222) | 42.2 (52.4) | 43.7 (58.2) | 14.1 (17.6) | −91% | 567 KB → 567 KB → 387 KB → 387 KB → 387 KB |
| layout only | 120 (171) | 114 (123) | 5.2 (7.4) | 6 (8.7) | 4.6 (7.2) | −96% | 211 KB → 211 KB → 30 KB → 30 KB → 30 KB |
| directory page | 220 (250) | 205 (261) | 16.3 (20.6) | 17 (26.5) | 15.4 (17) | −93% | 757 KB → 757 KB → 491 KB → 491 KB → 491 KB |
| directory nav page only | 89.1 (118) | 87 (114) | 3.9 (5.4) | 4.3 (6) | 3.8 (5.6) | −96% | 22 KB → 22 KB → 22 KB → 22 KB → 22 KB |
| world page | 204 (248) | 187 (214) | 38.5 (55.9) | 49.9 (92.2) | 37.3 (43.9) | −82% | 1.57 MB → 1.57 MB → 1.39 MB → 1.39 MB → 1.39 MB |
| entry page | 253 (301) | 248 (279) | 49.7 (71.7) | 50.8 (72.4) | 19.1 (28.5) | −92% | 949 KB → 949 KB → 404 KB → 404 KB → 404 KB |
| entry nav page only | 114 (156) | 110 (199) | 37.7 (58.8) | 38.5 (57.9) | 9.9 (14.3) | −91% | 212 KB → 212 KB → 11 KB → 11 KB → 11 KB |
| editor page | 152 (191) | 150 (203) | 25.1 (27.1) | 24.3 (29.3) | 23.2 (26.7) | −85% | 943 KB → 943 KB → 581 KB → 581 KB → 581 KB |
| directory manager | 211 (238) | 210 (327) | 38.1 (71) | 38.8 (59.3) | 34.1 (52) | −84% | 1.49 MB → 1.49 MB → 1.31 MB → 1.31 MB → 1.31 MB |
| quick search json | 6.7 (9.7) | 4.6 (9.1) | 4.6 (7) | 4.5 (6.4) | 4.7 (8.4) | −30% | 8 KB → 8 KB → 8 KB → 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.8 (1) | 0.6 (0.9) | 0.9 (2.9) | 0.6 (0.9) | −33% | 0 KB → 0 KB → 0 KB → 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 95.2 (137) | 5.3 (9.7) | 5.8 (10.8) | 5.3 (7.8) | −94% | 164 KB → 164 KB → 26 KB → 26 KB → 26 KB |
| directory page player preview | 153 (172) | 170 (209) | 14.6 (18.1) | 17 (31.5) | 14.4 (19.5) | −91% | 598 KB → 598 KB → 397 KB → 397 KB → 397 KB |

| Write | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 | rows written (last run) |
| --- | --- | --- | --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 222 (277) | 15.6 (28.2) | 6.2 (27.6) | 8.7 (40.7) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 249 | 8.3 | 4.2 | 5.8 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 293 | 21.5 | 16.3 | 25.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 1310 | 58.5 | 56.6 | 56.7 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 203 / 256 | 8.2 / 13.6 | 2 / 5 | 1.6 / 5.8 | idle: 1.2, 1.7, 1.6, 1.7, 1.3 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 188 (225) | 16.5 (44.6) | 8.1 (46) | 7.9 (58.4) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 198 | 8 | 5.7 | 7 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 253 | 20.5 | 22.8 | 22.8 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 659 | 10.6 | 16 | 11.9 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 180 / 227 | 8.1 / 15.5 | 1.7 / 4.5 | 1.7 / 4.8 | idle: 1.2, 1.7, 1.7, 1.9, 1.4 ms median |

| Startup and memory | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 |
| --- | --- | --- | --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.78, 2.58, 2.70 | 2.97, 2.88, 2.90 | 2.96, 2.93, 2.81 | 2.90, 3.10, 2.83 |
| app memory after start | 397.2MiB | 421.8MiB | 412.8MiB | 415.6MiB | 397.7MiB |
| app memory after the run | 482.1MiB | 492.8MiB | 183.1MiB | 182.8MiB | 178.9MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 | change (median) | size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| dashboard | 1077 (1233) | 1102 (1264) | 138 (176) | 134 (194) | 45.8 (75.5) | −96% | 1.52 MB → 1.52 MB → 920 KB → 920 KB → 920 KB |
| layout only | 966 (1067) | 1106 (1269) | 16.7 (24.3) | 16.4 (19.4) | 18.3 (27.5) | −98% | 647 KB → 647 KB → 50 KB → 50 KB → 50 KB |
| directory page | 1376 (1707) | 1350 (1511) | 46.5 (51) | 43.5 (48.3) | 47.5 (78) | −97% | 1.92 MB → 1.92 MB → 1.06 MB → 1.06 MB → 1.06 MB |
| directory nav page only | 439 (630) | 409 (452) | 10.6 (18.1) | 10.7 (13.4) | 11 (13.9) | −97% | 25 KB → 25 KB → 25 KB → 25 KB → 25 KB |
| world page | 1308 (1865) | 1242 (1390) | 111 (128) | 113 (141) | 119 (132) | −91% | 4.71 MB → 4.71 MB → 4.11 MB → 4.11 MB → 4.11 MB |
| entry page | 1964 (2181) | 1860 (2191) | 161 (206) | 162 (233) | 83.1 (127) | −96% | 2.79 MB → 2.79 MB → 956 KB → 956 KB → 956 KB |
| entry nav page only | 981 (1257) | 893 (1193) | 137 (197) | 135 (158) | 44.6 (54.8) | −95% | 666 KB → 666 KB → 12 KB → 12 KB → 12 KB |
| editor page | 1148 (1354) | 983 (1082) | 79.6 (101) | 77.8 (118) | 76.7 (120) | −93% | 2.80 MB → 2.80 MB → 1.62 MB → 1.62 MB → 1.62 MB |
| directory manager | 1207 (1448) | 1386 (1646) | 98.3 (139) | 91.1 (125) | 93.7 (138) | −92% | 3.20 MB → 3.20 MB → 2.60 MB → 2.60 MB → 2.60 MB |
| quick search json | 14.1 (16.1) | 17.5 (28.9) | 15.6 (18.9) | 15.3 (18.5) | 16.4 (25) | +16% | 8 KB → 8 KB → 8 KB → 8 KB → 8 KB |
| api health | 0.6 (0.9) | 0.9 (1.2) | 0.8 (1.5) | 0.8 (1.1) | 0.9 (3.2) | +50% | 0 KB → 0 KB → 0 KB → 0 KB → 0 KB |
| layout only player preview | 728 (780) | 733 (796) | 16.8 (20.5) | 16.7 (23.8) | 16.7 (24.6) | −98% | 493 KB → 493 KB → 41 KB → 41 KB → 41 KB |
| directory page player preview | 1037 (1144) | 1076 (1227) | 39 (42.7) | 41 (49.9) | 40.7 (54.3) | −96% | 1.42 MB → 1.42 MB → 770 KB → 770 KB → 770 KB |

| Write | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 | rows written (last run) |
| --- | --- | --- | --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (902) | 799 (966) | 56.4 (92.9) | 11.7 (57.8) | 11.8 (55.5) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 781 | 739 | 17.6 | 17.9 | 17.8 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 900 | 911 | 63 | 82.9 | 78.8 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 2473 | 2809 | 56 | 69.9 | 61.6 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 755 / 975 | 717 / 912 | 33.3 / 50.9 | 5.6 / 15 | 5 / 15 | idle: 1.6, 1.7, 1.4, 1.5, 1.2 ms median |
| text save, short audit log, median (p95) ms | 746 (870) | 785 (851) | 60.3 (98.7) | 16.7 (102) | 18.9 (241) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 709 | 733 | 21 | 16.1 | 13.9 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 835 | 897 | 61.3 | 59 | 64.3 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 2137 | 2099 | 8.9 | 8.9 | 11.2 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 691 / 856 | 659 / 790 | 33.5 / 58.4 | 4.1 / 10.2 | 5.9 / 12.7 | idle: 1.4, 1.4, 1.5, 1.1, 1.2 ms median |

| Startup and memory | baseline-a430f50-run1 | baseline-a430f50-run2 | all-phases-6ad3885 | all-phases-5fe0690 | all-phases-2565e02 |
| --- | --- | --- | --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 6.82, 6.59, 6.41 | 7.24, 7.51, 6.67 | 7.13, 7.21, 7.02 | 6.77, 6.84, 6.89 | 7.17, 6.98, 7.02 |
| app memory after start | 1.495GiB | 1.5GiB | 1.147GiB | 1.147GiB | 1.157GiB |
| app memory after the run | 1.555GiB | 1.387GiB | 436MiB | 457.5MiB | 451.6MiB |

