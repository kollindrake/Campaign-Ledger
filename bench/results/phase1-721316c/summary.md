Commit phase1-721316c: `721316c`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase1-721316c | size |
| --- | --- | --- |
| dashboard | 25.4 (47.6) | 567 KB |
| layout only | 14.1 (19.7) | 211 KB |
| directory page | 23.7 (33) | 757 KB |
| directory nav page only | 4.1 (5.4) | 22 KB |
| world page | 42.1 (60) | 1.57 MB |
| entry page | 44.9 (50.1) | 949 KB |
| entry nav page only | 25.3 (37.2) | 212 KB |
| editor page | 32.1 (42.2) | 943 KB |
| directory manager | 43.1 (54.4) | 1.49 MB |
| quick search json | 6.5 (9) | 8 KB |
| api health | 1 (1.1) | 0 KB |
| layout only player preview | 12.1 (27) | 164 KB |
| directory page player preview | 20.8 (32.1) | 598 KB |

| Write | phase1-721316c | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 223 (255) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 218 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 348 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, full audit log, median ms | 1205 | user_mfa ~1, audit_log +1/~19999/−1, users ~1, auth_sessions +1 (20004 rows) |
| /api/health during saves, full audit log, median / p95 ms | 196 / 245 | idle: 1.1 ms median |
| text save, short audit log, median (p95) ms | 183 (216) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 216 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 258 | revisions +1/~300/−1, entries ~1 (303 rows) |
| sign-in TOTP step, short audit log, median ms | 676 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 146 / 177 | idle: 1 ms median |

| Startup and memory | phase1-721316c |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.61, 2.44, 2.52 |
| app memory after start | 448.5MiB |
| app memory after the run | 450.7MiB |

