# syntax=docker/dockerfile:1
# Campaign Ledger production image: ghcr.io/kollindrake/campaign-ledger
#
# One image, two uses:
#   web app (default command)   node scripts/start.js
#   operations CLI              node build-cli/ledger.js <migrate|status|import-json|export-json>
#
# The build stages run on the build machine's own platform: the app and all
# its dependencies are JavaScript or WebAssembly (.npmrc cpu=wasm32, no native
# binaries), so their output is the same for amd64 and arm64. Only the small
# runtime stage is per-platform. Base images are pinned; bump them on purpose.

ARG NODE_IMAGE=node:22.23.5-bookworm-slim

# ---- build: install everything from the lockfile and build server + CLI ----
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# .npmrc installs WebAssembly tool builds (cpu=wasm32): the same tooling as on
# Windows machines that block native binaries.
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- prod-deps: runtime dependencies only (no dev tools in the image) ----
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- runtime ----
FROM ${NODE_IMAGE} AS runtime
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="Campaign Ledger" \
      org.opencontainers.image.source="https://github.com/kollindrake/Campaign-Ledger" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
# Defaults for the standard stack (compose.yml): the database service is
# called "db" and shares the generated password through /app/data. Setup is
# on until the Campaign Owner exists, then closes by itself. Any of these can
# be overridden with an environment variable.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    UPLOAD_DIR=/app/uploads \
    ENCRYPTION_KEY_FILE=/app/data/encryption.key \
    LEDGER_BACKUP_DIR=/tmp \
    INITIAL_SETUP_ENABLED=true \
    POSTGRES_HOST=db \
    POSTGRES_DB=campaign_ledger \
    POSTGRES_USER=ledger \
    POSTGRES_PASSWORD_FILE=/app/data/db-password \
    SHUTDOWN_TIMEOUT=8 \
    LEDGER_VERSION=${VERSION}
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/build-cli ./build-cli
COPY --chown=node:node package.json ./
COPY --chown=node:node scripts/start.js ./scripts/start.js
# The only writable places: uploaded images (/app/uploads) and generated
# settings such as the encryption key (/app/data). Mount a volume on each.
# npm and corepack are not needed to run the app: drop them (size, attack surface).
RUN mkdir -p /app/uploads /app/data && chown node:node /app/uploads /app/data && chmod 700 /app/data \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# Run as the unprivileged "node" user (uid 1000) from the base image.
USER node
VOLUME ["/app/uploads", "/app/data"]
EXPOSE 3000
# Healthy = started, migrations applied, and PostgreSQL answering (/api/ready).
# /api/health answers as long as the process runs.
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# adapter-node finishes in-flight requests on SIGTERM; the store then commits
# queued changes and disconnects (src/lib/server/store.ts).
STOPSIGNAL SIGTERM
CMD ["node", "scripts/start.js"]
