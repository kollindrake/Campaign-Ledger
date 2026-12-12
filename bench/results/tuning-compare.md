Commit main-34b479a: `34b479a`, tuning-f06ab8c: `f06ab8c`. Host: 4 × Intel(R) Xeon(R) Processor @ 2.30GHz, 15.7 GiB RAM, Docker 29.9.3 (cgroup v1, overlayfs on ext4). postgres (PostgreSQL) 17.12; Node v22.23.5. Container limits: app none CPU / none, db none CPU / none.

### 3,000 generated entries (3,023 entries, 3,905 relations, 12,053 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-34b479a | tuning-f06ab8c | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 16.7 (18.8) | 8.5 (13.2) | −49% | 611 KB → 253 KB |
| layout only | 4.5 (6.1) | 3.3 (4.1) | −27% | 30 KB → 30 KB |
| directory page | 18.4 (20.3) | 8.1 (9.8) | −56% | 724 KB → 346 KB |
| directory nav page only | 3.4 (5) | 1.8 (2.4) | −47% | 22 KB → 22 KB |
| world page | 35.1 (39.6) | 8.7 (10.4) | −75% | 1.62 MB → 376 KB |
| entry page | 22.9 (25.3) | 7.6 (8.8) | −67% | 638 KB → 271 KB |
| entry nav page only | 8.5 (11.9) | 2.5 (3.5) | −71% | 11 KB → 11 KB |
| editor page | 24.4 (26.4) | 8.5 (9.9) | −65% | 805 KB → 271 KB |
| directory manager | 34.7 (37.8) | 12.7 (14.5) | −63% | 1.53 MB → 681 KB |
| quick search json | 3.3 (6.8) | 3.5 (5.5) | +6% | 8 KB → 8 KB |
| api health | 0.4 (0.5) | 0.5 (0.7) | +25% | 0 KB → 0 KB |
| layout only player preview | 4 (5.2) | 3.3 (4.3) | −18% | 26 KB → 26 KB |
| directory page player preview | 11.4 (13.7) | 8.5 (9.8) | −25% | 426 KB → 281 KB |

| Write | main-34b479a | tuning-f06ab8c | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 4.3 (19.1) | 5.2 (20) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 5.9 | 4.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 21.7 | 21.4 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 31.6 | 48.2 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 1.2 / 2.8 | 1.5 / 3 | idle: 0.8, 0.7 ms median |
| text save, short audit log, median (p95) ms | 6.1 (29) | 5.6 (28.7) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 7.1 | 5.9 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 18 | 21.6 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 11.8 | 12.2 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 1.1 / 2.8 | 1.5 / 2.8 | idle: 0.7, 0.7 ms median |

| Startup and memory | main-34b479a | tuning-f06ab8c |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 2.29, 2.28, 2.17 | 2.15, 2.15, 2.16 |
| app memory after start | – | – |
| app memory after the run | – | – |

### 10,000 generated entries (10,023 entries, 13,005 relations, 39,431 revisions)

Server time to last byte, warm, median (p95) ms, as the Owner; size is the uncompressed response.

| Read | main-34b479a | tuning-f06ab8c | change (median) | size |
| --- | --- | --- | --- | --- |
| dashboard | 44.2 (80.2) | 18.5 (22) | −58% | 1.60 MB → 275 KB |
| layout only | 12.3 (19) | 8.2 (10.4) | −33% | 50 KB → 50 KB |
| directory page | 46.7 (54.2) | 15.5 (18.3) | −67% | 1.74 MB → 400 KB |
| directory nav page only | 9.6 (13.1) | 3.2 (5.4) | −67% | 25 KB → 25 KB |
| world page | 104 (123) | 16.6 (18.1) | −84% | 4.78 MB → 527 KB |
| entry page | 69.5 (79.1) | 15.2 (17.2) | −78% | 1.64 MB → 312 KB |
| entry nav page only | 30.7 (34.1) | 5.4 (7.2) | −82% | 12 KB → 12 KB |
| editor page | 64.7 (115) | 17.9 (19.4) | −72% | 2.29 MB → 387 KB |
| directory manager | 83.2 (93.2) | 22.2 (35.1) | −73% | 3.28 MB → 704 KB |
| quick search json | 11.6 (12.7) | 11.2 (13.3) | −3% | 8 KB → 8 KB |
| api health | 0.4 (0.5) | 0.4 (0.6) | +0% | 0 KB → 0 KB |
| layout only player preview | 14.5 (17) | 9.5 (11.4) | −34% | 41 KB → 41 KB |
| directory page player preview | 34.4 (37.1) | 16.1 (18.1) | −53% | 847 KB → 330 KB |

| Write | main-34b479a | tuning-f06ab8c | rows written (last run) |
| --- | --- | --- | --- |
| text save, full audit log, median (p95) ms | 10.9 (55.1) | 12.1 (51.6) | revisions +0/~1, entries ~1 per save |
| create entry, full audit log, median ms | 11.4 | 9.7 | entries +1 per create |
| save crossing the revision cap, full audit log, ms | 55.6 | 51.1 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, full audit log, median ms | 34.8 | 48.1 | user_mfa ~1, auth_sessions +1, audit_log +1/−1, users ~1 (5 rows) |
| /api/health during saves, full audit log, median / p95 ms | 2.8 / 13.3 | 4.6 / 9.8 | idle: 0.8, 0.6 ms median |
| text save, short audit log, median (p95) ms | 15.9 (84.7) | 14.5 (76) | revisions +0/~1, entries ~1 per save |
| create entry, short audit log, median ms | 12.1 | 10.1 | entries +1 per create |
| save crossing the revision cap, short audit log, ms | 54.2 | 56 | revisions +1/−1, entries ~1 (3 rows) |
| sign-in TOTP step, short audit log, median ms | 8.3 | 10.9 | user_mfa ~1, auth_sessions +1, audit_log +1, users ~1 (4 rows) |
| /api/health during saves, short audit log, median / p95 ms | 5.5 / 7.8 | 2 / 10.1 | idle: 0.7, 0.7 ms median |

| Startup and memory | main-34b479a | tuning-f06ab8c |
| --- | --- | --- |
| app restart to /api/ready, s (3 runs) | 6.10, 6.01, 5.88 | 5.80, 5.78, 5.75 |
| app memory after start | – | – |
| app memory after the run | – | – |


Note: the TOTP sign-in step at the full audit log (n=3 per run) came out about 13 ms slower here; repeated on fresh 10,000-entry instances it measured 63.8 ms (this branch) against 60.0 ms (main), within noise. Nothing in this change touches sign-in.
