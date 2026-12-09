Commit phase2-fde9ebc: `fde9ebc`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | phase2-fde9ebc | size |
| --- | --- | --- |
| dashboard | 162 (179) | 567 KB |
| layout only | 116 (151) | 211 KB |
| directory page | 199 (255) | 757 KB |
| directory nav page only | 81.6 (102) | 22 KB |
| world page | 180 (224) | 1.57 MB |
| entry page | 241 (298) | 949 KB |
| entry nav page only | 104 (136) | 212 KB |
| editor page | 129 (157) | 943 KB |
| directory manager | 179 (231) | 1.49 MB |
| quick search json | 4.3 (7.2) | 8 KB |
| api health | 0.6 (1) | 0 KB |
| layout only player preview | 90.1 (108) | 164 KB |
| directory page player preview | 162 (190) | 598 KB |

| Write | phase2-fde9ebc | rows written (last run) |
| --- | --- | --- |
| text save, full audit log, median (p95) ms | 229 (278) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 235 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 298 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 744 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 197 / 234 | idle: 1 ms median |
| text save, short audit log, median (p95) ms | 203 (238) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 213 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 258 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 601 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 170 / 218 | idle: 1 ms median |

| Startup and memory | phase2-fde9ebc |
| --- | --- |
| app restart to /api/ready, s (3 runs) | 2.62, 2.59, 2.68 |
| app memory after start | 412.1MiB |
| app memory after the run | 474MiB |

