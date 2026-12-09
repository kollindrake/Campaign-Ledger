Commit baseline-a430f50-run1: `a430f50`, phase1-55c736f: `55c736f`, phase1-721316c: `721316c`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase1-55c736f | phase1-721316c | change (median) | size |
| --- | --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 47.9 (80.1) | 25.4 (47.6) | −84% | 567 KB → 567 KB → 567 KB |
| layout only | 120 (171) | 16.9 (23.9) | 14.1 (19.7) | −88% | 211 KB → 211 KB → 211 KB |
| directory page | 220 (250) | 29.8 (43.4) | 23.7 (33) | −89% | 757 KB → 757 KB → 757 KB |
| directory nav page only | 89.1 (118) | 4.9 (8.8) | 4.1 (5.4) | −95% | 22 KB → 22 KB → 22 KB |
| world page | 204 (248) | 53.1 (66) | 42.1 (60) | −79% | 1.57 MB → 1.57 MB → 1.57 MB |
| entry page | 253 (301) | 77.1 (96.9) | 44.9 (50.1) | −82% | 949 KB → 949 KB → 949 KB |
| entry nav page only | 114 (156) | 52.3 (64.7) | 25.3 (37.2) | −78% | 212 KB → 212 KB → 212 KB |
| editor page | 152 (191) | 40.8 (48.9) | 32.1 (42.2) | −79% | 943 KB → 943 KB → 943 KB |
| directory manager | 211 (238) | 48 (65.5) | 43.1 (54.4) | −80% | 1.49 MB → 1.49 MB → 1.49 MB |
| quick search json | 6.7 (9.7) | 5.7 (8.6) | 6.5 (9) | −3% | 8 KB → 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.6 (1.2) | 1 (1.1) | +11% | 0 KB → 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 12.1 (16.2) | 12.1 (27) | −86% | 164 KB → 164 KB → 164 KB |
| directory page player preview | 153 (172) | 25.7 (34.3) | 20.8 (32.1) | −86% | 598 KB → 598 KB → 598 KB |

| Write | baseline-a430f50-run1 | phase1-55c736f | phase1-721316c | rows written (last run) |
| --- | --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 220 (284) | 223 (255) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 232 | 218 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 305 | 348 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 1341 | 1205 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 200 / 249 | 196 / 245 | idle: 1.2, 1.7, 1.1 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 183 (224) | 183 (216) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 237 | 216 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 290 | 258 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 809 | 676 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 199 / 273 | 146 / 177 | idle: 1.2, 1.7, 1 ms median |

| Startup and memory | baseline-a430f50-run1 | phase1-55c736f | phase1-721316c |
| --- | --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.86, 2.97, 2.75 | 2.61, 2.44, 2.52 |
| app memory after start | 397.2MiB | 420.7MiB | 448.5MiB |
| app memory after the run | 482.1MiB | 432.9MiB | 450.7MiB |

