Commit baseline-a430f50-run1: `a430f50`, phase2-fde9ebc: `fde9ebc`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | baseline-a430f50-run1 | phase2-fde9ebc | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 158 (188) | 162 (179) | +3% | 567 KB → 567 KB |
| layout only | 120 (171) | 116 (151) | −3% | 211 KB → 211 KB |
| directory page | 220 (250) | 199 (255) | −9% | 757 KB → 757 KB |
| directory nav page only | 89.1 (118) | 81.6 (102) | −8% | 22 KB → 22 KB |
| world page | 204 (248) | 180 (224) | −12% | 1.57 MB → 1.57 MB |
| entry page | 253 (301) | 241 (298) | −5% | 949 KB → 949 KB |
| entry nav page only | 114 (156) | 104 (136) | −9% | 212 KB → 212 KB |
| editor page | 152 (191) | 129 (157) | −15% | 943 KB → 943 KB |
| directory manager | 211 (238) | 179 (231) | −15% | 1.49 MB → 1.49 MB |
| quick search json | 6.7 (9.7) | 4.3 (7.2) | −36% | 8 KB → 8 KB |
| api health | 0.9 (1.2) | 0.6 (1) | −33% | 0 KB → 0 KB |
| layout only player preview | 89.6 (136) | 90.1 (108) | +1% | 164 KB → 164 KB |
| directory page player preview | 153 (172) | 162 (190) | +6% | 598 KB → 598 KB |

| Write | baseline-a430f50-run1 | phase2-fde9ebc | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 225 (359) | 229 (278) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 301 | 235 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 409 | 298 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 1311 | 744 | user_mfa ~1, audit_log +1/−1, users ~1, auth_sessions +1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 203 / 262 | 197 / 234 | idle: 1.2, 1 ms median |
| text save, short audit log, median (p95) ms | 191 (228) | 203 (238) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 172 | 213 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 262 | 258 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 644 | 601 | user_mfa ~1, audit_log +1, users ~1, auth_sessions +1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 164 / 214 | 170 / 218 | idle: 1.2, 1 ms median |

| Startup and memory | baseline-a430f50-run1 | phase2-fde9ebc |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.79, 2.57, 2.77 | 2.62, 2.59, 2.68 |
| app memory after start | 397.2MiB | 412.1MiB |
| app memory after the run | 482.1MiB | 474MiB |

