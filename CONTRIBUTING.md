# Working on Campaign Ledger

These rules keep one version of the app. They apply to people and to AI coding tools alike.

## Branches

| Branch | Purpose |
|---|---|
| `main` | Stable releases. Only receives merges from `develop` (or a `fix/*` hotfix). Every release is a tag on `main`. |
| `develop` | Integrated development. Every feature and fix lands here first. |
| `feature/<short-name>` | New functionality, branched from `develop`. |
| `fix/<short-name>` | Bug fixes, branched from `develop` (or from `main` for an urgent hotfix, then merged back into `develop`). |

- Always branch from the latest `develop`, and open the pull request against `develop`.
- Do not stack a pull request on another unmerged feature branch. Merge the first one into `develop`, then branch again.
- Keep pull requests small enough to merge within a few days, so branches don't drift apart.
- CI (`.github/workflows/ci.yml`) must pass before merging.
- Delete the branch after it merges.

## Versions and releases

Application versions follow [semantic versioning](https://semver.org). Before 1.0, a minor release may include a data migration, and its CHANGELOG entry says so.

To release:
1. On `develop`, move the CHANGELOG's "Unreleased" entries under a new `## X.Y.Z (date)` heading and set `version` in package.json to `X.Y.Z`.
2. Merge `develop` into `main` with a pull request.
3. Tag `main`: `git tag vX.Y.Z && git push origin vX.Y.Z`.

The container workflow (`.github/workflows/container.yml`) then runs the checks, tests, PostgreSQL migration tests and a container smoke test again, publishes `ghcr.io/kollindrake/campaign-ledger:vX.Y.Z` (plus `X.Y.Z`, `X.Y`, `latest` and `sha-…`, for amd64 and arm64), and creates the GitHub release. Every push to `develop` publishes `:dev`.

## Data versions and migrations

- A change to stored data bumps the data version and adds a migration; a change to the PostgreSQL schema adds a numbered schema migration in `src/lib/server/db/migrations.ts`. Take the next number on `develop` at the time you merge.
- Add tests for every migration. CI runs them on PGlite and on a real PostgreSQL 17 server, and a release cannot be published unless they pass.

## Checks

```sh
npm run check   # svelte-check / TypeScript
npm test        # unit, server and migration tests
npm run build
```

## Planning

[ROADMAP.md](ROADMAP.md) is the single roadmap. Documentation lives in [docs/](docs/README.md).
