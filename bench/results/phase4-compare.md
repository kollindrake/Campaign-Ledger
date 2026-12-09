Commit baseline-a430f50-run1: `a430f50`, phase1-55c736f: `55c736f`, phase4-e1d1212: `e1d1212`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 | change (median) | size |
| --- | --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 47.9 (80.1) | 19 (26.4) | −88% | 567 KB → 567 KB → 387 KB |
| layout only | 120 (171) | 16.9 (23.9) | 6.5 (8.7) | −95% | 211 KB → 211 KB → 30 KB |
| directory page | 220 (250) | 29.8 (43.4) | 16.5 (24) | −93% | 757 KB → 757 KB → 491 KB |
| directory nav page only | 89.1 (118) | 4.9 (8.8) | 3.7 (5.4) | −96% | 22 KB → 22 KB → 22 KB |
| world page | 204 (248) | 53.1 (66) | 37.4 (46.4) | −82% | 1.57 MB → 1.57 MB → 1.39 MB |
| entry page | 253 (301) | 77.1 (96.9) | 20.8 (26.3) | −92% | 949 KB → 949 KB → 404 KB |
| entry nav page only | 114 (156) | 52.3 (64.7) | 9.9 (11.9) | −91% | 212 KB → 212 KB → 11 KB |
| editor page | 152 (191) | 40.8 (48.9) | 23.2 (31.3) | −85% | 943 KB → 943 KB → 581 KB |
| directory manager | 211 (238) | 48 (65.5) | 38.6 (50.7) | −82% | 1.49 MB → 1.49 MB → 1.31 MB |
| quick search json | 6.7 (9.7) | 5.7 (8.6) | 4.5 (10.7) | −33% | 8 KB → 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.6 (1.2) | 0.9 (1.3) | +0% | 0 KB → 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 12.1 (16.2) | 8.1 (10.4) | −91% | 164 KB → 164 KB → 26 KB |
| directory page player preview | 153 (172) | 25.7 (34.3) | 16.7 (24.7) | −89% | 598 KB → 598 KB → 397 KB |

| Write | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 | rows written (last run) |
| --- | --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 220 (284) | 238 (301) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 232 | 267 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 305 | 345 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 1341 | 1335 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 200 / 249 | 221 / 274 | idle: 1.2, 1.7, 1.1 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 183 (224) | 195 (296) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 237 | 209 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 290 | 313 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 809 | 642 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 199 / 273 | 183 / 231 | idle: 1.2, 1.7, 1.9 ms median |

| Startup and memory | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 |
| --- | --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.86, 2.97, 2.75 | 3.00, 2.94, 2.96 |
| app memory after start | 397.2MiB | 420.7MiB | 421.1MiB |
| app memory after the run | 482.1MiB | 432.9MiB | 450.8MiB |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 | change (median) | size |
| --- | --- | --- | --- | --- | --- |
| dashboard | 1077 (1233) | 183 (215) | 42.2 (63.5) | −96% | 1.52 MB → 1.52 MB → 920 KB |
| layout only | 966 (1067) | 57.8 (63.6) | 16.7 (21.5) | −98% | 647 KB → 647 KB → 50 KB |
| directory page | 1376 (1707) | 96.5 (110) | 49.4 (63.3) | −96% | 1.92 MB → 1.92 MB → 1.06 MB |
| directory nav page only | 439 (630) | 12.5 (19.9) | 13.4 (18.8) | −97% | 25 KB → 25 KB → 25 KB |
| world page | 1308 (1865) | 161 (191) | 134 (177) | −90% | 4.71 MB → 4.71 MB → 4.11 MB |
| entry page | 1964 (2181) | 267 (318) | 85.1 (95.5) | −96% | 2.79 MB → 2.79 MB → 956 KB |
| entry nav page only | 981 (1257) | 196 (259) | 53.1 (79.2) | −95% | 666 KB → 666 KB → 12 KB |
| editor page | 1148 (1354) | 123 (131) | 81.6 (93.7) | −93% | 2.80 MB → 2.80 MB → 1.62 MB |
| directory manager | 1207 (1448) | 141 (191) | 108 (143) | −91% | 3.20 MB → 3.20 MB → 2.60 MB |
| quick search json | 14.1 (16.1) | 19.2 (26.6) | 17.3 (25.8) | +23% | 8 KB → 8 KB → 8 KB |
| api health | 0.6 (0.9) | 0.8 (1.4) | 0.7 (1) | +17% | 0 KB → 0 KB → 0 KB |
| layout only player preview | 728 (780) | 44.6 (87.3) | 14.4 (18) | −98% | 493 KB → 493 KB → 41 KB |
| directory page player preview | 1037 (1144) | 70.2 (100) | 43.2 (52.2) | −96% | 1.42 MB → 1.42 MB → 770 KB |

| Write | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 | rows written (last run) |
| --- | --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 770 (902) | 770 (959) | 775 (980) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 781 | 816 | 793 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 900 | 867 | 982 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 2473 | 2945 | 2833 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 755 / 975 | 743 / 969 | 706 / 888 | idle: 1.6, 1.9, 1.4 ms median |
| text save, short audit log, median (p95) ms | 746 (870) | 808 (914) | 721 (827) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 709 | 713 | 766 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 835 | 727 | 771 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 2137 | 2168 | 2162 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 691 / 856 | 680 / 832 | 703 / 824 | idle: 1.4, 1.6, 1.4 ms median |

| Startup and memory | baseline-a430f50-run1 | phase1-55c736f | phase4-e1d1212 |
| --- | --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 6.82, 6.59, 6.41 | 6.73, 6.85, 6.88 | 6.49, 6.73, 6.66 |
| app memory after start | 1.495GiB | 1.503GiB | 1.513GiB |
| app memory after the run | 1.555GiB | 1.081GiB | 1.077GiB |

